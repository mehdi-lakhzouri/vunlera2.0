"""Where a policy comes from.

ZAP only tells the names of its policies. These are the names of the policies that the
ZAP project publishes, and what it says of them. A policy keeps its name when someone
edits it in ZAP, so a source tells who published the policy, not that it is intact.
"""

from collections.abc import Container
from dataclasses import dataclass

from app.integrations.zap.enums import ZapPolicySource

# https://www.zaproxy.org/docs/desktop/addons/scan-policies/
_SCAN_POLICIES = {
    "API": "A policy focusing on issues likely to impact APIs and not UI.",
    "Default Policy": "A policy which enables all of the installed active scan rules.",
    "Dev CICD": "This policy is designed to be used by developers in a CI/CD pipeline.",
    "Dev Full": (
        "A developer focused policy, including a superset of the dev standard with a greater "
        "variety of potential findings and only minimal environmental/server related rules, "
        "intended for use in a dev environment."
    ),
    "Dev Standard": (
        "A developer focused policy meant to perform fairly quickly while providing a greater "
        "set of results than the CICD policy, intended for use in a dev environment."
    ),
    "Pen Test": (
        "A policy which enables all of the installed active scan rules with the exception of "
        "the Example rules."
    ),
    "QA CICD": (
        "A quality assurance focused policy meant to perform fairly quickly while providing a "
        "greater set of results than developer policies, intended for use in a CI/CD pipeline "
        "for a QA/staging environment."
    ),
    "QA Full": (
        "A quality assurance focused policy, including a superset of the QA standard with a "
        "greater variety of potential findings with more environmental/server related rules, "
        "intended for use in a QA/Staging environment."
    ),
    "QA Standard": (
        "A quality assurance focused policy meant to perform fairly quickly while providing a "
        "greater set of results than developer policies, intended for use in a QA/staging "
        "environment."
    ),
}
# Files of addOns/*/src/main/zapHomeFiles/policies in zaproxy/zap-extensions.
_ADD_ONS: dict[str, dict[str, str | None]] = {
    "scanpolicies": {**_SCAN_POLICIES},
    "sequence": {"Sequence": None},
}
# Files of docker/policies in zaproxy/zaproxy. Its Default Policy is left out: ZAP also
# creates one with that name when it has no policy.
_DOCKER_IMAGE = "zaproxy/zaproxy"
_DOCKER_POLICIES = frozenset(
    {
        "API-Minimal",
        "St-High-Th-High",
        "St-High-Th-Low",
        "St-High-Th-Med",
        "St-Ins-Th-High",
        "St-Ins-Th-Low",
        "St-Ins-Th-Med",
        "St-Low-Th-High",
        "St-Low-Th-Low",
        "St-Low-Th-Med",
        "St-Med-Th-High",
        "St-Med-Th-Low",
    }
)


@dataclass(frozen=True, slots=True)
class Provenance:
    source: ZapPolicySource
    source_name: str | None = None
    description: str | None = None


def provenance_of(policy: str, installed_add_ons: Container[str]) -> Provenance:
    for add_on, policies in _ADD_ONS.items():
        if policy in policies and add_on in installed_add_ons:
            return Provenance(ZapPolicySource.ADD_ON, add_on, policies[policy])
    if policy in _DOCKER_POLICIES:
        return Provenance(ZapPolicySource.DOCKER_IMAGE, _DOCKER_IMAGE)
    return Provenance(ZapPolicySource.UNKNOWN)
