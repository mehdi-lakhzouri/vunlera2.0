"""Loaded by a test worker only: it sends the traces to the stub."""

import os

from app.modules.tracing import langsmith

langsmith._API["us"] = os.environ["STUB_LANGSMITH_URL"]
