"""What ZAP can do, deduced from the add-ons that provide it."""

from collections.abc import Iterable
from dataclasses import dataclass

from app.integrations.zap.enums import ZapCapabilityName as Name

# The identifiers are those of https://www.zaproxy.org/addons/.
_ADD_ONS: dict[Name, tuple[str, ...]] = {
    Name.TRADITIONAL_SPIDER: ("spider",),
    Name.AJAX_SPIDER: ("spiderAjax", "selenium"),
    Name.CLIENT_SPIDER: ("client", "selenium"),
    Name.PASSIVE_SCAN: ("pscan", "pscanrules"),
    Name.ACTIVE_SCAN: ("ascanrules",),
    Name.AUTHENTICATION: ("authhelper", "selenium"),
    Name.AI_AUTHENTICATION: ("authhelper", "selenium", "zest", "llm"),
    Name.OPENAPI_IMPORT: ("openapi",),
    Name.GRAPHQL_IMPORT: ("graphql",),
    Name.SOAP_IMPORT: ("soap",),
    Name.CALLBACKS: ("oast",),
}
# Their rules are not proven yet: they only run when a user chooses them in a scan.
EXPERIMENTAL = ("ascanrulesBeta", "ascanrulesAlpha", "pscanrulesBeta", "pscanrulesAlpha")
# The same, said of one rule.
EXPERIMENTAL_MATURITIES = ("beta", "alpha", "example")
# What an ADMIN installs or updates from Vunlera. Not `network`: it restarts the server that
# answers us, and ZAP always has it.
MANAGED = tuple(
    dict.fromkeys([*(add_on for needed in _ADD_ONS.values() for add_on in needed), *EXPERIMENTAL])
)
# Without one of these, ZAP is DEGRADED.
ESSENTIAL = frozenset({Name.TRADITIONAL_SPIDER, Name.PASSIVE_SCAN, Name.ACTIVE_SCAN})


@dataclass(frozen=True, slots=True)
class Capability:
    name: Name
    missing_add_ons: list[str]

    @property
    def available(self) -> bool:
        return not self.missing_add_ons


def detect(installed: Iterable[str]) -> list[Capability]:
    present = set(installed)
    return [
        Capability(name, [add_on for add_on in needed if add_on not in present])
        for name, needed in _ADD_ONS.items()
    ]


def users_of(add_on: str) -> list[Name]:
    return [name for name, needed in _ADD_ONS.items() if add_on in needed]


def missing_essentials(installed: Iterable[str]) -> list[str]:
    return [
        add_on
        for capability in detect(installed)
        if capability.name in ESSENTIAL
        for add_on in capability.missing_add_ons
    ]
