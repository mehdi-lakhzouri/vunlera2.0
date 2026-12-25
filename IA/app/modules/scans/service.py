"""Prepares and checks scans. Calls nobody: what ZAP has comes from the stored catalogs."""

from dataclasses import dataclass
from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy import ColumnElement, and_, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.exceptions import AppError, ErrorCode, conflict, invalid, not_found
from app.integrations.zap.capabilities import detect
from app.integrations.zap.enums import (
    ZapAttackStrength,
    ZapCapabilityName,
    ZapPolicyStatus,
    ZapRuleType,
)
from app.integrations.zap.policies.catalog import EvaluatedPolicy, one_policy
from app.integrations.zap.policies.compatibility import configured_rules
from app.integrations.zap.tables import ZapRule, ZapScanPolicy, ZapSettings
from app.modules.auth_profiles.readiness import capabilities
from app.modules.auth_profiles.tables import AuthProfile
from app.modules.scans.configuration import (
    PRESETS,
    STAGES,
    EffectiveConfiguration,
    PassiveScan,
    PolicyReference,
    ProfileReference,
    ScanScope,
    ScanSettings,
    limits,
    resolve,
)
from app.modules.scans.enums import ScanPreset, ScanStatus, ScanType
from app.modules.scans.schemas import (
    ScanChoices,
    ScanEngineOut,
    ScanIssueOut,
    ScanLimitOut,
    ScanOptionsOut,
    ScanPatch,
    ScanPresetOut,
    ScanPreviewOut,
    ScansQuery,
    ScanTypeOut,
)
from app.modules.scans.tables import Scan

_ENGINES = (
    ZapCapabilityName.TRADITIONAL_SPIDER,
    ZapCapabilityName.CLIENT_SPIDER,
    ZapCapabilityName.AJAX_SPIDER,
    ZapCapabilityName.PASSIVE_SCAN,
    ZapCapabilityName.ACTIVE_SCAN,
)


@dataclass(frozen=True, slots=True)
class Place:
    """The target of every call. A scan of another one does not exist."""

    project_id: UUID
    target_id: UUID
    actor_id: UUID | None


def utc_now() -> datetime:
    return datetime.now(UTC)


async def options(session: AsyncSession) -> ScanOptionsOut:
    available = _available(await session.get(ZapSettings, 1))
    return ScanOptionsOut(
        types=[
            ScanTypeOut(
                type=scan_type,
                browser_spiders=stages.browser_spiders,
                passive_scan=stages.passive_scan,
                active_scan=stages.active_scan,
                can_be_validated=not stages.active_scan,
            )
            for scan_type, stages in STAGES.items()
        ],
        presets=[ScanPresetOut(preset=name, settings=held) for name, held in PRESETS.items()],
        limits=[ScanLimitOut(field=f, minimum=low, maximum=high) for f, low, high in limits()],
        engines=[ScanEngineOut(engine=name, available=name in available) for name in _ENGINES],
    )


def _available(zap: ZapSettings | None) -> set[ZapCapabilityName]:
    installed = [add_on["id"] for add_on in (zap and zap.add_ons) or []]
    return {capability.name for capability in detect(installed) if capability.available}


# Reading


async def find(session: AsyncSession, place: Place, scan_id: UUID) -> Scan:
    scan = await session.scalar(
        select(Scan)
        .where(
            Scan.id == scan_id,
            Scan.project_id == place.project_id,
            Scan.target_id == place.target_id,
        )
        .with_for_update()
    )
    if scan is None:
        raise not_found("Scan")
    return scan


async def find_draft(session: AsyncSession, place: Place, scan_id: UUID) -> Scan:
    scan = await find(session, place, scan_id)
    if scan.archived_at:
        raise conflict("The scan is archived.")
    if scan.status is not ScanStatus.DRAFT:
        raise conflict("The scan is validated: it can no longer change. Create another one.")
    return scan


async def search(session: AsyncSession, place: Place, query: ScansQuery) -> tuple[list[Scan], int]:
    where: list[ColumnElement[bool]] = [
        Scan.project_id == place.project_id,
        Scan.target_id == place.target_id,
        Scan.archived_at.is_not(None) if query.archived else Scan.archived_at.is_(None),
    ]
    if query.search and (words := query.search.strip()):
        where.append(Scan.name.icontains(words, autoescape=True))
    if query.type is not None:
        where.append(Scan.type == query.type)
    if query.status is not None:
        where.append(Scan.status == query.status)
    total = await session.scalar(select(func.count()).select_from(Scan).where(*where))
    page = await session.scalars(
        select(Scan)
        .where(*where)
        .order_by(Scan.created_at.desc(), Scan.id)
        .offset((query.page - 1) * query.limit)
        .limit(query.limit)
    )
    return list(page), total or 0


# Writing


def choices_of(scan: Scan) -> ScanChoices:
    sent = scan.customization
    return ScanChoices(
        type=scan.type,
        preset=scan.preset,
        customization=None if sent is None else ScanSettings.model_validate(sent),
        policy_id=scan.policy_id,
        auth_profile_id=scan.auth_profile_id,
    )


async def write(session: AsyncSession, place: Place, scan: Scan, choices: ScanChoices) -> None:
    """Refuses what no validation could ever accept. The rest is told by `preview`."""
    resolve(choices.type, choices.preset, choices.customization)
    await _policy(session, choices)
    await _profile(session, place, choices)
    scan.type, scan.preset = choices.type, choices.preset
    # Only what was sent: the rest is read again from BALANCED.
    scan.customization = choices.customization and choices.customization.model_dump(
        mode="json", by_alias=True, exclude_unset=True
    )
    scan.policy_id, scan.auth_profile_id = choices.policy_id, choices.auth_profile_id


async def update(session: AsyncSession, place: Place, scan: Scan, body: ScanPatch) -> None:
    changes = {name: getattr(body, name) for name in body.model_fields_set - {"name"}}
    if changes.get("preset", ScanPreset.CUSTOM) is not ScanPreset.CUSTOM:
        changes.setdefault("customization", None)
    await write(session, place, scan, choices_of(scan).model_copy(update=changes))
    if body.name is not None:
        scan.name = body.name
    touch(scan, place)


def touch(scan: Scan, place: Place) -> None:
    scan.updated_by = place.actor_id
    scan.updated_at = utc_now()


async def _policy(session: AsyncSession, choices: ScanChoices) -> EvaluatedPolicy | None:
    if choices.policy_id is None:
        return None
    if not STAGES[choices.type].active_scan:
        raise invalid("policyId", f"is not for a scan of type {choices.type}")
    if await session.get(ZapScanPolicy, choices.policy_id) is None:
        raise invalid("policyId", "is not in the catalog of policies")
    return await one_policy(session, choices.policy_id)


async def _profile(session: AsyncSession, place: Place, choices: ScanChoices) -> AuthProfile | None:
    if choices.auth_profile_id is None:
        return None
    profile = await session.scalar(
        select(AuthProfile).where(
            AuthProfile.id == choices.auth_profile_id,
            AuthProfile.project_id == place.project_id,
            AuthProfile.target_id == place.target_id,
        )
    )
    if profile is None:
        raise invalid("authProfileId", "is not a profile of this target")
    return profile


# Checking


async def preview(
    session: AsyncSession,
    place: Place,
    choices: ScanChoices,
    scope: ScanScope,
    settings: Settings,
) -> ScanPreviewOut:
    chosen = resolve(choices.type, choices.preset, choices.customization)
    policy = await _policy(session, choices)
    profile = await _profile(session, place, choices)
    zap = await session.get(ZapSettings, 1)
    stages = STAGES[choices.type]
    configuration = EffectiveConfiguration(
        type=choices.type,
        preset=choices.preset,
        scope=scope,
        traditional_spider=chosen.traditional_spider,
        client_spider=chosen.client_spider if stages.browser_spiders else None,
        ajax_spider=chosen.ajax_spider if stages.browser_spiders else None,
        passive_scan=chosen.passive_scan if stages.passive_scan else None,
        active_policy=policy
        and PolicyReference(
            id=policy.row.id,
            name=policy.row.name,
            configuration_hash=policy.row.configuration_hash,
        ),
        authentication=profile
        and ProfileReference(
            id=profile.id, name=profile.name, method=profile.method, revision=profile.revision
        ),
        zap_version=zap and zap.version,
    )
    found = [
        *_engine_issues(configuration, zap, settings),
        *await _rule_issues(session, configuration.passive_scan),
        *_policy_issues(choices.type, policy),
        *_profile_issues(profile, zap, settings),
    ]
    issues = [ScanIssueOut(field=field, message=message) for field, message in found]
    return ScanPreviewOut(configuration=configuration, issues=issues)


type _Issues = list[tuple[str, str]]


def _engine_issues(
    configuration: EffectiveConfiguration, zap: ZapSettings | None, settings: Settings
) -> _Issues:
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
    available = _available(zap)
    return [
        ("zap", f"ZAP lacks an add-on for {name}.")
        for name, needed in used.items()
        if needed and name not in available
    ]


async def _rule_issues(session: AsyncSession, passive: PassiveScan | None) -> _Issues:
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


_POLICY_ISSUES = {
    ZapPolicyStatus.UNAVAILABLE: "ZAP no longer has this policy.",
    ZapPolicyStatus.STALE: "ZAP changed since the policies were read: synchronize them.",
    ZapPolicyStatus.INCOMPATIBLE: "This policy enables rules that ZAP cannot run.",
}


def _policy_issues(scan_type: ScanType, policy: EvaluatedPolicy | None) -> _Issues:
    if not STAGES[scan_type].active_scan:
        return []
    issues = [("type", "Active scans cannot be validated yet: their safeguards do not exist.")]
    if policy is None:
        return [*issues, ("policyId", "An active scan needs a policy.")]
    if message := _POLICY_ISSUES.get(policy.compatibility.status):
        issues.append(("policyId", message))
    if any(
        rule.enabled and rule.attack_strength is ZapAttackStrength.INSANE
        for rule in configured_rules(policy.row)
    ):
        issues.append(("policyId", "The attack strength INSANE is not allowed."))
    return issues


def _profile_issues(
    profile: AuthProfile | None, zap: ZapSettings | None, settings: Settings
) -> _Issues:
    if profile is None:
        return []
    if not profile.enabled or profile.archived_at or profile.deleted_at:
        return [("authProfileId", "This profile is disabled, archived or deleted.")]
    if profile.credential_ciphertext is None:
        return [("authProfileId", "This profile has no credentials.")]
    methods = capabilities(settings, zap).methods
    if any(method.missing_add_ons for method in methods if method.method is profile.method):
        return [("authProfileId", "ZAP lacks an add-on for the method of this profile.")]
    return []


async def validate(
    session: AsyncSession, place: Place, scan: Scan, scope: ScanScope, settings: Settings
) -> None:
    """Freezes the configuration, when nothing is wrong with it."""
    result = await preview(session, place, choices_of(scan), scope, settings)
    if result.issues:
        raise AppError(
            ErrorCode.VALIDATION_ERROR,
            "The scan cannot be validated.",
            details=[
                {"field": issue.field, "messages": [issue.message]} for issue in result.issues
            ],
        )
    scan.status = ScanStatus.READY
    scan.effective_configuration = result.configuration.model_dump(mode="json", by_alias=True)
    scan.configuration_hash = result.configuration.digest()
    scan.validated_at, scan.validated_by = utc_now(), place.actor_id
    touch(scan, place)
