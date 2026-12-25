"""What prevents each type of scan, as the screens read it. ZAP is never called."""

import json

import pytest

from tests.integration.scans.conftest import ACTIVE_RULE, ADD_ONS
from tests.support.zap_stub import policy_rule

ALL = ("DISCOVERY", "BASELINE", "ACTIVE", "FULL")
ATTACKS = ("ACTIVE", "FULL")


@pytest.fixture
def blockers(data):
    async def read() -> dict[str, str]:
        types = (await data("GET", "/options"))["types"]
        return {t["type"]: t["blocker"]["code"] for t in types if t["blocker"]}

    return read


@pytest.fixture
def without(db):
    """The last check did not see these add-ons. The policies were read since."""

    async def remove(*names: str) -> None:
        left = [{"id": n, "name": n, "version": v} for n, v in ADD_ONS.items() if n not in names]
        await db.execute(
            "UPDATE zap_settings SET add_ons = $1, inventory_at = policies_synced_at"
            " - interval '1 minute'",
            json.dumps(left),
        )

    return remove


async def test_nothing_is_in_the_way_of_a_ready_zap(blockers, policy):
    await policy()
    assert await blockers() == {}


@pytest.mark.parametrize(
    ("change", "code"),
    [
        ("DELETE FROM zap_settings", "ZAP_NOT_CONFIGURED"),
        ("UPDATE zap_settings SET enabled = false", "ZAP_DISABLED"),
        ("UPDATE zap_settings SET last_status = 'UNREACHABLE'", "ZAP_NOT_CONNECTED"),
        (
            "UPDATE zap_settings SET last_status = NULL, last_checked_at = NULL",
            "ZAP_NOT_CONNECTED",
        ),
    ],
)
async def test_without_zap_no_type_can_run(blockers, policy, db, change, code):
    await policy()
    await db.execute(change)
    assert await blockers() == dict.fromkeys(ALL, code)


@pytest.mark.parametrize(
    ("removed", "types"),
    [
        ("ascanrules", ATTACKS),
        ("pscanrules", ("BASELINE", "FULL")),
        # The others still have the browser spider.
        ("spider", ("ACTIVE",)),
        ("client", ()),
    ],
)
async def test_an_add_on_only_blocks_the_types_that_need_it(
    blockers, data, policy, without, removed, types
):
    await policy()
    await without(removed)
    assert await blockers() == dict.fromkeys(types, "ADD_ONS_MISSING")
    options = await data("GET", "/options")
    named = {
        name for t in options["types"] if t["blocker"] for name in t["blocker"]["missingAddOns"]
    }
    assert named == ({removed} if types else set())


async def test_nothing_explores_without_any_spider(blockers, policy, without):
    await policy()
    await without("spider", "client")
    assert await blockers() == dict.fromkeys(ALL, "ADD_ONS_MISSING")


@pytest.mark.parametrize(
    ("change", "code"),
    [
        (
            "UPDATE zap_settings SET policies_synced_at = NULL, policies_sync_attempted_at = NULL",
            "RULES_NOT_SYNCHRONIZED",
        ),
        (
            "UPDATE zap_settings SET policies_synced_at = NULL, policies_sync_attempted_at = NULL,"
            " rules_sync_attempted_at = now(), rules_synced_at = now()",
            "POLICIES_NOT_SYNCHRONIZED",
        ),
        ("UPDATE zap_scan_policies SET unavailable_at = now()", "NO_POLICY"),
        ("DELETE FROM zap_scan_policies", "NO_POLICY"),
        ("UPDATE zap_rules SET unavailable_at = now()", "POLICIES_INCOMPATIBLE"),
    ],
)
async def test_an_attack_needs_a_policy_that_zap_can_run(blockers, policy, db, change, code):
    await policy()
    await db.execute(change)
    assert await blockers() == dict.fromkeys(ATTACKS, code)


async def test_one_policy_that_can_run_is_enough(blockers, policy):
    await policy()
    await policy(policy_rule(ACTIVE_RULE), policy_rule(99999))
    assert await blockers() == {}


async def test_another_add_on_makes_the_policies_stale_until_they_are_read_again(
    blockers, policy, db
):
    await policy()
    await db.execute(
        "UPDATE zap_settings SET policies_add_ons_hash = $1, inventory_at = now()", "0" * 64
    )
    assert await blockers() == dict.fromkeys(ATTACKS, "POLICIES_STALE")
    # What a synchronization writes.
    await db.execute("UPDATE zap_settings SET policies_synced_at = now() + interval '1 second'")
    assert await blockers() == {}
