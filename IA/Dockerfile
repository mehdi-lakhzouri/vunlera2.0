# One image for the API, the worker and the migrations: only the command changes.
FROM ghcr.io/astral-sh/uv:0.11.25-python3.13-trixie-slim AS build
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy UV_PYTHON_DOWNLOADS=never
WORKDIR /srv
COPY pyproject.toml uv.lock .python-version ./
RUN uv sync --locked --no-dev

FROM python:3.13-slim-trixie
ENV PATH="/srv/.venv/bin:$PATH" PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 APP_HOST=0.0.0.0
WORKDIR /srv
RUN useradd --system --uid 10001 --no-create-home vunlera
COPY --from=build /srv/.venv ./.venv
COPY alembic.ini ./
COPY migrations ./migrations
COPY resources ./resources
COPY app ./app
# An image with an invalid skill is not built.
RUN python -m app.modules.skills validate
USER vunlera
EXPOSE 8000
HEALTHCHECK --interval=15s --timeout=5s --start-period=10s \
  CMD ["python", "-c", "import os, urllib.request as u; u.urlopen(f\"http://127.0.0.1:{os.getenv('APP_PORT') or 8000}/api/v1/health/live\", timeout=3)"]
CMD ["python", "-m", "app.main"]
