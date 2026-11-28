# ♟️ CyChess

A modern, real-time chess platform for live multiplayer, unlimited Stockfish 16 game review, Swiss and Arena tournaments, and **Maia 2 AI player clones**.

**Live App:** [cychess.vercel.app](https://cychess.vercel.app)

---

## 🛠️ Tech Stack

<div align="center">

![React](https://img.shields.io/badge/React-61DAFB?style=for-the-badge&logo=react&logoColor=black)
![Vite](https://img.shields.io/badge/Vite-646CFF?style=for-the-badge&logo=vite&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS_v4-38B2AC?style=for-the-badge&logo=tailwind-css&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)
![Express.js](https://img.shields.io/badge/Express.js-000000?style=for-the-badge&logo=express&logoColor=white)
![Socket.io](https://img.shields.io/badge/Socket.io-010101?style=for-the-badge&logo=socketdotio&logoColor=white)
![MongoDB](https://img.shields.io/badge/MongoDB-47A248?style=for-the-badge&logo=mongodb&logoColor=white)
![Python](https://img.shields.io/badge/Python-3776AB?style=for-the-badge&logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?style=for-the-badge&logo=fastapi&logoColor=white)
![PyTorch](https://img.shields.io/badge/PyTorch-EE4C2C?style=for-the-badge&logo=pytorch&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-2496ED?style=for-the-badge&logo=docker&logoColor=white)

</div>

---

## ✨ Key Features

- **Real-Time Multiplayer** — Authoritative server clocks, WebSocket move synchronization over Socket.IO, private invite links, and 6 clock presets from Bullet (1 min) to Classical (60 min).
- **Maia 2 Player Clone Bots** — Build human-like AI bots trained on any player's games from **CyChess**, **Lichess**, **Chess.com**, or uploaded **PGN** files, complete with a 5-dimension Playstyle DNA profile (aggression, tactical sharpness, trade appetite, middlegame pawn play, and endgame precision), plus 4 built-in Stockfish presets (450–1900 Elo).
- **Unlimited Free Stockfish 16 Analysis** — Move-by-move grading (Brilliant, Best, Inaccuracy, Mistake, Blunder), centipawn loss, evaluation graphs, PGN/FEN import & export, backed by a pooled server Stockfish engine with automatic browser Stockfish 16 WASM fallback.
- **Swiss & Arena Tournaments** — Create 1 to 20 round events with 6-character invite codes, automated pairings, live standings, and spectator rooms.
- **6 Board Themes & 6 Vector Piece Sets** — Customize with *Tournament Baize*, *Club Slate*, *Walnut & Brass*, *Cobalt Study*, *Nordic Pine*, and *Studio Graphite* paired with *Classic Royal*, *Club Neo*, *Carved Boxwood*, *Book Engraved*, *Bauhaus Geometric*, and *Algebraic Discs*.
- **Friends, Notifications & Guest Mode** — Discriminator handles (`username#123456`), 6-digit email verification, real-time game invites, and instant guest access.
- **Built-in Documentation Portal** — Interactive `/docs` guide covering architecture, accounts, live play, tournaments, AI clones, and engine analysis.

---

## 📁 Project Structure

```text
cychess/
├── client/                     # React + Vite + Tailwind v4 Frontend
│   ├── public/                 # Static assets, Stockfish WASM, SEO files, icons
│   └── src/
│       ├── __tests__/          # Vitest design & analysis tests
│       ├── components/         # UI components, board widgets, modals, icons
│       ├── config/             # Themes, piece sets, AI bots, API, docs content
│       ├── context/            # Auth, Socket, Theme, Notification providers
│       ├── hooks/              # Board interaction & native dialog hooks
│       ├── pages/              # Landing, Game, PlayAI, Analysis, Docs, Dashboard
│       ├── services/           # Stockfish WASM & analysis engine services
│       ├── styles/             # Global & feature stylesheets
│       └── utils/              # Audio & chess helpers
│
├── server/                     # Node.js + Express + Socket.IO + MongoDB Backend
│   ├── __tests__/              # Jest + Supertest API & security tests
│   ├── config/                 # Database connection
│   ├── middleware/             # JWT auth & rate limiting
│   ├── models/                 # Mongoose schemas (User, Game, Tournament, PlayerBot, etc.)
│   ├── routes/                 # REST API routes (auth, game, bots, tournament, friends, users, notifications)
│   ├── sockets/                # Socket.IO match, clock, chat, and invite handlers
│   ├── utils/                  # Stockfish worker pool, tournament pairing, text helpers
│   └── server.js               # Express + Socket.IO entrypoint
│
├── ai-service/                 # Python FastAPI + PyTorch + Maia 2 Microservice
│   ├── app/                    # Ingestion, style analyzer, neural adapter, bot engine, FastAPI app
│   ├── tests/                  # Pytest pipeline & safety tests
│   ├── Dockerfile
│   └── requirements.txt
│
├── docker-compose.yml          # Full 3-service orchestration (client, server, ai-service)
├── DOCKER.md                   # Docker & COOP/COEP setup guide
└── package.json                # Root helper scripts
```

---

## 🌿 Repository Branches

| Branch | Contents |
| :--- | :--- |
| `main` | Full monorepo (`client/`, `server/`, `ai-service/`, Docker & root config) |
| `frontend` | Isolated `client/` workspace at branch root |
| `backend` | Isolated `server/` workspace at branch root |
| `ai-service` | Isolated `ai-service/` workspace at branch root |

---

## 🚀 Getting Started

### Option 1: Docker Compose (All 3 Services)

Ensure `server/.env` is configured (see [DOCKER.md](./DOCKER.md)), then run:

```bash
docker compose up --build
```

- **Frontend:** `http://localhost`
- **Backend API:** `http://localhost:5000`
- **AI Service:** internal on `http://ai-service:8000` (Stockfish + Maia 2)

### Option 2: Local Development

1. **Backend (`server/`)** — Create `server/.env` with `MONGODB_URI`, `SECRET_KEY` (or `JWT_SECRET`), `CLIENT_URL=http://localhost:5173`, `AI_SERVICE_URL=http://127.0.0.1:8000`, and optional `AI_INTERNAL_TOKEN`:
   ```bash
   cd server
   npm install
   npm run dev
   ```

2. **AI Service (`ai-service/`)** — Python 3.10+:
   ```bash
   cd ai-service
   python -m venv .venv
   # Windows: .venv\Scripts\activate | macOS/Linux: source .venv/bin/activate
   pip install -r requirements.txt
   uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
   ```

3. **Frontend (`client/`)** — Copy `client/.env.example` to `client/.env` if needed:
   ```bash
   cd client
   npm install
   npm run dev
   ```

---

## 🧪 Running Tests

```bash
# Client (Vitest)
npm --prefix client test -- --run

# Server (Jest + Supertest)
npm --prefix server test

# AI Service (Pytest)
cd ai-service && pytest
```

---

## 📅 Project Evolution Timeline

<div align="center">

| Version | Status | Description |
|:---:|:---:|:---|
| **v1.0** | 🔴 Legacy | **Initial Prototype**<br>Simple Python Flask app with basic chess logic and static HTML/CSS without real-time play. |
| **v2.0** | 🟡 Past | **The MERN Rewrite**<br>Migrated to MongoDB, Express, React, and Node.js with user auth and Socket.IO live moves. |
| **v3.0** | 🟢 Past | **Community & Customization**<br>Added friend system, board themes, sound effects, and responsive mobile layouts. |
| **v4.0** | 🔵 Past | **Engine & Tournaments**<br>Introduced browser Stockfish 16 WASM analysis, COOP/COEP headers, Docker support, and tournaments. |
| **v5.0** | 🚀 **Current** | **Maia 2 Clones & Design Overhaul**<br>• **Maia 2 AI Microservice**: FastAPI + PyTorch service that clones players from CyChess, Lichess, Chess.com, or PGN.<br>• **Hybrid Stockfish Analysis**: Pooled server workers with automatic browser WASM fallback.<br>• **Swiss & Arena Events**: Automated club brackets up to 20 rounds with spectator rooms.<br>• **Design & SEO Refresh**: Tailwind v4 + Geist UI system, built-in `/docs` portal, Open Graph cards, sitemap, and test suites across all 3 tiers. |

</div>

---

## 📧 Contact

**Omar Abd-Elrady**

- **GitHub:** [omar-abdelrady63](https://github.com/omar-abdelrady63)
- **Email:** [abdelradyomar7@gmail.com](mailto:abdelradyomar7@gmail.com)
- **Portfolio:** [Portfolio](https://new-portfolio-seven-blue.vercel.app/)

---

**All rights reserved © 2026**
