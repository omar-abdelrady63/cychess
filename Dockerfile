FROM node:20-bookworm-slim AS base

RUN apt-get update && apt-get install -y --no-install-recommends \
    stockfish \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package*.json ./

RUN if [ -f package-lock.json ]; then npm ci --omit=dev; else npm install --omit=dev; fi

COPY --chown=node:node . .

ENV NODE_ENV=production
ENV PORT=5000
ENV STOCKFISH_PATH=/usr/games/stockfish
ENV NODE_OPTIONS="--max-old-space-size=384"

EXPOSE 5000

HEALTHCHECK --interval=30s --timeout=3s --start-period=40s --retries=3 \
    CMD node -e "fetch('http://localhost:' + (process.env.PORT || 5000) + '/api/health').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

LABEL maintainer="CyChess Team"
LABEL description="CyChess Node.js Backend with Express, Socket.IO, and MongoDB"
LABEL version="1.0"

USER node

CMD ["node", "server.js"]
