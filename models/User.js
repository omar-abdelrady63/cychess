const crypto = require('crypto');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const { escapeRegex } = require('../utils/text');

const userSchema = new mongoose.Schema({
    username: {
        type: String,
        required: true,
        trim: true
    },
    discriminator: {
        type: String,
        required: true,
        length: 6,
        match: /^[a-zA-Z0-9]{6}$/
    },
    email: {
        type: String,
        required: true,
        unique: true,
        lowercase: true,
        trim: true
    },
    password_hash: {
        type: String,
        required: true
    },
    rating: {
        type: Number,
        default: 1200,
        index: true
    },
    avatar: {
        type: String,
        default: ''
    },
    gender: {
        type: String,
        enum: ['male', 'female', null],
        default: null
    },
    game_stats: {
        wins: { type: Number, default: 0 },
        losses: { type: Number, default: 0 },
        draws: { type: Number, default: 0 }
    },

    is_verified: {
        type: Boolean,
        default: false
    },
    verification_code: {
        type: String
    },
    verification_code_expires: {
        type: Date
    },
    status: {
        type: String,
        enum: ['online', 'offline', 'in_game', 'spectating'],
        default: 'offline'
    },
    last_seen: {
        type: Date,
        default: Date.now
    },
    created_at: {
        type: Date,
        default: Date.now
    },
    blockedUsers: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User'
    }]
});

userSchema.index({ username: 1, discriminator: 1 }, { unique: true });
userSchema.index({ username: 1 }, { collation: { locale: 'en', strength: 2 } });

userSchema.virtual('full_name').get(function () {
    return `${this.username}#${this.discriminator}`;
});

userSchema.virtual('is_online').get(function () {
    return this.status === 'online' || this.status === 'in_game' || this.status === 'spectating';
});

userSchema.methods.setPassword = async function (password) {
    this.password_hash = await bcrypt.hash(password, 10);
};

userSchema.methods.checkPassword = async function (password) {
    return await bcrypt.compare(password, this.password_hash);
};

userSchema.methods.generateVerificationCode = function () {
    this.verification_code = crypto.randomInt(100000, 1000000).toString();
    this.verification_code_expires = new Date(Date.now() + 24 * 60 * 60 * 1000);
    return this.verification_code;
};

userSchema.statics.findByIdentifier = function (raw) {
    const clean = typeof raw === 'string' ? raw.trim() : '';
    if (!clean) return Promise.resolve(null);
    if (mongoose.Types.ObjectId.isValid(clean) && /^[0-9a-fA-F]{24}$/.test(clean)) {
        return this.findById(clean);
    }
    const hashIdx = clean.lastIndexOf('#');
    if (hashIdx > 0) {
        const username = clean.slice(0, hashIdx).trim();
        const discriminator = clean.slice(hashIdx + 1).trim();
        if (username && /^[a-zA-Z0-9]{6}$/.test(discriminator)) {
            return this.findOne({
                username: { $regex: new RegExp(`^${escapeRegex(username)}$`, 'i') },
                discriminator
            });
        }
    }
    return this.findOne({
        username: { $regex: new RegExp(`^${escapeRegex(clean)}$`, 'i') }
    });
};

userSchema.statics.generateDiscriminator = async function (username) {
    const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    let discriminator;
    let attempts = 0;
    const maxAttempts = 100;

    do {
        discriminator = '';
        for (let i = 0; i < 6; i++) {
            discriminator += chars.charAt(crypto.randomInt(0, chars.length));
        }
        attempts++;

        if (attempts >= maxAttempts) {
            throw new Error('Failed to generate unique discriminator');
        }
    } while (await this.findOne({ username, discriminator }));

    return discriminator;
};

userSchema.methods.getFriends = async function () {
    const FriendRequest = mongoose.models.FriendRequest || mongoose.model('FriendRequest');

    const [sent, received] = await Promise.all([
        FriendRequest.find({
            sender: this._id,
            status: 'accepted'
        }).populate('receiver', 'username discriminator avatar status rating'),
        FriendRequest.find({
            receiver: this._id,
            status: 'accepted'
        }).populate('sender', 'username discriminator avatar status rating')
    ]);

    const friends = [
        ...sent.map(req => req.receiver),
        ...received.map(req => req.sender)
    ].filter(friend => friend != null);

    return friends;
};
const User = mongoose.model('User', userSchema);

module.exports = User;