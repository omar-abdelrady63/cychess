FROM python:3.11-slim

RUN useradd -m -u 1000 appuser

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    stockfish \
    curl \
    && rm -rf /var/lib/apt/lists/*

COPY --chown=appuser:appuser requirements.txt .

RUN pip install --no-cache-dir --index-url https://download.pytorch.org/whl/cpu "torch>=2.8.0,<2.9" && \
    pip install --no-cache-dir -r requirements.txt

COPY --chown=appuser:appuser app ./app

RUN mkdir -p /app/data && chown -R appuser:appuser /app

ENV STOCKFISH_PATH=/usr/games/stockfish
ENV AI_DATA_DIR=/app/data
ENV PYTHONUNBUFFERED=1
ENV PORT=8000

USER appuser

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
    CMD sh -c "curl -f http://localhost:${PORT:-8000}/health || exit 1"

CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
