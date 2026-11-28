const express = require('express');
const router = express.Router();
const jwt = require('jsonwebtoken');
const { body, validationResult } = require('express-validator');
const User = require('../models/User');
const FriendRequest = require('../models/FriendRequest');
const Notification = require('../models/Notification');
const Tournament = require('../models/Tournament');
const TournamentParticipant = require('../models/TournamentParticipant');
const PlayerBot = require('../models/PlayerBot');
const auth = require('../middleware/auth');
const { getJwtSecret } = auth;
const { createRateLimiter } = require('../middleware/rateLimit');
const emailService = require('../utils/emailService');

const registerLimiter = createRateLimiter(parseInt(process.env.AUTH_REGISTER_RPM, 10) || 5, 60_000);
const verifyLimiter = createRateLimiter(parseInt(process.env.AUTH_VERIFY_RPM, 10) || 10, 60_000);
const loginLimiter = createRateLimiter(parseInt(process.env.AUTH_LOGIN_RPM, 10) || 10, 60_000);

const AVATAR_PATH_RE = /^\/assets\/avatars\/(male|female)-[1-6]\.svg$/;

function isValidGenderAvatar(avatar, gender) {
    if (typeof avatar !== 'string' || (gender !== 'male' && gender !== 'female')) return false;
    const match = AVATAR_PATH_RE.exec(avatar);
    return Boolean(match && match[1] === gender);
}

async function ensureGenderNotification(user) {
    if (!user || user.gender) return;
    try {
        const existing = await Notification.findOne({
            user: user._id,
            type: 'system',
            'data.action': 'pick_gender',
            is_read: false
        })
            .select('_id')
            .lean();
        if (!existing) {
            await Notification.create({
                user: user._id,
                type: 'system',
                title: 'Choose your gender',
                message: 'Select your gender to unlock personalized avatars.',
                data: { action: 'pick_gender', url: '/pick-gender' }
            });
        }
    } catch (err) {
        console.error('Ensure gender notification error:', err);
    }
}

function formatUserResponse(user) {
    return {
        id: user._id,
        username: user.username,
        discriminator: user.discriminator,
        full_name: user.full_name,
        email: user.email,
        avatar: user.avatar,
        gender: user.gender || null,
        rating: user.rating,
        is_verified: user.is_verified,
        is_online: user.is_online,
        created_at: user.created_at
    };
}

router.post('/register', registerLimiter, [
    body('username').trim().isLength({ min: 3, max: 20 }).withMessage('Username must be 3-20 characters'),
    body('email').isEmail().withMessage('Please enter a valid email'),
    body('password').isLength({ min: 6 }).withMessage('Password must be at least 6 characters'),
    body('gender').isIn(['male', 'female']).withMessage('Please select a gender')
], async (req, res) => {
    try {
        const errors = validationResult(req);
        if (!errors.isEmpty()) {
            return res.status(400).json({ error: errors.array()[0].msg, errors: errors.array() });
        }

        const { username, email, password, gender, avatar } = req.body;
        if (avatar && !isValidGenderAvatar(avatar, gender)) {
            return res.status(400).json({ error: 'Invalid avatar for selected gender' });
        }

        const existingEmail = await User.findOne({ email: email.toLowerCase() });
        if (existingEmail) {
            return res.status(400).json({ error: 'Email already registered' });
        }

        const discriminator = await User.generateDiscriminator(username);

        const user = new User({
            username,
            discriminator,
            email: email.toLowerCase(),
            gender,
            avatar: avatar || `/assets/avatars/${gender}-1.svg`
        });

        await user.setPassword(password);
        const verificationCode = user.generateVerificationCode();

        await user.save();

        const emailSent = await emailService.sendVerificationEmail(email, username, verificationCode);
        if (!emailSent) {
            await User.findByIdAndDelete(user._id).catch(() => {});
            return res.status(503).json({ error: 'Could not send verification email. Please try again shortly.' });
        }

        res.status(201).json({
            success: true,
            message: 'Registration successful! Please check your email for verification code.',
            user: {
                id: user._id,
                username: user.username,
                discriminator: user.discriminator,
                full_name: user.full_name,
                email: user.email,
                gender: user.gender,
                avatar: user.avatar
            }
        });

    } catch (error) {
        console.error('Registration error:', error);
        res.status(500).json({ error: 'Server error during registration' });
    }
});

router.post('/verify', verifyLimiter, [
    body('email').isEmail(),
    body('code').isLength({ min: 6, max: 6 })
], async (req, res) => {
    try {
        const errors = validationResult(req);
        if (!errors.isEmpty()) {
            return res.status(400).json({ errors: errors.array() });
        }

        const { email, code } = req.body;

        const user = await User.findOne({
            email: email.toLowerCase(),
            verification_code: String(code)
        });

        if (!user) {
            return res.status(400).json({ error: 'Invalid verification code' });
        }

        if (user.verification_code_expires && new Date(user.verification_code_expires).getTime() < Date.now()) {
            return res.status(400).json({ error: 'Verification code has expired. Please request a new code.' });
        }

        user.is_verified = true;
        user.verification_code = undefined;
        user.verification_code_expires = undefined;
        await user.save();

        res.json({
            success: true,
            message: 'Email verified successfully! You can now log in.'
        });

    } catch (error) {
        console.error('Verification error:', error);
        res.status(500).json({ error: 'Server error during verification' });
    }
});

router.post('/resend-verification', registerLimiter, [
    body('email').isEmail().withMessage('Please enter a valid email')
], async (req, res) => {
    try {
        const errors = validationResult(req);
        if (!errors.isEmpty()) {
            return res.status(400).json({ error: errors.array()[0].msg, errors: errors.array() });
        }

        const normalizedEmail = req.body.email.toLowerCase();
        const user = await User.findOne({ email: normalizedEmail });

        if (user && !user.is_verified) {
            const verificationCode = user.generateVerificationCode();
            await user.save();
            const emailSent = await emailService.sendVerificationEmail(user.email, user.username, verificationCode);
            if (!emailSent) {
                return res.status(503).json({ error: 'Could not send verification email. Please try again shortly.' });
            }
        }

        res.json({
            success: true,
            message: 'If an unverified account exists for that email, a new verification code has been sent.'
        });
    } catch (error) {
        console.error('Resend verification error:', error);
        res.status(500).json({ error: 'Server error' });
    }
});

router.post('/login', loginLimiter, [
    body('identifier').notEmpty().withMessage('Email or username#discriminator required'),
    body('password').notEmpty().withMessage('Password required')
], async (req, res) => {
    try {
        const errors = validationResult(req);
        if (!errors.isEmpty()) {
            return res.status(400).json({ errors: errors.array() });
        }

        const { identifier, password } = req.body;

        let user;

        if (identifier.includes('@')) {
            user = await User.findOne({ email: identifier.toLowerCase() });
        } else if (identifier.includes('#')) {
            const [username, discriminator] = identifier.split('#');
            user = await User.findOne({ username, discriminator });
        } else {
            return res.status(400).json({ error: 'Please use email or username#discriminator format' });
        }

        if (!user) {
            console.log(`Login failed: User not found for identifier '${identifier}'`);
            return res.status(400).json({ error: 'Invalid credentials' });
        }

        if (!user.is_verified) {
            console.log(`Login failed: User '${user.username}' is not verified`);
            return res.status(400).json({ error: 'Please verify your email first' });
        }

        const isMatch = await user.checkPassword(password);
        if (!isMatch) {
            console.log(`Login failed: Password mismatch for user '${user.username}'`);
            return res.status(400).json({ error: 'Invalid credentials' });
        }

        const token = jwt.sign(
            { userId: user._id },
            getJwtSecret(),
            { expiresIn: '7d' }
        );

        user.last_seen = new Date();
        await user.save();
        await ensureGenderNotification(user);

        res.json({
            success: true,
            token,
            user: formatUserResponse(user)
        });

    } catch (error) {
        console.error('Login error:', error);
        res.status(500).json({ error: 'Server error during login' });
    }
});

router.get('/me', auth, async (req, res) => {
    try {
        const user = await User.findById(req.userId).select('-password_hash -verification_code');
        await ensureGenderNotification(user);

        res.json({
            success: true,
            user: formatUserResponse(user)
        });
    } catch (error) {
        console.error('Get user error:', error);
        res.status(500).json({ error: 'Server error' });
    }
});

router.put('/update-profile', auth, [
    body('username').optional().trim().isLength({ min: 3, max: 20 }).withMessage('Username must be 3-20 characters'),
    body('gender').optional().isIn(['male', 'female']).withMessage('Gender must be male or female')
], async (req, res) => {
    try {
        const errors = validationResult(req);
        if (!errors.isEmpty()) {
            return res.status(400).json({ error: errors.array()[0].msg, errors: errors.array() });
        }

        const { username, gender, avatar } = req.body;
        if (username === undefined && gender === undefined && avatar === undefined) {
            return res.status(400).json({ error: 'No profile fields provided' });
        }

        const user = await User.findById(req.userId);
        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }

        const effectiveGender = gender || user.gender;
        if (avatar !== undefined && !isValidGenderAvatar(avatar, effectiveGender)) {
            return res.status(400).json({ error: 'Invalid avatar for selected gender' });
        }

        if (username && username !== user.username) {
            const discriminator = await User.generateDiscriminator(username);
            user.username = username;
            user.discriminator = discriminator;
        }

        if (gender) {
            user.gender = gender;
            if (avatar !== undefined) {
                user.avatar = avatar;
            } else if (!isValidGenderAvatar(user.avatar, gender)) {
                user.avatar = `/assets/avatars/${gender}-1.svg`;
            }
        } else if (avatar !== undefined) {
            user.avatar = avatar;
        }

        await user.save();
        if (gender) {
            await Notification.updateMany(
                { user: req.userId, type: 'system', 'data.action': 'pick_gender', is_read: false },
                { is_read: true }
            ).catch(() => {});
        }
        res.json({ success: true, message: 'Profile updated successfully', user: formatUserResponse(user) });
    } catch (error) {
        console.error('Update profile error:', error);
        res.status(500).json({ error: 'Server error' });
    }
});

router.delete('/delete-account', auth, async (req, res) => {
    try {
        const waitingTournaments = await Tournament.find({ status: 'waiting' }).select('_id').lean();
        const waitingIds = waitingTournaments.map((t) => t._id);

        await Promise.all([
            FriendRequest.deleteMany({ $or: [{ sender: req.userId }, { receiver: req.userId }] }),
            Notification.deleteMany({ user: req.userId }),
            ...(waitingIds.length > 0
                ? [TournamentParticipant.deleteMany({ tournament_id: { $in: waitingIds }, user_id: req.userId })]
                : []),
            PlayerBot.deleteMany({ creator: req.userId }),
            PlayerBot.updateMany({ owner_user: req.userId }, { $set: { owner_user: null } }),
            User.findByIdAndDelete(req.userId)
        ]);
        res.json({ success: true, message: 'Account deleted successfully' });
    } catch (error) {
        console.error('Delete account error:', error);
        res.status(500).json({ error: 'Server error' });
    }
});

router.resetAuthLimiters = () => {
    registerLimiter.reset();
    verifyLimiter.reset();
    loginLimiter.reset();
};

module.exports = router;
