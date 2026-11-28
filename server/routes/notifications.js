const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');
const auth = require('../middleware/auth');
const Notification = require('../models/Notification');
const { joinWaitingGame } = require('./game');

router.get('/', auth, async (req, res) => {
    try {
        const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
        const [notifications, unread_count] = await Promise.all([
            Notification.find({ user: req.userId, created_at: { $gte: since } })
                .sort({ created_at: -1 })
                .limit(50)
                .lean(),
            Notification.countDocuments({
                user: req.userId,
                is_read: false,
                created_at: { $gte: since }
            })
        ]);

        res.json({
            notifications,
            unread_count
        });

    } catch (error) {
        console.error('Get notifications error:', error);
        res.status(500).json({ error: 'Server error' });
    }
});

router.post('/read-all', auth, async (req, res) => {
    try {
        await Notification.updateMany(
            { user: req.userId, is_read: false },
            { is_read: true }
        );
        res.json({ success: true });
    } catch (error) {
        console.error('Mark all read error:', error);
        res.status(500).json({ error: 'Server error' });
    }
});

router.post('/:id/read', auth, async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
            return res.status(400).json({ error: 'Invalid notification ID' });
        }
        const notification = await Notification.findById(req.params.id);
        if (!notification) {
            return res.status(404).json({ error: 'Notification not found' });
        }
        if (notification.user.toString() !== req.userId.toString()) {
            return res.status(403).json({ error: 'Unauthorized' });
        }

        notification.is_read = true;
        await notification.save();
        res.json({ success: true });
    } catch (error) {
        console.error('Mark read error:', error);
        res.status(500).json({ error: 'Server error' });
    }
});

router.delete('/:id', auth, async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
            return res.status(400).json({ error: 'Invalid notification ID' });
        }
        const notification = await Notification.findById(req.params.id);
        if (!notification) {
            return res.status(404).json({ error: 'Notification not found' });
        }
        if (notification.user.toString() !== req.userId.toString()) {
            return res.status(403).json({ error: 'Unauthorized' });
        }

        await notification.deleteOne();
        res.json({ success: true });
    } catch (error) {
        console.error('Delete notification error:', error);
        res.status(500).json({ error: 'Server error' });
    }
});

router.post('/:id/accept-game', auth, async (req, res) => {
    try {
        if (!req.params.id || req.params.id === 'undefined' || !req.params.id.match(/^[0-9a-fA-F]{24}$/)) {
            return res.status(400).json({ error: 'Invalid notification ID' });
        }
        const notification = await Notification.findById(req.params.id);

        if (!notification) {
            return res.status(404).json({ error: 'Notification not found' });
        }

        if (notification.user.toString() !== req.userId.toString()) {
            return res.status(403).json({ error: 'Unauthorized' });
        }

        if (notification.type !== 'game_invite') {
            return res.status(400).json({ error: 'Invalid notification type' });
        }

        const { room_id } = notification.data;

        if (!room_id) {
            return res.status(400).json({ error: 'Room ID not found' });
        }

        const joinResult = await joinWaitingGame(room_id, req.userId, req.app.get('io'));
        if (joinResult.status >= 400) {
            return res.status(joinResult.status).json(joinResult.body);
        }

        notification.is_read = true;
        await notification.save();

        res.json({
            success: true,
            room_id,
            url: `/game/${room_id}`,
            your_color: joinResult.body.your_color
        });

    } catch (error) {
        console.error('Accept game error:', error);
        res.status(500).json({ error: 'Server error' });
    }
});

module.exports = router;
