const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const User = require('../models/User');
const Game = require('../models/Game');
const FriendRequest = require('../models/FriendRequest');
const { escapeRegex, extractPgnTag } = require('../utils/text');

router.get('/:username', auth, async (req, res) => {
    try {
        const user = await User.findByIdentifier(req.params.username)
            .select('-password_hash -verification_code -email')
            .lean();

        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }

        let friendStatus = 'none';
        const viewerId = req.userId.toString();
        if (viewerId !== user._id.toString()) {
            const friendRequest = await FriendRequest.findOne({
                status: { $in: ['pending', 'accepted'] },
                $or: [
                    { sender: req.userId, receiver: user._id },
                    { sender: user._id, receiver: req.userId }
                ]
            }).lean();

            if (friendRequest) {
                if (friendRequest.status === 'accepted') {
                    friendStatus = 'friends';
                } else if (friendRequest.sender.toString() === viewerId) {
                    friendStatus = 'sent';
                } else {
                    friendStatus = 'received';
                }
            }
        } else {
            friendStatus = 'self';
        }

        const stats = {
            wins: user.game_stats?.wins || 0,
            losses: user.game_stats?.losses || 0,
            draws: user.game_stats?.draws || 0,
            total: (user.game_stats?.wins || 0) + (user.game_stats?.losses || 0) + (user.game_stats?.draws || 0)
        };

        res.json({
            user: {
                id: user._id,
                username: user.username,
                discriminator: user.discriminator,
                avatar: user.avatar,
                rating: user.rating,
                created_at: user.created_at,
                is_online: user.status === 'online' || user.status === 'in_game' || user.status === 'spectating',
                last_seen: user.last_seen,
                stats
            },
            friend_status: friendStatus
        });

    } catch (error) {
        console.error('Get profile error:', error);
        res.status(500).json({ error: 'Server error' });
    }
});

router.get('/:username/history', auth, async (req, res) => {
    try {
        const user = await User.findByIdentifier(req.params.username)
            .select('_id')
            .lean();

        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }

        const page = Math.max(1, parseInt(req.query.page, 10) || 1);
        const limit = 20;
        const skip = (page - 1) * limit;

        const query = {
            $or: [
                { white_player: user._id },
                { black_player: user._id }
            ],
            status: 'completed'
        };

        const [total, games] = await Promise.all([
            Game.countDocuments(query),
            Game.find(query)
                .sort({ completed_at: -1 })
                .skip(skip)
                .limit(limit)
                .select('room_id white_player black_player status result termination_reason pgn completed_at created_at moves.san')
                .populate('white_player', 'username discriminator rating avatar')
                .populate('black_player', 'username discriminator rating avatar')
                .lean()
        ]);

        const history = games.map(game => {
            const isWhite = game.white_player && game.white_player._id.toString() === user._id.toString();
            const playerColor = isWhite ? 'white' : 'black';
            const opponent = isWhite ? game.black_player : game.white_player;
            const isAi = !opponent;
            const aiName = isAi ? (extractPgnTag(game.pgn, isWhite ? 'Black' : 'White') || 'AI') : null;

            let result = 'draw';
            if (game.result === 'white_win') {
                result = isWhite ? 'win' : 'loss';
            } else if (game.result === 'black_win') {
                result = isWhite ? 'loss' : 'win';
            }

            return {
                id: game._id,
                room_id: game.room_id,
                date: game.completed_at || game.created_at,
                is_ai: isAi,
                opponent: {
                    username: opponent ? opponent.username : aiName,
                    discriminator: opponent ? opponent.discriminator : null,
                    rating: opponent ? opponent.rating : (isAi ? 'AI' : '?'),
                    avatar: opponent ? opponent.avatar : ''
                },
                result,
                termination: game.termination_reason,
                color: playerColor,
                moves_count: Math.ceil((game.moves || []).length / 2)
            };
        });

        res.json({
            history,
            pagination: {
                current: page,
                pages: Math.ceil(total / limit),
                total
            }
        });

    } catch (error) {
        console.error('Get history error:', error);
        res.status(500).json({ error: 'Server error' });
    }
});

router.get('/:username/friends', auth, async (req, res) => {
    try {
        const user = await User.findByIdentifier(req.params.username);

        if (!user) {
            return res.status(404).json({ error: 'User not found' });
        }

        const friends = await user.getFriends();

        const friendsList = friends.map(f => ({
            username: f.username,
            discriminator: f.discriminator,
            avatar: f.avatar,
            rating: f.rating,
            is_online: f.is_online
        }));

        res.json({ friends: friendsList });

    } catch (error) {
        console.error('Get user friends error:', error);
        res.status(500).json({ error: 'Server error' });
    }
});

module.exports = router;
