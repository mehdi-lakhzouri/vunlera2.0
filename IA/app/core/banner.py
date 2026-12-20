"""Development startup banner. Plain ASCII: Windows consoles may not use UTF-8."""

from rich.console import Console
from rich.table import Table
from rich.text import Text

from app import __version__
from app.core.config import Settings
from app.core.resources import DependencyStatus

_LOGO = r"""
 __     __            _
 \ \   / /   _ _ __ | | ___ _ __ __ _
  \ \ / / | | | '_ \| |/ _ \ '__/ _` |
   \ V /| |_| | | | | |  __/ | | (_| |
    \_/  \__,_|_| |_|_|\___|_|  \__,_|
"""

_LABELS = {"database": "PostgreSQL", "redis": "Redis", "qdrant": "Qdrant"}


def local_url(settings: Settings) -> str:
    """0.0.0.0 is where the server listens, not an address to open."""
    host = "localhost" if settings.app_host in {"0.0.0.0", "::"} else settings.app_host  # noqa: S104
    return f"http://{host}:{settings.app_port}"


def print_banner(
    settings: Settings,
    statuses: dict[str, DependencyStatus],
    console: Console | None = None,
) -> None:
    console = console or Console(highlight=False)
    url = local_url(settings)

    rows = Table.grid(padding=(0, 2))
    rows.add_column(style="dim", min_width=13)
    rows.add_column()
    rows.add_row("- Environment", settings.app_env.value)
    rows.add_row("- API", f"{url}/api/v1")
    if settings.swagger_enabled:
        rows.add_row("- Swagger", f"{url}/api/docs")
    for name, status in statuses.items():
        up = status == "up"
        label = Text("connected" if up else "unreachable", style="green" if up else "bold red")
        rows.add_row(f"- {_LABELS[name]}", label)

    console.print(Text(_LOGO.strip("\n"), style="bold cyan"))
    console.print(Text.assemble(("\n Vunlera Security & AI Engine", "bold"), f" {__version__}"))
    console.print(rows)
    console.print()
