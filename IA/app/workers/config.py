"""Celery options derived from the validated settings."""

import sys
from typing import Any

from app.core.config import Settings

DEFAULT_QUEUE = "vunlera-ai.default"
# Of a worker of its own: `celery ... worker -Q vunlera-ai.telemetry`.
TELEMETRY_QUEUE = "vunlera-ai.telemetry"
# A scan: five hours, the wait for ZAP, what the scan before left in it, then its own results
# and the cleaning.
LONGEST_TASK_SECONDS = 5 * 3_600 + 2_700


def celery_options(settings: Settings) -> dict[str, Any]:
    # Keeps the keys of this service apart from those of backend-next.
    transport = {"global_keyprefix": settings.redis_key_prefix}
    return {
        "broker_url": str(settings.redis_url),
        "result_backend": str(settings.redis_url),
        "broker_transport_options": transport
        | {
            # A task is delivered again after this delay: it must outlast any run.
            "visibility_timeout": max(
                LONGEST_TASK_SECONDS + 600, 2 * settings.worker_time_limit_seconds
            ),
            "socket_connect_timeout": 5,
        },
        "result_backend_transport_options": transport,
        "broker_connection_retry_on_startup": True,
        # JSON only: pickle would execute whatever is written to the broker.
        "task_serializer": "json",
        "result_serializer": "json",
        "accept_content": ["json"],
        "timezone": "UTC",
        "enable_utc": True,
        "task_default_queue": DEFAULT_QUEUE,
        # Another worker takes them: none waits in front of a scan or an agent.
        "task_routes": {"telemetry.*": {"queue": TELEMETRY_QUEUE}},
        "task_track_started": True,
        # Acknowledged once finished: a task lost with its machine runs again, so
        # every task must be idempotent.
        "task_acks_late": True,
        "worker_prefetch_multiplier": 1,
        "task_soft_time_limit": settings.worker_soft_time_limit_seconds,
        "task_time_limit": settings.worker_time_limit_seconds,
        "result_expires": settings.worker_result_ttl_seconds,
        "worker_concurrency": settings.worker_concurrency,
        # Celery has no prefork pool on Windows. The solo pool runs one task at a
        # time and ignores the time limits: development only.
        "worker_pool": "solo" if sys.platform == "win32" else "prefork",
        "worker_soft_shutdown_timeout": settings.shutdown_timeout_seconds,
        "worker_hijack_root_logger": False,
        "worker_redirect_stdouts": False,
    }
