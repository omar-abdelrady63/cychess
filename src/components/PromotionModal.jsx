const PROMO_PIECES = [
    { key: 'q', label: 'Promote to Queen' },
    { key: 'r', label: 'Promote to Rook' },
    { key: 'b', label: 'Promote to Bishop' },
    { key: 'n', label: 'Promote to Knight' }
];

const PromotionModal = ({ isOpen, orientation, renderPiece, onSelect, titleId = 'promo-title' }) => {
    if (!isOpen) return null;

    return (
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby={titleId}>
            <div className="modal-content modal-centered">
                <h3 id={titleId} className="text-lg font-bold text-foreground">Choose promotion piece</h3>
                <div className="promotion-options">
                    {PROMO_PIECES.map((p) => (
                        <button
                            key={p.key}
                            type="button"
                            onClick={() => onSelect(p.key)}
                            className="btn-promotion"
                            aria-label={p.label}
                        >
                            {renderPiece(`${orientation === 'white' ? 'w' : 'b'}${p.key.toUpperCase()}`, 40)}
                        </button>
                    ))}
                </div>
            </div>
        </div>
    );
};

export default PromotionModal;
