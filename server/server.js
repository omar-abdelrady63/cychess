const express = require('express');
const http = require('http');
const path = require('path');
const fs = require('fs');
const { Server } = require('socket.io');
const cors = require('cors');
require('dotenv').config();

const connectDB = require('./config/db');
const { getJwtSecret } = require('./middleware/auth');
const registerGameSocket = require('./sockets/gameSocket');
const stockfishPool = require('./utils/stockfishPool');

const authRoutes = require('./routes/auth');
const friendsRoutes = require('./routes/friends');
const gameRoutes = require('./routes/game');
const notificationsRoutes = require('./routes/notifications');
const tournamentRoutes = require('./routes/tournament');
const usersRoutes = require('./routes/users');
const botsRoutes = require('./routes/bots');

const app = express();
app.set('trust proxy', 1);
const server = http.createServer(app);

const serveClient = process.env.SERVE_CLIENT === 'true';

const corsOptions = {
    origin: serveClient ? true : (process.env.CLIENT_URL || 'https://cychess.vercel.app'),
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    credentials: true
};

if (serveClient) {
    app.use((req, res, next) => {
        res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
        res.setHeader('Cross-Origin-Embedder-Policy', 'credentialless');
        next();
    });
}

app.use(cors(corsOptions));
app.options('*', cors(corsOptions));

const io = new Server(server, {
    cors: corsOptions,
    transports: ['websocket', 'polling']
});

app.set('io', io);

app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

app.use('/api/auth', authRoutes);
app.use('/api/friends', friendsRoutes);
app.use('/api/game', gameRoutes);
app.use('/api/notifications', notificationsRoutes);
app.use('/api/tournament', tournamentRoutes);
app.use('/api/users', usersRoutes);
app.use('/api/bots', botsRoutes);

app.get('/api/health', (req, res) => {
    res.json({ status: 'ok', message: 'CyChess API is running' });
});

if (serveClient) {
    const clientDistDir = path.join(__dirname, '../client/dist');
    if (fs.existsSync(clientDistDir)) {
        app.use('/assets', express.static(path.join(clientDistDir, 'assets'), { maxAge: '1y', immutable: true }));
        app.use(express.static(clientDistDir));
        app.get('*', (req, res, next) => {
            if (req.path.startsWith('/api') || req.path.startsWith('/socket.io')) {
                return next();
            }
            return res.sendFile(path.join(clientDistDir, 'index.html'));
        });
    }
}

app.use((err, req, res, next) => {
    console.error('Error:', err);
    res.status(500).json({ error: 'Internal server error' });
});

registerGameSocket(io);

const PORT = process.env.PORT || 5000;

const startServer = async () => {
    try {
        getJwtSecret();
        await connectDB();

        if (stockfishPool.isAvailable()) {
            stockfishPool.warmUp().catch(() => {});
        }

        server.listen(PORT, '0.0.0.0', () => {
            console.log('='.repeat(60));
            console.log('CyChess Server Started Successfully');
            console.log('='.repeat(60));
            console.log(`Server running on port ${PORT}`);
            console.log(`Client URL: ${corsOptions.origin}`);
            console.log('='.repeat(60));
        });
    } catch (error) {
        console.error('Failed to start server:', error.message);
        console.error(error);
        process.exit(1);
    }
};

if (require.main === module) {
    startServer();
}

module.exports = { app, server, io };