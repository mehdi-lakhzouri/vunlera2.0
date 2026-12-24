#!/bin/sh
# Runs a command of IA/ in the vunlera network. IA/.env holds the addresses seen from
# the machine: here, PostgreSQL, Redis and Qdrant are reached by the name of their service.
set -eu

inside() {
  printf '%s' "$1" | sed -E "s#(//|@)(127\.0\.0\.1|localhost):[0-9]+#\1$2#"
}

DATABASE_URL=$(inside "$DATABASE_URL" postgres:5432)
REDIS_URL=$(inside "$REDIS_URL" redis:6379)
QDRANT_URL=$(inside "${QDRANT_URL:-}" qdrant:6333)
export DATABASE_URL REDIS_URL QDRANT_URL

exec "$@"
