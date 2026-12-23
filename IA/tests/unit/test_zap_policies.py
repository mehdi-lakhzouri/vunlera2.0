from datetime import UTC, datetime, timedelta

import pytest

from app.integrations.zap.client import PolicyRule
from app.integrations.zap.enums import ZapPolicySource, ZapPolicyStatus, ZapStaleReason
from app.integrations.zap.policies.compatibility import evaluate
from app.integrations.zap.policies.discovery import add_ons_hash, configuration
from app.integrations.zap.policies.provenance import provenance_of
from app.integrations.zap.tables import ZapScanPolicy, ZapSettings
from tests.support.zap_stub import policy_rule

SYNCED = datetime(2026, 12, 1, tzinfo=UTC)
BEFORE, AFTER = SYNCED - timedelta(hours=1), SYNCED + timedelta(hours=1)
ADD_ONS = [{"id": "ascanrules", "version": "79.0.0"}]


def rules(*configured):
    return [PolicyRule.model_validate(rule) for rule in configured]


def policy(*configured, **fields):
    content, digest = configuration(rules(*configured))
    return ZapScanPolicy(name="P", rules_config=content, configuration_hash=digest, **fields)


def zap(**fields):
    known = {
        "policies_synced_at": SYNCED,
        "policies_zap_version": "2.17.1",
        "policies_add_ons_hash": add_ons_hash({"ascanrules": "79.0.0"}),
        "version": "2.17.1",
        "last_success_at": AFTER,
        "add_ons": ADD_ONS,
        "inventory_at": AFTER,
        "rules_synced_at": BEFORE,
        "rules_zap_version": "2.17.1",
    }
    return ZapSettings(**known | fields)


def test_the_hash_ignores_the_order_and_sees_every_setting():
    one, two = policy_rule(1, depends_on=(3, 2)), policy_rule(2)
    content, digest = configuration(rules(one, two))
    assert [rule["plugin_id"] for rule in content] == [1, 2]
    assert configuration(rules(two, policy_rule(1, depends_on=(2, 3)))) == (content, digest)
    for change in (
        policy_rule(1, enabled=False, depends_on=(2, 3)),
        policy_rule(1, depends_on=(2, 3), attackStrength="HIGH"),
        policy_rule(1, depends_on=(2, 3), alertThreshold="LOW"),
        policy_rule(1, depends_on=(2, 3), allDependenciesAvailable="false"),
        policy_rule(1),
    ):
        assert configuration(rules(change, two))[1] != digest


@pytest.mark.parametrize(
    ("name", "add_ons", "source", "source_name", "described"),
    [
        ("API", {"scanpolicies"}, "ADD_ON", "scanpolicies", True),
        ("Default Policy", {"scanpolicies"}, "ADD_ON", "scanpolicies", True),
        # Without the add-on, nothing says that the policy is the published one.
        ("API", {"sequence"}, "UNKNOWN", None, False),
        ("Default Policy", set(), "UNKNOWN", None, False),
        ("Sequence", {"sequence"}, "ADD_ON", "sequence", False),
        ("St-High-Th-Low", set(), "DOCKER_IMAGE", "zaproxy/zaproxy", False),
        ("api", {"scanpolicies"}, "UNKNOWN", None, False),
    ],
)
def test_provenance(name, add_ons, source, source_name, described):
    found = provenance_of(name, add_ons)
    assert (found.source, found.source_name) == (ZapPolicySource(source), source_name)
    assert bool(found.description) is described


def test_a_current_policy_whose_rules_are_installed():
    found = evaluate(policy(policy_rule(0), policy_rule(1)), {0: True, 1: True}, zap())
    assert found.status is ZapPolicyStatus.AVAILABLE
    assert found.compatible
    assert (found.stale_reasons, found.missing, found.unmet, found.unlisted) == ([], [], [], [])


def test_missing_rules():
    found = evaluate(
        policy(policy_rule(1), policy_rule(2), policy_rule(3, enabled=False)), {1: False}, zap()
    )
    assert found.status is ZapPolicyStatus.INCOMPATIBLE
    assert [(rule.plugin_id, rule.enabled, rule.reason.value) for rule in found.missing] == [
        (1, True, "UNAVAILABLE"),
        (2, True, "NOT_IN_CATALOG"),
        (3, False, "NOT_IN_CATALOG"),
    ]


def test_a_disabled_rule_cannot_make_a_policy_incompatible():
    broken = policy_rule(2, enabled=False, allDependenciesAvailable="false")
    found = evaluate(policy(policy_rule(1, enabled=False), broken), {2: True}, zap())
    assert found.status is ZapPolicyStatus.AVAILABLE
    assert len(found.missing) == 1
    assert found.unmet == []


def test_an_unavailable_dependency():
    broken = policy_rule(1, allDependenciesAvailable="false")
    found = evaluate(policy(broken), {1: True}, zap())
    assert found.status is ZapPolicyStatus.INCOMPATIBLE
    assert [rule.plugin_id for rule in found.unmet] == [1]


@pytest.mark.parametrize(
    ("changes", "reasons"),
    [
        ({"policies_synced_at": None}, ["INSTANCE_CHANGED"]),
        ({"version": "2.18.0"}, ["VERSION_CHANGED"]),
        ({"rules_synced_at": AFTER, "rules_zap_version": "2.18.0"}, ["VERSION_CHANGED"]),
        ({"add_ons": [{"id": "ascanrules", "version": "80"}]}, ["ADD_ONS_CHANGED"]),
        ({"add_ons": []}, ["ADD_ONS_CHANGED"]),
        ({"version": "2.18.0", "add_ons": []}, ["VERSION_CHANGED", "ADD_ONS_CHANGED"]),
        # Seen before the synchronization: it knows better.
        ({"version": "2.16.0", "last_success_at": BEFORE}, []),
        ({"add_ons": [], "inventory_at": BEFORE}, []),
        ({"version": None, "last_success_at": None, "add_ons": None, "inventory_at": None}, []),
    ],
)
def test_freshness(changes, reasons):
    found = evaluate(policy(policy_rule(1)), {1: True}, zap(**changes))
    assert found.stale_reasons == [ZapStaleReason(reason) for reason in reasons]
    assert found.status is (ZapPolicyStatus.STALE if reasons else ZapPolicyStatus.AVAILABLE)


def test_new_rules_make_a_policy_stale_only_when_they_were_found_later():
    installed = {1: True, 2: True, 3: False}
    later = evaluate(policy(policy_rule(1)), installed, zap(rules_synced_at=AFTER))
    assert later.stale_reasons == [ZapStaleReason.RULES_CHANGED]
    assert later.unlisted == [2]
    earlier = evaluate(policy(policy_rule(1)), installed, zap())
    assert (earlier.status, earlier.unlisted) == (ZapPolicyStatus.AVAILABLE, [2])


def test_an_absent_policy_is_unavailable_before_anything_else():
    gone = policy(policy_rule(1), unavailable_at=SYNCED)
    found = evaluate(gone, {}, None)
    assert found.status is ZapPolicyStatus.UNAVAILABLE
    assert found.stale_reasons == [ZapStaleReason.INSTANCE_CHANGED]
    assert not found.compatible
