"""Runs the real entry points in their own process."""

import os
import socket
import subprocess
import sys
import time
from collections.abc import Callable, Generator
from contextlib import contextmanager
from pathlib import Path
from tempfile import TemporaryFile

from app.core.config import MigrationSettings, Settings
from tests.support.environment import TEST_ENV

ROOT = Path(__file__).resolve().parents[2]
# The entry points read `.env` in the current directory. Running them from here,
# where there is none, keeps them away from the developer's databases.
WORKING_DIRECTORY = ROOT / "tests"
_VARIABLES = {name.upper() for name in Settings.model_fields | MigrationSettings.model_fields}


def process_env(**overrides: str) -> dict[str, str]:
    inherited = {name: value for name, value in os.environ.items() if name not in _VARIABLES}
    return inherited | TEST_ENV | {"PYTHONPATH": str(ROOT), "PYTHONUTF8": "1"} | overrides


def run(*arguments: str, **env: str) -> subprocess.CompletedProcess[str]:
    # Files, not pipes: a grandchild that outlives the timeout would keep a pipe
    # open, and Windows would wait for it forever.
    with TemporaryFile("w+", encoding="utf-8") as out, TemporaryFile("w+", encoding="utf-8") as err:
        result = subprocess.run(
            [sys.executable, "-m", *arguments],
            cwd=WORKING_DIRECTORY,
            env=process_env(**env),
            stdout=out,
            stderr=err,
            timeout=60,
            check=False,
        )
        out.seek(0)
        err.seek(0)
        return subprocess.CompletedProcess(result.args, result.returncode, out.read(), err.read())


@contextmanager
def running(log: Path, *arguments: str, **env: str) -> Generator[subprocess.Popen[bytes]]:
    with log.open("wb") as output:
        process = subprocess.Popen(
            [sys.executable, "-m", *arguments],
            cwd=WORKING_DIRECTORY,
            env=process_env(**env),
            stdout=output,
            stderr=subprocess.STDOUT,
        )
        try:
            yield process
        finally:
            if process.poll() is None:
                process.terminate()
            try:
                process.wait(30)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait(10)


def wait_until(condition: Callable[[], bool], what: str, timeout: float = 30) -> None:
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        if condition():
            return
        time.sleep(0.1)
    raise AssertionError(f"Timed out waiting for {what}")


def free_port() -> int:
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        return probe.getsockname()[1]
