"""The command that attaches the alerts that were stored before the findings."""

from uuid import uuid4

import pytest
from sqlalchemy import text

from app.modules.findings import backfill, linking
from app.modules.findings.backfill import Summary, apply, preview
from app.modules.findings.linking import link_scan
from tests.integration.scans.conftest import APP
from tests.integration.scans.test_findings import FEBRUARY, JANUARY, MARCH, findings, stored
from tests.support.processes import run

__all__ = ["findings", "stored"]

TABLES = ("scans", "scan_resources", "scan_alerts")


@pytest.fixture
def database(app, client):
    return app.state.resources.database


@pytest.fixture
async def history(stored):
    """Six alerts of four scans, about four things. Newest first."""
    return [
        await stored({}, at=MARCH),
        await stored({}, {"param": "sort"}, at=FEBRUARY, status="CANCELLED"),
        await stored({}, {"url": f"{APP}/other"}, at=JANUARY),
        await stored({}, target=str(uuid4())),
    ]


async def snapshot(db):
    return [await db.fetch(f"SELECT * FROM {table} ORDER BY id") for table in TABLES]


async def test_the_dry_run_writes_nothing_and_tells_the_truth(history, database, db):
    before = await snapshot(db)
    expected = Summary(scans=4, findings=4, occurrences=6)
    assert await preview(database) == expected
    assert await db.fetchval("SELECT count(*) FROM findings") == 0
    assert await apply(database) == expected
    assert await snapshot(db) == before
    # Nothing is left to do.
    assert await preview(database) == await apply(database) == Summary()


async def test_the_dates_do_not_depend_on_the_order(history, database, findings, link_one):
    await link_one(history[0])
    assert await preview(database) == Summary(scans=3, findings=3, occurrences=5)
    await apply(database)
    seen = next(f for f in (await findings())["items"] if f["scanCount"] == 3)
    assert (seen["firstSeenAt"], seen["lastSeenAt"]) == (
        "2026-01-01T00:00:00Z",
        "2026-03-01T00:00:00Z",
    )


@pytest.fixture
def link_one(database):
    async def link(scan):
        async with database.sessions.begin() as session:
            await link_scan(session, scan)

    return link


async def test_a_scan_that_fails_does_not_stop_the_others(history, database, monkeypatch):
    async def fail_once(session, scan_id):
        linked = await link_scan(session, scan_id)
        if scan_id == history[1]:
            await session.execute(text("SELECT 1 / 0"))
        return linked

    monkeypatch.setattr(backfill, "link_scan", fail_once)
    assert await apply(database) == Summary(scans=3, findings=3, occurrences=4, failed=1)
    monkeypatch.setattr(backfill, "link_scan", linking.link_scan)
    assert await apply(database) == Summary(scans=1, findings=1, occurrences=2)


async def test_the_command(history, db):
    command = "app.modules.findings.backfill"
    counted = run(command)
    assert counted.returncode == 0, counted.stderr
    assert "Dry run: nothing was written." in counted.stdout
    assert await db.fetchval("SELECT count(*) FROM findings") == 0
    written = run(command, "--apply")
    assert written.returncode == 0, written.stderr
    assert await db.fetchval("SELECT count(*) FROM findings") == 4
    assert await db.fetchval("SELECT count(*) FROM finding_occurrences") == 6
