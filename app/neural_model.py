from __future__ import annotations

import copy
import os
import random
import threading
from pathlib import Path
from typing import Any, Callable

import maia2
from maia2 import inference as maia2_inference
from maia2 import model as maia2_model_loader
from maia2 import utils as maia2_utils
import torch
import torch.nn as nn
from torch.utils.data import DataLoader, TensorDataset

from .config import DEVICE, MAIA2_DIR
from .ingestion import NormalizedGame


def clamp_maia_elo(elo: int) -> int:
    return max(1100, min(2000, int(elo)))


def _atomic_torch_save(obj: Any, path: Path) -> None:
    tmp_path = path.with_suffix(path.suffix + ".tmp")
    torch.save(obj, tmp_path)
    os.replace(tmp_path, path)


class PlayerStyleAdapter(nn.Module):
    def __init__(self, dim_in: int = 1024, rank: int = 64, vocab_size: int = 1880):
        super().__init__()
        self.dim_in = dim_in
        self.rank = rank
        self.vocab_size = vocab_size
        self.net = nn.Sequential(
            nn.LayerNorm(dim_in),
            nn.Dropout(0.35),
            nn.Linear(dim_in, rank),
            nn.GELU(),
            nn.Dropout(0.20),
            nn.Linear(rank, vocab_size),
        )
        nn.init.zeros_(self.net[-1].weight)
        nn.init.zeros_(self.net[-1].bias)

    def forward(self, hidden: torch.Tensor) -> torch.Tensor:
        return self.net(hidden)


class Maia2Manager:
    _instance: Maia2Manager | None = None
    _init_lock = threading.Lock()

    def __init__(self) -> None:
        self._infer_lock = threading.Lock()
        self.model: nn.Module | None = None
        self.prepared: list[Any] | None = None
        self.all_moves_dict: dict[str, int] = {}
        self.elo_dict: dict[str, int] = {}
        self.all_moves_dict_reversed: dict[int, str] = {}
        self.dim_in: int = 1024
        self.vocab_size: int = 1880
        self._hook_buffer: torch.Tensor | None = None

    @classmethod
    def get_instance(cls) -> Maia2Manager:
        if cls._instance is None:
            with cls._init_lock:
                if cls._instance is None:
                    cls._instance = cls()
        return cls._instance

    def ensure_loaded(self) -> None:
        if self.model is not None:
            return
        with self._init_lock:
            if self.model is not None:
                return
            loaded = maia2_model_loader.from_pretrained(
                type="rapid",
                device=DEVICE,
                save_root=str(MAIA2_DIR),
            )
            if isinstance(loaded, nn.DataParallel):
                loaded = loaded.module
            loaded.eval()
            for p in loaded.parameters():
                p.requires_grad_(False)

            def _capture_last_ln(_module: nn.Module, _inputs: Any, output: torch.Tensor) -> None:
                if output.ndim == 3:
                    self._hook_buffer = output.mean(dim=1).detach()
                else:
                    self._hook_buffer = output.detach()

            loaded.last_ln.register_forward_hook(_capture_last_ln)

            prepared = maia2_inference.prepare()
            self.all_moves_dict, self.elo_dict, self.all_moves_dict_reversed = prepared
            self.prepared = prepared
            self.dim_in = int(loaded.fc_1.in_features)
            self.vocab_size = len(self.all_moves_dict)
            self.model = loaded

    def encode_position(self, fen: str, elo_self: int, elo_oppo: int) -> tuple[torch.Tensor, int, int, torch.Tensor]:
        self.ensure_loaded()
        return maia2_inference.preprocessing(
            fen,
            clamp_maia_elo(elo_self),
            clamp_maia_elo(elo_oppo),
            self.elo_dict,
            self.all_moves_dict,
        )

    def extract_features_batch(
        self,
        boards: torch.Tensor,
        elos_self: torch.Tensor,
        elos_oppo: torch.Tensor,
        keep_on_device: bool = False,
    ) -> tuple[torch.Tensor, torch.Tensor]:
        self.ensure_loaded()
        assert self.model is not None
        with self._infer_lock:
            self._hook_buffer = None
            b_dev = boards.to(DEVICE)
            es_dev = elos_self.to(DEVICE)
            eo_dev = elos_oppo.to(DEVICE)
            with torch.inference_mode():
                logits_maia, _, _ = self.model(b_dev, es_dev, eo_dev)
                hidden = self._hook_buffer
                self._hook_buffer = None
            if hidden is None:
                raise RuntimeError("Maia-2 hook failed to capture hidden representation.")
            if keep_on_device:
                return hidden, logits_maia
            return hidden.cpu(), logits_maia.cpu()


def _masked_cross_entropy(
    logits: torch.Tensor,
    mask: torch.Tensor,
    targets: torch.Tensor,
    label_smoothing: float = 0.0,
) -> torch.Tensor:
    """Compute cross-entropy with optional label smoothing over legal moves only."""
    legal = mask > 0.5
    masked_logits = logits.masked_fill(~legal, -1e9)
    log_probs = torch.log_softmax(masked_logits, dim=-1)
    nll = -log_probs.gather(1, targets.unsqueeze(1)).squeeze(1)
    if label_smoothing <= 0.0:
        return nll.mean()
    legal_counts = legal.sum(dim=-1).clamp(min=1).float()
    smooth_loss = -(log_probs.masked_fill(~legal, 0.0).sum(dim=-1) / legal_counts)
    return ((1.0 - label_smoothing) * nll + label_smoothing * smooth_loss).mean()


def _masked_top1_acc(logits: torch.Tensor, legal_masks: torch.Tensor, targets: torch.Tensor) -> float:
    if len(targets) == 0:
        return 0.0
    masked = logits.masked_fill(legal_masks < 0.5, -1e9)
    preds = masked.argmax(dim=-1)
    return float((preds == targets).float().mean().item())


def train_player_adapter(
    games: list[NormalizedGame],
    artifact_dir: Path,
    progress_cb: Callable[[int, str], None] | None = None,
) -> dict[str, Any]:
    mgr = Maia2Manager.get_instance()
    mgr.ensure_loaded()

    max_positions = 25000 if DEVICE == "cuda" else 6000
    raw_samples: list[tuple[str, str, int, int]] = []

    for g in games:
        for ply, uci in enumerate(g.moves_uci):
            is_player = (ply % 2 == 0 and g.player_color == "white") or (
                ply % 2 == 1 and g.player_color == "black"
            )
            if is_player:
                raw_samples.append((g.fens_before[ply], uci, g.maia_player_elo, g.maia_opponent_elo))

    if len(raw_samples) > max_positions:
        raw_samples = raw_samples[:max_positions]

    boards_list: list[torch.Tensor] = []
    es_list: list[int] = []
    eo_list: list[int] = []
    masks_list: list[torch.Tensor] = []
    targets_list: list[int] = []

    for fen, uci, es, eo in raw_samples:
        try:
            board_t, es_idx, eo_idx, legal_mask = mgr.encode_position(fen, es, eo)
        except ValueError:
            continue
        is_black = fen.split()[1] == "b"
        vocab_move = maia2_utils.mirror_move(uci) if is_black else uci
        target_idx = mgr.all_moves_dict.get(vocab_move)
        if target_idx is None or legal_mask[target_idx] < 0.5:
            continue
        boards_list.append(board_t)
        es_list.append(es_idx)
        eo_list.append(eo_idx)
        masks_list.append(legal_mask)
        targets_list.append(target_idx)

    n_samples = len(targets_list)
    if n_samples == 0:
        raise ValueError("No valid training positions could be encoded for Maia-2.")

    if progress_cb:
        progress_cb(72, f"Extracting Maia-2 representations for {n_samples} positions...")

    all_boards = torch.stack(boards_list)
    all_es = torch.tensor(es_list, dtype=torch.long)
    all_eo = torch.tensor(eo_list, dtype=torch.long)
    all_masks = torch.stack(masks_list)
    all_targets = torch.tensor(targets_list, dtype=torch.long)

    hidden_chunks: list[torch.Tensor] = []
    logits_chunks: list[torch.Tensor] = []
    batch_size = 256

    for start in range(0, n_samples, batch_size):
        end = min(n_samples, start + batch_size)
        h_chunk, l_chunk = mgr.extract_features_batch(
            all_boards[start:end],
            all_es[start:end],
            all_eo[start:end],
        )
        hidden_chunks.append(h_chunk)
        logits_chunks.append(l_chunk)

    all_hidden = torch.cat(hidden_chunks, dim=0)
    all_base_logits = torch.cat(logits_chunks, dim=0)

    n_games = len(games)
    is_small = n_games < 150
    rank = 32 if is_small else 128

    if n_samples < 80:
        baseline_acc = _masked_top1_acc(all_base_logits, all_masks, all_targets)
        adapter = PlayerStyleAdapter(dim_in=mgr.dim_in, rank=rank, vocab_size=mgr.vocab_size)
        _atomic_torch_save(
            {
                "state_dict": adapter.state_dict(),
                "dim_in": mgr.dim_in,
                "rank": rank,
                "vocab_size": mgr.vocab_size,
                "alpha": 0.0,
            },
            artifact_dir / "adapter.pt",
        )
        return {
            "backbone": "Maia-2 Rapid + Style Reranker",
            "device": DEVICE,
            "positions_used": n_samples,
            "adapter_rank": rank,
            "alpha": 0.0,
            "baseline_val_acc": round(baseline_acc * 100.0, 2),
            "personalized_val_acc": round(baseline_acc * 100.0, 2),
            "epochs": 0,
        }

    # Deterministic 90/10 train/val split
    indices = list(range(n_samples))
    random.Random(42).shuffle(indices)
    val_size = max(20, int(0.10 * n_samples))
    val_idx = torch.tensor(indices[:val_size], dtype=torch.long)
    train_idx = torch.tensor(indices[val_size:], dtype=torch.long)

    train_hidden = all_hidden[train_idx]
    train_logits = all_base_logits[train_idx]
    train_masks = all_masks[train_idx]
    train_targets = all_targets[train_idx]

    val_hidden = all_hidden[val_idx].to(DEVICE)
    val_logits = all_base_logits[val_idx].to(DEVICE)
    val_masks = all_masks[val_idx].to(DEVICE)
    val_targets = all_targets[val_idx].to(DEVICE)

    baseline_val_acc = _masked_top1_acc(val_logits, val_masks, val_targets)

    if is_small:
        lr = 1e-3
        weight_decay = 1e-2
        label_smoothing = 0.10
        epochs = 6
        alpha = min(0.35, max(0.12, n_games / 300.0))
    else:
        lr = 1.5e-3
        weight_decay = 2e-3
        label_smoothing = 0.05
        epochs = 10
        alpha = min(0.85, 0.35 + (n_games - 150) / 900.0)

    adapter = PlayerStyleAdapter(dim_in=mgr.dim_in, rank=rank, vocab_size=mgr.vocab_size).to(DEVICE)
    optimizer = torch.optim.AdamW(adapter.parameters(), lr=lr, weight_decay=weight_decay)

    train_loader = DataLoader(
        TensorDataset(train_hidden, train_logits, train_masks, train_targets),
        batch_size=128,
        shuffle=True,
    )

    best_val_acc = baseline_val_acc
    best_state = copy.deepcopy(adapter.state_dict())
    best_alpha = 0.0

    for epoch in range(epochs):
        adapter.train()
        for h_b, base_b, mask_b, tgt_b in train_loader:
            h_b = h_b.to(DEVICE)
            base_b = base_b.to(DEVICE)
            mask_b = mask_b.to(DEVICE)
            tgt_b = tgt_b.to(DEVICE)

            optimizer.zero_grad()
            delta = adapter(h_b)
            loss = _masked_cross_entropy(base_b + alpha * delta, mask_b, tgt_b, label_smoothing)
            loss.backward()
            torch.nn.utils.clip_grad_norm_(adapter.parameters(), 1.0)
            optimizer.step()

        adapter.eval()
        with torch.inference_mode():
            val_combined = val_logits + alpha * adapter(val_hidden)
            val_acc = _masked_top1_acc(val_combined, val_masks, val_targets)

        if val_acc >= best_val_acc - 0.002:
            if val_acc >= best_val_acc or best_alpha == 0.0:
                best_val_acc = val_acc
                best_state = copy.deepcopy(adapter.state_dict())
                best_alpha = alpha

        if progress_cb:
            pct = 75 + int(20 * (epoch + 1) / epochs)
            progress_cb(pct, f"Fine-tuning personal style adapter (epoch {epoch + 1}/{epochs})...")

    # Guardrail: keep adapter only if it helps or preserves baseline accuracy within tolerance
    if best_val_acc < baseline_val_acc - 0.005:
        adapter_fresh = PlayerStyleAdapter(dim_in=mgr.dim_in, rank=rank, vocab_size=mgr.vocab_size)
        best_state = adapter_fresh.state_dict()
        best_alpha = 0.0
        final_acc = baseline_val_acc
    else:
        final_acc = best_val_acc

    _atomic_torch_save(
        {
            "state_dict": {k: v.cpu() for k, v in best_state.items()},
            "dim_in": mgr.dim_in,
            "rank": rank,
            "vocab_size": mgr.vocab_size,
            "alpha": float(best_alpha),
        },
        artifact_dir / "adapter.pt",
    )

    return {
        "backbone": "Maia-2 Rapid + PlayerStyleAdapter",
        "device": DEVICE,
        "positions_used": n_samples,
        "adapter_rank": rank,
        "alpha": round(float(best_alpha), 3),
        "baseline_val_acc": round(baseline_val_acc * 100.0, 2),
        "personalized_val_acc": round(final_acc * 100.0, 2),
        "epochs": epochs,
    }


def load_adapter_bundle(artifact_dir: Path) -> dict[str, Any] | None:
    ckpt_path = artifact_dir / "adapter.pt"
    if not ckpt_path.is_file():
        return None
    ckpt = torch.load(ckpt_path, map_location=DEVICE, weights_only=True)
    adapter = PlayerStyleAdapter(
        dim_in=int(ckpt["dim_in"]),
        rank=int(ckpt["rank"]),
        vocab_size=int(ckpt["vocab_size"]),
    ).to(DEVICE)
    adapter.load_state_dict(ckpt["state_dict"])
    adapter.eval()
    return {
        "adapter": adapter,
        "alpha": float(ckpt.get("alpha", 0.0)),
    }


def predict_neural_probs(
    fen: str,
    maia_elo_self: int,
    maia_elo_oppo: int,
    adapter_bundle: dict[str, Any] | None,
) -> dict[str, float]:
    mgr = Maia2Manager.get_instance()
    board_t, es_idx, eo_idx, legal_mask = mgr.encode_position(fen, maia_elo_self, maia_elo_oppo)
    hidden, base_logits = mgr.extract_features_batch(
        board_t.unsqueeze(0),
        torch.tensor([es_idx], dtype=torch.long),
        torch.tensor([eo_idx], dtype=torch.long),
        keep_on_device=True,
    )

    logits_dev = base_logits.squeeze(0)
    if adapter_bundle and adapter_bundle.get("alpha", 0.0) > 0.0:
        adapter: PlayerStyleAdapter = adapter_bundle["adapter"]
        alpha = float(adapter_bundle["alpha"])
        with torch.inference_mode():
            delta = adapter(hidden).squeeze(0)
            logits_dev = logits_dev + alpha * delta

    logits = logits_dev.cpu()
    masked = logits.masked_fill(legal_mask < 0.5, -1e9)
    probs = torch.softmax(masked, dim=-1)

    is_black = fen.split()[1] == "b"
    legal_indices = torch.nonzero(legal_mask > 0.5, as_tuple=False).squeeze(-1).tolist()
    move_probs: dict[str, float] = {}
    for idx in legal_indices:
        vocab_move = mgr.all_moves_dict_reversed[int(idx)]
        uci = maia2_utils.mirror_move(vocab_move) if is_black else vocab_move
        move_probs[uci] = float(probs[int(idx)].item())

    total = sum(move_probs.values())
    if total > 0:
        move_probs = {k: v / total for k, v in move_probs.items()}
    return dict(sorted(move_probs.items(), key=lambda kv: kv[1], reverse=True))
