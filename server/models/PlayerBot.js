const mongoose = require('mongoose');

const playerBotSchema = new mongoose.Schema(
    {
        creator: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User',
            default: null
        },
        owner_user: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User',
            default: null,
            index: true
        },
        bot_name: {
            type: String,
            required: true,
            trim: true,
            maxlength: 60
        },
        target_identifier: {
            type: String,
            trim: true,
            default: ''
        },
        avatar: {
            type: String,
            default: ''
        },
        sources: {
            cychess_username: { type: String, default: '' },
            lichess_username: { type: String, default: '' },
            chesscom_username: { type: String, default: '' },
            has_pgn_upload: { type: Boolean, default: false }
        },
        max_games_per_source: {
            type: Number,
            default: 300
        },
        ai_artifact_id: {
            type: String,
            required: true,
            unique: true,
            index: true
        },
        status: {
            type: String,
            enum: ['training', 'ready', 'failed'],
            default: 'training',
            index: true
        },
        progress: {
            stage: { type: String, default: 'queued' },
            percent: { type: Number, default: 5 },
            message: { type: String, default: 'Queued for analysis...' }
        },
        games_analyzed: {
            total: { type: Number, default: 0 },
            cychess: { type: Number, default: 0 },
            lichess: { type: Number, default: 0 },
            chesscom: { type: Number, default: 0 },
            pgn: { type: Number, default: 0 },
            total_positions: { type: Number, default: 0 }
        },
        estimated_rating: {
            type: Number,
            default: 1200
        },
        archetype: {
            type: String,
            default: ''
        },
        style_summary: {
            type: String,
            default: ''
        },
        style_dna: {
            aggression: { type: Number, default: 50 },
            tactical_sharpness: { type: Number, default: 50 },
            trade_appetite: { type: Number, default: 50 },
            pawn_play: { type: Number, default: 50 },
            endgame_precision: { type: Number, default: 50 }
        },
        skill_profile: {
            type: mongoose.Schema.Types.Mixed,
            default: {}
        },
        openings: {
            white: { type: [mongoose.Schema.Types.Mixed], default: [] },
            black: { type: [mongoose.Schema.Types.Mixed], default: [] }
        },
        neural_metrics: {
            type: mongoose.Schema.Types.Mixed,
            default: {}
        },
        persona_lines: {
            thinking: { type: [String], default: [] },
            move: { type: [String], default: [] },
            win: { type: [String], default: [] },
            loss: { type: [String], default: [] }
        },
        raw_features: {
            type: mongoose.Schema.Types.Mixed,
            default: {}
        },
        is_public: {
            type: Boolean,
            default: true
        },
        games_played_against: {
            type: Number,
            default: 0
        },
        error_message: {
            type: String,
            default: ''
        }
    },
    {
        timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' }
    }
);

const PlayerBot = mongoose.model('PlayerBot', playerBotSchema);

module.exports = PlayerBot;
