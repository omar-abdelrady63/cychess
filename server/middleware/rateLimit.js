// shortcut: in-memory per-process rate limit, move to Redis for multi-instance deployments
function createRateLimiter(maxRequests, windowMs, message = 'Too many requests, please wait a moment') {
    const hits = new Map();
    const limiter = (req, res, next) => {
        const now = Date.now();
        const cutoff = now - windowMs;
        if (hits.size > 1000) {
            for (const [k, ts] of hits.entries()) {
                if (!ts.length || ts[ts.length - 1] <= cutoff) {
                    hits.delete(k);
                }
            }
        }
        const key = req.userId?.toString() || req.ip || 'anon';
        const recent = (hits.get(key) || []).filter((t) => t > cutoff);
        if (recent.length >= maxRequests) {
            hits.set(key, recent);
            return res.status(429).json({ error: message });
        }
        recent.push(now);
        hits.set(key, recent);
        return next();
    };
    limiter.reset = () => hits.clear();
    return limiter;
}

module.exports = { createRateLimiter };
