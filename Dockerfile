FROM node:24.23.0-bookworm-slim@sha256:f3690d9da7fcdea20facb2f14f08cbd0f6e442164d8b4bae44f11e850597b48f AS frontend
WORKDIR /build
COPY apps/web/package*.json ./
RUN npm ci
COPY apps/web/ ./
RUN npm run build

FROM python:3.14.6-slim-bookworm@sha256:4c92ffcde4dd6f1ff72a24518f49fd4990b27134987dfa31a733badde66df9f8
WORKDIR /app
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 TORCH_HOME=/var/cache/isl/torch
RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 && rm -rf /var/lib/apt/lists/*
COPY requirements.txt requirements-recognition.txt constraints.txt ./
RUN python -m pip install --no-cache-dir pip==26.1.2 && python -m pip install --no-cache-dir -r requirements-recognition.txt && python -m pip check
COPY api api
COPY migrations migrations
COPY models models
COPY alembic.ini .
COPY --from=frontend /build/dist apps/web/dist
RUN useradd --system --uid 10001 isl && mkdir -p /var/cache/isl/torch && chown -R isl:isl /var/cache/isl
USER isl
EXPOSE 8000
CMD ["sh", "-c", "alembic upgrade head && exec uvicorn api.main:app --host 0.0.0.0 --port 8000"]

