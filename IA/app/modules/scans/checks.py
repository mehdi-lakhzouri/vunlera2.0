"""What prevents a scan from being validated, and a validated one from running.

Calls nobody: what ZAP has comes from the stored catalogs.
"""

import hashlib
import json

from pydantic import ValidationError
from sqlalchemy import and_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.integrations.zap.callbacks import CALLBACKS_ONLY, PUBLIC_ONLY
from app.integrations.zap.capabilities import EXPERIMENTAL_MATURITIES, detect
from app.integrations.zap.client import PolicyRule
from app.integrations.zap.enums import (
    ZapAttackStrength,
    ZapCallbackService,
    ZapCapabilityName,
    ZapPolicyStatus,
    ZapRuleType,
)
from app.integrations.zap.policies.catalog import EvaluatedPolicy, one_policy
from app.integrations.zap.policies.compatibility import configured_rules
from app.integrations.zap.tables import ZapRule, ZapSettings
from app.modules.auth_profiles.enums import AuthMethod, AuthProfileStatus
from app.modules.auth_profiles.readiness import capabilities
from app.modules.auth_profiles.schemas import Verification, addresses, configuration_adapter
from app.modules.auth_profiles.status import status_of
from app.modules.auth_profiles.tables import AuthProfile
from app.modules.scans.configuration import (
    STAGES,
    ApiImport,
    EffectiveConfiguration,
    PassiveScan,
    ScanSettings,
)
from app.modules.scans.enums import ApiFormat
from app.modules.scans.perimeter import Perimeter
from app.modules.scans.tables import ApiDescription, Scan
from app.modules.scans.tuning import hidden_defaults, left_out

# Field and message.
type Issues = list[tuple[str, str]]

IMPORTERS = {
    ApiFormat.OPENAPI: ZapCapabilityName.OPENAPI_IMPORT,
    ApiFormat.GRAPHQL: ZapCapabilityName.GRAPHQL_IMPORT,
    ApiFormat.SOAP: ZapCapabilityName.SOAP_IMPORT,
}


def installed_add_ons(zap: ZapSettings | None) -> list[str]:
    return [add_on["id"] for add_on in (zap and zap.add_ons) or []]


def available_engines(zap: ZapSettings | None) -> set[ZapCapabilityName]:
    """What the add-ons of ZAP allow, says its last check."""
    return {found.name for found in detect(installed_add_ons(zap)) if found.available}


def engine_issues(
    configuration: EffectiveConfiguration, zap: ZapSettings | None, settings: Settings
) -> Issues:
    if capabilities(settings, zap).blockers:
        return [("zap", "ZAP is not connected.")]
    client, ajax = configuration.client_spider, configuration.ajax_spider
    used = {
        ZapCapabilityName.TRADITIONAL_SPIDER: configuration.traditional_spider.enabled,
        ZapCapabilityName.CLIENT_SPIDER: client is not None and client.enabled,
        ZapCapabilityName.AJAX_SPIDER: ajax is not None and ajax.enabled,
        ZapCapabilityName.PASSIVE_SCAN: configuration.passive_scan is not None,
        ZapCapabilityName.ACTIVE_SCAN: STAGES[configuration.type].active_scan,
    }
    if (api := configuration.api_import) is not None:
        used[IMPORTERS[api.format]] = True
    available = available_engines(zap)
    issues = [
        ("zap", f"ZAP lacks an add-on for {name}.")
        for name, needed in used.items()
        if needed and name not in available
    ]
    if not configuration.explores:
        issues.append(("traditionalSpider", "Nothing would explore the application: turn it on."))
    active = configuration.active_scan
    if active and active.requests_per_second and "network" not in installed_add_ons(zap):
        issues.append(
            ("customization.activeScan.requestsPerSecond", "ZAP lacks its add-on `network`.")
        )
    return issues


async def rule_issues(session: AsyncSession, passive: PassiveScan | None) -> Issues:
    wanted = {rule.plugin_id for rule in passive.rules} if passive else set[int]()
    if not wanted:
        return []
    known = await session.scalars(
        select(ZapRule.plugin_id).where(
            and_(
                ZapRule.plugin_id.in_(wanted),
                ZapRule.rule_type == ZapRuleType.PASSIVE,
                ZapRule.unavailable_at.is_(None),
            )
        )
    )
    return [
        ("customization.passiveScan.rules", f"{plugin_id} is not a passive rule of ZAP.")
        for plugin_id in sorted(wanted - set(known))
    ]


async def experimental_rules(session: AsyncSession) -> set[int]:
    """The Beta and Alpha active rules, says the catalog."""
    return set(
        await session.scalars(
            select(ZapRule.plugin_id).where(
                ZapRule.rule_type == ZapRuleType.ACTIVE,
                ZapRule.maturity.in_(EXPERIMENTAL_MATURITIES),
            )
        )
    )


_POLICY_ISSUES = {
    ZapPolicyStatus.UNAVAILABLE: "ZAP no longer has this policy.",
    ZapPolicyStatus.STALE: "ZAP changed since the policies were read: synchronize them.",
    ZapPolicyStatus.INCOMPATIBLE: "This policy enables rules that ZAP cannot run.",
}


def policy_issues(configuration: EffectiveConfiguration, policy: EvaluatedPolicy | None) -> Issues:
    settings = configuration.active_scan
    if settings is None:
        return []
    if policy is None:
        return [("policyId", "An active scan needs a policy.")]
    if message := _POLICY_ISSUES.get(policy.compatibility.status):
        return [("policyId", message)]

    known = {rule.plugin_id: rule for rule in configured_rules(policy.row)}
    missing = {rule.plugin_id for rule in policy.compatibility.missing}
    runs = {rule.plugin_id: rule for rule in configuration.active_rules}
    issues: Issues = []
    for rule in settings.rules:
        found = known.get(rule.plugin_id)
        if found is None or rule.plugin_id in missing:
            issues.append((_ACTIVE_RULES, f"{rule.plugin_id} is not an active rule of ZAP."))
        elif rule.plugin_id in runs and not found.dependencies_available:
            issues.append((_ACTIVE_RULES, f"{rule.plugin_id} needs a rule that ZAP does not have."))
    if settings.changes_rules:
        issues += [
            (_ACTIVE_RULES, f"{plugin_id} needs the rule {needed}, which is off.")
            for plugin_id in runs
            for needed in known[plugin_id].dependencies
            if needed in known and needed not in runs
        ]
    if not runs:
        issues.append(("policyId", "No rule of this policy would run."))
    if any(rule.attack_strength is ZapAttackStrength.INSANE for rule in runs.values()):
        issues.append(("policyId", "The attack strength INSANE is not allowed."))
    return issues


_ACTIVE_RULES = "customization.activeScan.rules"

_PROFILE_ISSUES = {
    AuthProfileStatus.DISABLED: "This profile is disabled, archived or deleted.",
    AuthProfileStatus.NOT_TESTED: "Test this profile first: a scan needs one that signs in.",
    AuthProfileStatus.TESTING: "A test of this profile is running. Wait for its end.",
    AuthProfileStatus.FAILED: "The last test of this profile failed.",
    AuthProfileStatus.INCONCLUSIVE: "The last test of this profile did not prove the sign-in.",
    AuthProfileStatus.STALE: "Test this profile again: it, the scope or ZAP changed, or its last"
    " test is too old.",
}


async def profile_issues(
    session: AsyncSession, configuration: EffectiveConfiguration, profile: AuthProfile | None
) -> Issues:
    """The tests of the profile already checked its credentials, and what ZAP has."""
    if configuration.authentication is None:
        return []
    if profile is None:
        return [("authProfileId", "This profile no longer exists.")]
    status = await status_of(session, profile, configuration.scope.revision)
    if message := _PROFILE_ISSUES.get(status):
        return [("authProfileId", message)]
    issues: Issues = []
    if profile.method is AuthMethod.AI_ASSISTED and profile.script_approved_at is None:
        issues.append(("authProfileId", "Approve the script of this profile first."))
    perimeter = Perimeter(configuration.scope)
    used = addresses(
        configuration_adapter.validate_python(profile.configuration),
        Verification.model_validate(profile.verification),
    )
    # A scope often excludes the logout address, which is only used once the scan is over.
    if any(not perimeter.holds(url) for name, url in used if not name.endswith("logoutUrl")):
        issues.append(
            ("authProfileId", "The login or proof page of this profile is out of the scope.")
        )
    return issues


def api_issues(configuration: EffectiveConfiguration) -> Issues:
    """What a file holds is checked by the preview, which shows it."""
    api = configuration.api_import
    issues: Issues = []
    if api is None:
        return issues
    if api.address and not Perimeter(configuration.scope).holds(api.address):
        issues.append(("apiImport.address", "This address is out of the scope."))
    if api.format is not ApiFormat.OPENAPI and not api.allow_writes:
        text = f"{api.format} does not tell a read from a write: allow the calls that change data."
        issues.append(("apiImport.allowWrites", text))
    return issues


async def stored_description(session: AsyncSession, api: ApiImport) -> ApiDescription | None:
    """None when it is no longer the one that was validated."""
    row = api.file and await session.get(ApiDescription, api.file.id)
    if not api.file or not row:
        return None
    digest = hashlib.sha256(row.content.encode()).hexdigest()
    return row if digest == api.file.content_hash else None


async def find_issues(
    session: AsyncSession,
    configuration: EffectiveConfiguration,
    chosen: tuple[EvaluatedPolicy | None, AuthProfile | None],
    settings: Settings,
) -> Issues:
    zap = await session.get(ZapSettings, 1)
    policy, profile = chosen
    return [
        *engine_issues(configuration, zap, settings),
        *await rule_issues(session, configuration.passive_scan),
        *policy_issues(configuration, policy),
        *await profile_issues(session, configuration, profile),
        *api_issues(configuration),
    ]


def find_notices(
    chosen: ScanSettings,
    configuration: EffectiveConfiguration,
    policy: list[PolicyRule],
    profile: AuthProfile | None,
    experimental: set[int],
    callbacks: ZapCallbackService | None,
) -> Issues:
    """What the user did not ask for, and should know. It prevents nothing."""
    notices: Issues = []
    active = configuration.active_scan
    for field, asked, used in (
        ("clientSpider", chosen.client_spider, configuration.client_spider),
        ("ajaxSpider", chosen.ajax_spider, configuration.ajax_spider),
    ):
        if used and asked.enabled and not used.enabled:
            notices.append((field, "It is off: ZAP cannot sign in its browsers with this profile."))
    if profile and not profile.verification.get("logoutUrl"):
        notices.append(
            ("authProfileId", "This profile has no logout address: its session outlives the scan.")
        )
    if (api := configuration.api_import) is not None:
        notices += _api_notices(api, signed_in=profile is not None)
    if active and (unknown := hidden_defaults(policy, active, experimental)):
        text = f"{unknown} rules follow the default of the policy, which ZAP does not tell."
        notices.append(("activeRules", f"{text} They get MEDIUM."))
    if active and (count := left_out(policy, active, experimental)):
        text = f"{count} Beta or Alpha rules of the policy are left out."
        notices.append(("activeRules", f"{text} Choose them one by one to run them."))
    if active:
        runs = {rule.plugin_id for rule in configuration.active_rules}
        notices += [("activeRules", text) for text in _callback_notices(runs, callbacks)]
    return notices


def _api_notices(api: ApiImport, *, signed_in: bool) -> Issues:
    notices: Issues = []
    if api.allow_writes:
        text = "ZAP will call operations that may create, change or delete data."
        notices.append(("apiImport.allowWrites", text))
    if signed_in and api.format is not ApiFormat.OPENAPI:
        text = f"ZAP calls the operations of {api.format} as anybody, not with this profile."
        notices.append(("apiImport.format", text))
    if api.address and api.format is not ApiFormat.GRAPHQL:
        text = "ZAP reads this address during the scan: only then is it known what it calls."
        notices.append(("apiImport.address", text))
    return notices


def _callback_notices(runs: set[int], service: ZapCallbackService | None) -> list[str]:
    """What becomes of the rules that ask the application to call a server."""
    if service is ZapCallbackService.PUBLIC:
        return ["Some rules make the application call a public server, which sees these calls."]
    notices: list[str] = []
    if names := [name for rule, name in PUBLIC_ONLY.items() if rule in runs]:
        notices.append(
            f"{_listed(names)} cannot run: ZAP needs a public callback service for that."
        )
    if service is None and (names := [n for rule, n in CALLBACKS_ONLY.items() if rule in runs]):
        notices.append(f"{_listed(names)} may find nothing: no callback service is ready.")
    return notices


def _listed(names: list[str]) -> str:
    return " and ".join(names)


# Before an execution


def frozen_configuration(scan: Scan) -> EffectiveConfiguration | None:
    """None when it is no longer the one that was validated."""
    stored = scan.effective_configuration
    content = json.dumps(stored, sort_keys=True)
    if hashlib.sha256(content.encode()).hexdigest() != scan.configuration_hash:
        return None
    try:
        return EffectiveConfiguration.model_validate(stored)
    except ValidationError:
        return None


async def execution_issues(
    session: AsyncSession, configuration: EffectiveConfiguration, settings: Settings
) -> Issues:
    """ZAP, the policy, the profile and this server may have changed since the validation."""
    policy, profile = None, None
    changed: Issues = []
    if (reference := configuration.active_policy) is not None:
        policy = await one_policy(session, reference.id)
        if policy.row.configuration_hash != reference.configuration_hash:
            changed.append(("policyId", "The policy changed since the validation."))
    if (used := configuration.authentication) is not None:
        profile = await session.get(AuthProfile, used.id)
        if profile and (profile.revision, script_in_use(profile)) != (
            used.revision,
            used.script_hash,
        ):
            changed.append(("authProfileId", "The profile changed since the validation."))
    api = configuration.api_import
    if api and api.file and await stored_description(session, api) is None:
        changed.append(("apiImport", "The description of the API changed since the validation."))
    return changed or await find_issues(session, configuration, (policy, profile), settings)


def script_in_use(profile: AuthProfile) -> str | None:
    return profile.script_hash if profile.script_approved_at else None
