import { useState, useCallback } from 'react';

export function useBoardInteraction({ getChess, canInteract, playerColor, onMove }) {
    const [selectedSquare, setSelectedSquare] = useState(null);
    const [optionSquares, setOptionSquares] = useState({});
    const [promotionMove, setPromotionMove] = useState(null);

    const clearSelection = useCallback(() => {
        setSelectedSquare(null);
        setOptionSquares({});
    }, []);

    const selectSquare = useCallback(
        (square) => {
            const chess = getChess();
            const piece = chess?.get(square);
            if (!piece || piece.color !== playerColor) return false;
            setSelectedSquare(square);
            const moves = chess.moves({ square, verbose: true });
            const next = {};
            moves.forEach((m) => {
                next[m.to] = {
                    background:
                        chess.get(m.to) && chess.get(m.to).color !== piece.color
                            ? 'radial-gradient(circle, rgba(0,0,0,.2) 85%, transparent 85%)'
                            : 'radial-gradient(circle, rgba(0,0,0,.15) 25%, transparent 25%)',
                    borderRadius: '50%'
                };
            });
            next[square] = { background: 'rgba(52, 179, 123, 0.45)' };
            setOptionSquares(next);
            return true;
        },
        [getChess, playerColor]
    );

    const onDrop = useCallback(
        (sourceSquare, targetSquare) => {
            if (!canInteract) return false;
            const chess = getChess();
            const piece = chess?.get(sourceSquare);
            const isPromotion =
                piece?.type === 'p' &&
                ((piece.color === 'w' && targetSquare[1] === '8') ||
                    (piece.color === 'b' && targetSquare[1] === '1'));

            if (isPromotion) {
                setPromotionMove({ from: sourceSquare, to: targetSquare });
                return false;
            }
            const moved = onMove(sourceSquare, targetSquare, 'q');
            if (moved) clearSelection();
            return moved;
        },
        [canInteract, getChess, onMove, clearSelection]
    );

    const onSquareClick = useCallback(
        (square) => {
            if (!canInteract) return;
            if (!selectedSquare) {
                selectSquare(square);
                return;
            }
            if (square === selectedSquare) {
                clearSelection();
                return;
            }
            const chess = getChess();
            const piece = chess?.get(square);
            if (piece && piece.color === playerColor) {
                selectSquare(square);
                return;
            }
            onDrop(selectedSquare, square);
            clearSelection();
        },
        [canInteract, selectedSquare, getChess, playerColor, selectSquare, clearSelection, onDrop]
    );

    const handlePromotion = useCallback(
        (piece) => {
            if (promotionMove) {
                onMove(promotionMove.from, promotionMove.to, piece);
                setPromotionMove(null);
            }
        },
        [promotionMove, onMove]
    );

    return {
        selectedSquare,
        optionSquares,
        promotionMove,
        onDrop,
        onSquareClick,
        handlePromotion,
        clearSelection
    };
}
