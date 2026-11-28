const jwt = require('jsonwebtoken');
const User = require('../models/User');

const getJwtSecret = () => {
    const secret = process.env.SECRET_KEY || process.env.JWT_SECRET;
    if (!secret) {
        throw new Error('SECRET_KEY (or JWT_SECRET) environment variable is required');
    }
    return secret;
};

const auth = async (req, res, next) => {
    try {
        const token = req.header('Authorization')?.replace('Bearer ', '');

        if (!token) {
            return res.status(401).json({ error: 'No authentication token, access denied' });
        }

        const decoded = jwt.verify(token, getJwtSecret());

        const user = await User.findById(decoded.userId);

        if (!user) {
            return res.status(401).json({ error: 'Token is not valid' });
        }

        req.user = user;
        req.userId = user._id;

        next();
    } catch (error) {
        res.status(401).json({ error: 'Token is not valid' });
    }
};

const optionalAuth = async (req, res, next) => {
    try {
        const token = req.header('Authorization')?.replace('Bearer ', '');
        if (!token) {
            req.user = null;
            req.userId = null;
            return next();
        }
        const decoded = jwt.verify(token, getJwtSecret());
        const user = await User.findById(decoded.userId);
        req.user = user || null;
        req.userId = user ? user._id : null;
        next();
    } catch {
        req.user = null;
        req.userId = null;
        next();
    }
};

auth.optionalAuth = optionalAuth;
auth.getJwtSecret = getJwtSecret;

module.exports = auth;
