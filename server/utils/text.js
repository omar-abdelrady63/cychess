function escapeRegex(value) {
    return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function extractPgnTag(pgn, tag) {
    if (!pgn) return null;
    const match = String(pgn).match(new RegExp(`\\[${tag}\\s+"([^"]+)"\\]`));
    return match ? match[1] : null;
}

module.exports = { escapeRegex, extractPgnTag };
