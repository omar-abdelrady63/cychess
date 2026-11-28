import { Chess } from 'chess.js';

function parseUciLine(msg, state) {
    if (msg.includes('score cp')) {
        const match = msg.match(/score cp (-?\d+)/);
        if (match) {
            state.score = parseInt(match[1], 10);
            state.isMate = false;
            state.mateIn = 0;
        }
    } else if (msg.includes('score mate')) {
        const match = msg.match(/score mate (-?\d+)/);
        if (match) {
            state.isMate = true;
            state.mateIn = parseInt(match[1], 10);
            state.score = state.mateIn > 0 ? 10000 : -10000;
        }
    }
    const pvIdx = msg.indexOf(' pv ');
    if (pvIdx !== -1) {
        state.pv = msg.slice(pvIdx + 4).trim().split(/\s+/).slice(0, 6).join(' ');
    }
    if (msg.includes('bestmove')) {
        const match = msg.match(/bestmove (\S+)/);
        if (match) {
            return match[1] === '(none)' ? '' : match[1];
        }
    }
    return null;
}

class StockfishService {
    constructor() {
        if (StockfishService.instance) {
            return StockfishService.instance;
        }

        this.engine = null;
        this.isReady = false;
        this.initPromise = null;
        this.activeRequests = new Map();
        this.requestIdCounter = 0;
        this.needsSync = false;

        StockfishService.instance = this;
    }

    init() {
        if (this.isReady && this.engine) return Promise.resolve();
        if (this.initPromise) return this.initPromise;

        const rawPromise = new Promise((resolve, reject) => {
            let initTimeout = null;
            let initRejected = false;

            const cleanupOnError = (error) => {
                if (initRejected) return;
                initRejected = true;
                if (initTimeout) clearTimeout(initTimeout);
                this.isReady = false;
                this.needsSync = false;

                if (this.engine) {
                    try {
                        this.engine.terminate();
                    } catch (e) {
                        console.warn('Error terminating worker during cleanup:', e);
                    }
                    this.engine = null;
                }
                reject(error);
            };

            try {
                const stockfishUrl = `${window.location.origin}/stockfish.js`;
                this.engine = new Worker(stockfishUrl);

                initTimeout = setTimeout(() => {
                    if (!this.isReady && !initRejected) {
                        cleanupOnError(new Error('Stockfish initialization timeout after 15 seconds'));
                    }
                }, 15000);

                this.engine.onmessage = (event) => {
                    if (!event || event.data === undefined || event.data === null) return;
                    const message = event.data;

                    if (typeof message === 'string' && message.startsWith('error:')) {
                        cleanupOnError(new Error(message.substring(7)));
                        return;
                    }

                    this.handleMessage(message);

                    if (typeof message === 'string' && message.includes('uciok') && !initRejected) {
                        clearTimeout(initTimeout);
                        this.isReady = true;
                        resolve();
                    }
                };

                this.engine.onerror = (error) => {
                    cleanupOnError(new Error(`Worker error: ${error.message || 'Unknown error'}`));
                };

                this.engine.postMessage('uci');
            } catch (error) {
                cleanupOnError(error);
            }
        });

        const trackedPromise = rawPromise.catch((err) => {
            if (this.initPromise === trackedPromise) {
                this.initPromise = null;
            }
            throw err;
        });
        this.initPromise = trackedPromise;
        return trackedPromise;
    }

    sendCommand(command) {
        if (!this.engine) {
            console.error('Engine not initialized');
            return;
        }
        if (!command || typeof command !== 'string') return;
        this.engine.postMessage(command);
    }

    handleMessage(message) {
        const msg = typeof message === 'string' ? message : String(message);
        for (const request of this.activeRequests.values()) {
            request.callback?.(msg);
        }
    }

    async analyzePosition(fen, depth = 12, timeout = 30000) {
        if (!this.isReady || !this.engine) {
            await this.init();
        }
        if (!fen || typeof fen !== 'string') {
            throw new Error('Invalid FEN position');
        }
        if (this.activeRequests.size > 0) {
            this.stop('Superseded by new analysis');
        }

        try {
            const board = new Chess(fen);
            if (board.moves().length === 0) {
                const mated = board.isCheckmate();
                return {
                    score: mated ? -10000 : 0,
                    bestMove: '',
                    isMate: mated,
                    mateIn: 0
                };
            }
        } catch {
            // Fall through if FEN is non-standard or mocked
        }

        return new Promise((resolve, reject) => {
            const requestId = ++this.requestIdCounter;
            const state = { score: 0, isMate: false, mateIn: 0 };
            let settled = false;
            let waitingForSync = this.needsSync;

            const timeoutId = setTimeout(() => {
                if (!settled) {
                    settled = true;
                    this.needsSync = true;
                    this.activeRequests.delete(requestId);
                    this.stop('Analysis timeout');
                    reject(new Error(`Analysis timeout after ${timeout}ms`));
                }
            }, timeout);

            const callback = (msg) => {
                if (settled) return;

                if (waitingForSync) {
                    if (msg.trim() === 'readyok') {
                        waitingForSync = false;
                        this.needsSync = false;
                    }
                    return;
                }

                const bestMove = parseUciLine(msg, state);
                if (bestMove !== null) {
                    settled = true;
                    clearTimeout(timeoutId);
                    this.activeRequests.delete(requestId);
                    resolve({
                        score: state.score,
                        bestMove,
                        isMate: state.isMate,
                        mateIn: state.mateIn,
                        ...(state.pv ? { pv: state.pv } : {}),
                    });
                }
            };

            const rejectReq = (err) => {
                if (settled) return;
                settled = true;
                clearTimeout(timeoutId);
                this.activeRequests.delete(requestId);
                reject(err);
            };

            this.activeRequests.set(requestId, { callback, timeoutId, reject: rejectReq });

            try {
                if (waitingForSync) {
                    this.sendCommand('isready');
                }
                this.sendCommand(`position fen ${fen}`);
                this.sendCommand(`go depth ${depth}`);
            } catch (error) {
                rejectReq(error);
            }
        });
    }

    stop(reason = 'Analysis stopped') {
        if (this.engine) {
            if (this.activeRequests.size > 0) {
                this.needsSync = true;
            }
            try {
                this.sendCommand('stop');
            } catch {
                // ignore
            }
        }

        for (const request of Array.from(this.activeRequests.values())) {
            request.reject?.(new Error(reason));
        }
        this.activeRequests.clear();
    }

    quit() {
        this.stop('Stockfish engine quit');

        if (this.engine) {
            try {
                this.sendCommand('quit');
            } catch {
                // ignore
            }
            try {
                this.engine.terminate();
            } catch {
                // ignore
            }
            this.engine = null;
        }

        this.isReady = false;
        this.initPromise = null;
        this.needsSync = false;
    }

    async analyzeBatch(fens, depth = 12, onResult = null, signal = null) {
        if (!Array.isArray(fens) || fens.length === 0) return [];
        if (signal?.aborted) {
            throw new Error('Analysis aborted');
        }

        const results = new Array(fens.length).fill(null);
        const pendingIndices = [];

        for (let i = 0; i < fens.length; i++) {
            try {
                const board = new Chess(fens[i]);
                if (board.moves().length === 0) {
                    const mated = board.isCheckmate();
                    const terminalRes = {
                        score: mated ? -10000 : 0,
                        bestMove: '',
                        isMate: mated,
                        mateIn: 0
                    };
                    results[i] = terminalRes;
                    onResult?.(i, terminalRes);
                    continue;
                }
            } catch {
                // Fall through to worker evaluation
            }
            pendingIndices.push(i);
        }

        if (pendingIndices.length === 0) {
            return results;
        }

        const hw = typeof navigator !== 'undefined' && navigator.hardwareConcurrency ? navigator.hardwareConcurrency : 4;
        const poolSize = Math.min(hw, 4, pendingIndices.length);
        const stockfishUrl = `${window.location.origin}/stockfish.js`;
        const workers = [];
        let cursor = 0;
        let aborted = false;

        const terminateAll = () => {
            for (const w of workers) {
                try {
                    w.terminate();
                } catch {
                    // ignore
                }
            }
        };

        const onAbort = () => {
            aborted = true;
            terminateAll();
        };
        signal?.addEventListener('abort', onAbort, { once: true });

        const runWorker = async () => {
            if (aborted || signal?.aborted) return;
            const worker = new Worker(stockfishUrl);
            workers.push(worker);

            await new Promise((resolve, reject) => {
                const initTimer = setTimeout(() => reject(new Error('Stockfish worker init timeout')), 15000);
                worker.onerror = (err) => {
                    clearTimeout(initTimer);
                    reject(new Error(`Worker error: ${err?.message || 'Unknown error'}`));
                };
                worker.onmessage = (ev) => {
                    const msg = typeof ev?.data === 'string' ? ev.data : String(ev?.data || '');
                    if (msg.startsWith('error:')) {
                        clearTimeout(initTimer);
                        reject(new Error(msg.substring(7)));
                        return;
                    }
                    if (msg.includes('uciok')) {
                        clearTimeout(initTimer);
                        resolve();
                    }
                };
                worker.postMessage('uci');
            });

            while (!aborted && !signal?.aborted) {
                const listPos = cursor++;
                if (listPos >= pendingIndices.length) break;
                const fenIdx = pendingIndices[listPos];
                const fen = fens[fenIdx];

                const evalRes = await new Promise((resolve, reject) => {
                    const state = { score: 0, isMate: false, mateIn: 0 };
                    let settled = false;

                    const timer = setTimeout(() => {
                        if (!settled) {
                            settled = true;
                            reject(new Error('Analysis timeout after 30000ms'));
                        }
                    }, 30000);

                    worker.onerror = (err) => {
                        if (!settled) {
                            settled = true;
                            clearTimeout(timer);
                            reject(new Error(`Worker error: ${err?.message || 'Unknown error'}`));
                        }
                    };

                    worker.onmessage = (ev) => {
                        if (settled) return;
                        const msg = typeof ev?.data === 'string' ? ev.data : String(ev?.data || '');
                        const bestMove = parseUciLine(msg, state);
                        if (bestMove !== null) {
                            settled = true;
                            clearTimeout(timer);
                            resolve({
                                score: state.score,
                                bestMove,
                                isMate: state.isMate,
                                mateIn: state.mateIn,
                                ...(state.pv ? { pv: state.pv } : {}),
                            });
                        }
                    };

                    worker.postMessage(`position fen ${fen}`);
                    worker.postMessage(`go depth ${depth}`);
                });

                if (aborted || signal?.aborted) break;
                results[fenIdx] = evalRes;
                onResult?.(fenIdx, evalRes);
            }
        };

        try {
            await Promise.all(Array.from({ length: poolSize }, () => runWorker()));
            if (aborted || signal?.aborted) {
                throw new Error('Analysis aborted');
            }
            return results;
        } finally {
            signal?.removeEventListener('abort', onAbort);
            terminateAll();
        }
    }
}

const stockfishService = new StockfishService();
export default stockfishService;
