FROM node:24-bookworm-slim AS web
WORKDIR /web
COPY frontend/package*.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

FROM python:3.12-slim-bookworm
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 \
    UVICORN_PROXY_HEADERS=false
WORKDIR /srv/almaestate/backend
COPY backend/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt && \
    useradd --create-home --uid 10001 alma && \
    mkdir -p /srv/almaestate/uploads && chown alma:alma /srv/almaestate/uploads
COPY backend/ ./
COPY data/ ../data/
COPY --from=web /web/dist ../frontend/dist/
USER alma
EXPOSE 8000
CMD ["sh","-ec","python -m alembic upgrade head && python -m app.services.importer && python -m app.manage ensure-admin && exec python -m uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
