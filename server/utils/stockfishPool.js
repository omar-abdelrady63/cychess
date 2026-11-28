const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { Chess } = require('chess.js');

const MAX_CACHE = 2000;
const MAX_QUEUE = Math.max(10, parseInt(process.env.STOCKFISH_MAX_QUEUE, 10) || 200);
const MAX_CONSECUTIVE_STARTUP_FAILURES = 3;
const evalCache = new Map();
const queue = [];
let pool = [];
let warmUpPromise = null;
let isShuttingDown = false;
let consecutiveStartupFailures = 0;

function resolveStockfishPath() {
    const candidates = [
        process.env.STOCKFISH_PATH,
        path.resolve(__dirname, '../../ai-service/bin/stockfish.exe'),
        path.resolve(__dirname, '../../ai-service/bin/stockfish'),
        '/usr/games/stockfish',
        '/usr/local/bin/stockfish',
        '/usr/bin/stockfish',
    ];
    for (const cand of candidates) {
        if (cand && fs.existsSync(cand) && fs.statSync(cand).isFile()) {
            return cand;
        }
    }
    return null;
}

function getPoolSize() {
    const envSize = parseInt(process.env.STOCKFISH_POOL_SIZE, 10);
    if (Number.isFinite(envSize) && envSize >= 1) {
        return Math.min(envSize, 16);
    }
    return Math.min(Math.max(2, os.cpus().length - 2), 12);
}

function makeCacheKey(depth, fen) {
    const clean = String(fen).trim();
    const parts = clean.split(/\s+/);
    if (parts.length >= 5) {
        const halfmove = parseInt(parts[4], 10);
        if (Number.isFinite(halfmove) && halfmove < 80) {
            return `${depth}|${parts.slice(0, 4).join(' ')}`;
        }
    }
    return `${depth}|${clean}`;
}

function cacheSet(key, value) {
    if (evalCache.has(key)) {
        evalCache.delete(key);
    } else if (evalCache.size >= MAX_CACHE) {
        const oldestKey = evalCache.keys().next().value;
        evalCache.delete(oldestKey);
    }
    evalCache.set(key, value);
}

function checkTerminalFen(fen) {
    try {
        const board = new Chess(fen);
        if (board.moves().length === 0) {
            const mated = board.isCheckmate();
            return {
                score: mated ? -10000 : 0,
                bestMove: '',
                isMate: mated,
                mateIn: 0,
                pv: '',
            };
        }
    } catch {
        // Fall through for non-standard FENs
    }
    return null;
}

function spawnWorker(sfPath) {
    const proc = spawn(sfPath, [], {
        stdio: ['pipe', 'pipe', 'ignore'],
        windowsHide: true,
    });

    const worker = {
        proc,
        ready: false,
        busy: false,
        exited: false,
        currentTask: null,
        lineBuf: '',
    };

    let resolveReady;
    let rejectReady;
    const readyPromise = new Promise((resolve, reject) => {
        resolveReady = resolve;
        rejectReady = reject;
    });

    const finishTask = (result) => {
        const task = worker.currentTask;
        if (!task) return;
        worker.currentTask = null;
        worker.busy = false;
        cacheSet(task.cacheKey, result);
        task.resolve(result);
        pumpQueue();
    };

    const failTask = (err) => {
        const task = worker.currentTask;
        if (!task) return;
        worker.currentTask = null;
        worker.busy = false;
        task.reject(err);
    };

    proc.stdout.on('data', (chunk) => {
        worker.lineBuf += chunk.toString();
        let newlineIdx;
        while ((newlineIdx = worker.lineBuf.indexOf('\n')) !== -1) {
            const line = worker.lineBuf.slice(0, newlineIdx).trim();
            worker.lineBuf = worker.lineBuf.slice(newlineIdx + 1);
            if (!line) continue;

            if (!worker.ready) {
                if (line === 'readyok') {
                    worker.ready = true;
                    consecutiveStartupFailures = 0;
                    resolveReady();
                    pumpQueue();
                }
                continue;
            }

            const task = worker.currentTask;
            if (!task) continue;

            if (line.includes('score cp ')) {
                const match = line.match(/score cp (-?\d+)/);
                if (match) {
                    task.score = parseInt(match[1], 10);
                    task.isMate = false;
                    task.mateIn = 0;
                }
            } else if (line.includes('score mate ')) {
                const match = line.match(/score mate (-?\d+)/);
                if (match) {
                    task.isMate = true;
                    task.mateIn = parseInt(match[1], 10);
                    task.score = task.mateIn > 0 ? 10000 : -10000;
                }
            }

            const pvIdx = line.indexOf(' pv ');
            if (pvIdx !== -1) {
                task.pv = line.slice(pvIdx + 4).trim().split(/\s+/).slice(0, 6).join(' ');
            }

            if (line.startsWith('bestmove ')) {
                const bm = line.split(/\s+/)[1] || '';
                finishTask({
                    score: task.score,
                    bestMove: bm === '(none)' ? '' : bm,
                    isMate: task.isMate,
                    mateIn: task.mateIn,
                    pv: task.pv || '',
                });
            }
        }
    });

    const handleExit = (err) => {
        if (worker.exited) return;
        worker.exited = true;

        pool = pool.filter((w) => w !== worker);
        if (!worker.ready) {
            consecutiveStartupFailures += 1;
            rejectReady(err || new Error('Stockfish worker exited during startup'));
        }
        failTask(err || new Error('Stockfish worker exited unexpectedly'));

        if (!isShuttingDown && pool.length === 0 && queue.length > 0) {
            if (consecutiveStartupFailures >= MAX_CONSECUTIVE_STARTUP_FAILURES) {
                while (queue.length > 0) {
                    const queued = queue.shift();
                    queued.reject(new Error('Native Stockfish worker failed to start repeatedly'));
                }
                return;
            }
            const nextSfPath = resolveStockfishPath();
            if (nextSfPath) {
                ensurePool(nextSfPath);
            } else {
                while (queue.length > 0) {
                    const queued = queue.shift();
                    queued.reject(new Error('Native Stockfish binary unavailable'));
                }
            }
        }
    };

    proc.on('error', handleExit);
    proc.on('exit', () => handleExit(null));

    proc.stdin.write('uci\nsetoption name Threads value 1\nsetoption name Hash value 16\nisready\n');

    return { worker, readyPromise };
}

function ensurePool(sfPath) {
    if (pool.length > 0) return warmUpPromise || Promise.resolve();
    isShuttingDown = false;
    const size = getPoolSize();
    const readyPromises = [];
    for (let i = 0; i < size; i++) {
        const { worker, readyPromise } = spawnWorker(sfPath);
        pool.push(worker);
        readyPromises.push(readyPromise.catch(() => {}));
    }
    warmUpPromise = Promise.all(readyPromises).then(() => {});
    return warmUpPromise;
}

function pumpQueue() {
    while (queue.length > 0) {
        const idleWorker = pool.find((w) => w.ready && !w.busy);
        if (!idleWorker) return;

        const task = queue.shift();
        if (task.shouldCancel && task.shouldCancel()) {
            task.resolve(null);
            continue;
        }

        const cached = evalCache.get(task.cacheKey);
        if (cached) {
            task.resolve({ ...cached });
            continue;
        }

        idleWorker.busy = true;
        idleWorker.currentTask = task;
        try {
            idleWorker.proc.stdin.write(`position fen ${task.fen}\ngo depth ${task.depth}\n`);
        } catch (err) {
            idleWorker.busy = false;
            idleWorker.currentTask = null;
            task.reject(err);
        }
    }
}

function isAvailable() {
    return Boolean(resolveStockfishPath());
}

function warmUp() {
    const sfPath = resolveStockfishPath();
    if (!sfPath) return Promise.resolve(false);
    return ensurePool(sfPath).then(() => pool.some((w) => w.ready));
}

function evaluateFen(fen, depth = 12, shouldCancel = null) {
    if (shouldCancel && shouldCancel()) {
        return Promise.resolve(null);
    }

    if (typeof fen !== 'string' || !fen.trim() || /[\r\n]/.test(fen)) {
        return Promise.reject(new Error('Invalid FEN position'));
    }

    const cacheKey = makeCacheKey(depth, fen);
    const cached = evalCache.get(cacheKey);
    if (cached) {
        return Promise.resolve({ ...cached });
    }

    const terminal = checkTerminalFen(fen);
    if (terminal) {
        cacheSet(cacheKey, terminal);
        return Promise.resolve({ ...terminal });
    }

    const sfPath = resolveStockfishPath();
    if (!sfPath) {
        return Promise.reject(new Error('Native Stockfish binary not found'));
    }

    if (queue.length >= MAX_QUEUE) {
        return Promise.reject(
            Object.assign(new Error('Analysis queue is full, please retry shortly'), { code: 'QUEUE_FULL' })
        );
    }

    if (pool.length === 0 && queue.length === 0) {
        consecutiveStartupFailures = 0;
    }

    ensurePool(sfPath);

    return new Promise((resolve, reject) => {
        queue.push({
            fen,
            depth,
            cacheKey,
            shouldCancel,
            score: 0,
            isMate: false,
            mateIn: 0,
            pv: '',
            resolve,
            reject,
        });
        pumpQueue();
    });
}

function shutdownPool() {
    isShuttingDown = true;
    warmUpPromise = null;
    consecutiveStartupFailures = 0;

    while (queue.length > 0) {
        const task = queue.shift();
        task.reject(new Error('Stockfish pool shut down'));
    }

    const activePool = pool;
    pool = [];
    for (const worker of activePool) {
        if (worker.currentTask) {
            worker.currentTask.reject(new Error('Stockfish pool shut down'));
            worker.currentTask = null;
        }
        worker.busy = false;
        try {
            worker.proc.stdin?.destroy();
            worker.proc.stdout?.destroy();
            worker.proc.kill();
            worker.proc.unref?.();
        } catch {
            // ignore
        }
    }
}

module.exports = {
    MAX_QUEUE,
    makeCacheKey,
    resolveStockfishPath,
    isAvailable,
    warmUp,
    evaluateFen,
    shutdownPool,
};
