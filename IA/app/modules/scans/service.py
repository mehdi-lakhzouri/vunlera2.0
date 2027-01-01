"""Prepares scans, and asks for their execution. Calls nobody: see checks.py."""

import asyncio
from dataclasses import dataclass
from datetime import timedelta
from typing import Any
from uuid import UUID

from sqlalchemy import ColumnElement, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.exceptions import AppError, ErrorCode, conflict, invalid, not_found
from app.integrations.zap.callbacks import ready_service
from app.integrations.zap.enums import ZapCapabilityName
from app.integrations.zap.policies.catalog import EvaluatedPolicy, all_policies, one_policy
from app.integrations.zap.policies.compatibility import configured_rules
from app.integrations.zap.tables import ZapScanPolicy, ZapSettings
from app.modules.auth_profiles.signing import IN_BROWSER
from app.modules.auth_profiles.tables import AuthProfile
from app.modules.scans import api_description, lifecycle
from app.modules.scans.api_description import DescriptionError
from app.modules.scans.availability import blocker_of
from app.modules.scans.checks import (
    IMPORTERS,
    Issues,
    available_engines,
    execution_issues,
    experimental_rules,
    find_issues,
    find_notices,
    frozen_configuration,
    script_in_use,
)
from app.modules.scans.configuration import (
    PRESETS,
    STAGES,
    ApiFileReference,
    ApiImport,
    EffectiveConfiguration,
    PolicyReference,
    ProfileReference,
    ScanScope,
    ScanSettings,
    limits,
    resolve,
)
from app.modules.scans.enums import ApiFormat, ScanPreset, ScanStatus
from app.modules.scans.schemas import (
    MOST_ANALYSED,
    ApiImportChoice,
    ApiOperationOut,
    ApiOperationsOut,
    AutoAnalysis,
    ScanChoices,
    ScanEngineOut,
    ScanIssueOut,
    ScanLimitOut,
    ScanOptionsOut,
    ScanPatch,
    ScanPresetOut,
    ScanPreviewOut,
    ScansQuery,
    ScansSearchIn,
    ScanTypeOut,
    StartIn,
)
from app.modules.scans.tables import ApiDescription, Scan
from app.modules.scans.tuning import effective_rules

_ENGINES = (
    ZapCapabilityName.TRADITIONAL_SPIDER,
    ZapCapabilityName.CLIENT_SPIDER,
    ZapCapabilityName.AJAX_SPIDER,
    ZapCapabilityName.PASSIVE_SCAN,
    ZapCapabilityName.ACTIVE_SCAN,
    *IMPORTERS.values(),
)
# Of a description, in a preview. Its totals always tell everything.
_SHOWN_OPERATIONS = 200


@dataclass(frozen=True, slots=True)
class Place:
    """The target of every call. A scan of another one does not exist."""

    project_id: UUID
    target_id: UUID
    actor_id: UUID | None


async def options(session: AsyncSession, settings: Settings) -> ScanOptionsOut:
    zap = await session.get(ZapSettings, 1)
    available = available_engines(zap)
    policies = await all_policies(session)
    return ScanOptionsOut(
        types=[
            ScanTypeOut(
                type=scan_type,
                passive_scan=stages.passive_scan,
                active_scan=stages.active_scan,
                blocker=blocker_of(scan_type, zap, policies, settings),
            )
            for scan_type, stages in STAGES.items()
        ],
        presets=[ScanPresetOut(preset=name, settings=held) for name, held in PRESETS.items()],
        limits=[
            ScanLimitOut(field=field, minimum=low, maximum=high)
            for field, low, high in [*limits(), ("autoAnalysis.maxFindings", 1, MOST_ANALYSED)]
        ],
        engines=[ScanEngineOut(engine=name, available=name in available) for name in _ENGINES],
    )


# Reading


async def find(
    session: AsyncSession, place: Place, scan_id: UUID, *, to_change: bool = True
) -> Scan:
    """Without the lock, the readers do not make a running scan wait."""
    scans = select(Scan).where(
        Scan.id == scan_id,
        Scan.project_id == place.project_id,
        Scan.target_id == place.target_id,
    )
    scan = await session.scalar(scans.with_for_update() if to_change else scans)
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


async def of_target(
    session: AsyncSession, place: Place, query: ScansQuery
) -> tuple[list[Scan], int]:
    where: list[ColumnElement[bool]] = [
        Scan.project_id == place.project_id,
        Scan.target_id == place.target_id,
    ]
    if query.status is not None:
        where.append(Scan.status == query.status)
    return await _page(session, query, where, Scan.created_at.desc())


async def of_targets(session: AsyncSession, query: ScansSearchIn) -> tuple[list[Scan], int]:
    where: list[ColumnElement[bool]] = [Scan.target_id.in_(query.target_ids)]
    if query.preset is not None:
        where.append(Scan.preset == query.preset)
    if query.statuses:
        where.append(Scan.status.in_(query.statuses))
    column = _SORTED_BY[query.sort_by]
    order = column.asc() if query.sort_order == "asc" else column.desc()
    # Those that never started come last, whatever the order.
    return await _page(session, query, where, order.nulls_last())


_SORTED_BY: dict[str, ColumnElement[Any]] = {
    "createdAt": Scan.created_at.expression,
    "startedAt": Scan.started_at.expression,
    "name": func.lower(Scan.name),
}


async def _page(
    session: AsyncSession,
    query: ScansQuery | ScansSearchIn,
    where: list[ColumnElement[bool]],
    order: ColumnElement[Any],
) -> tuple[list[Scan], int]:
    where.append(Scan.archived_at.is_not(None) if query.archived else Scan.archived_at.is_(None))
    if query.search and (words := query.search.strip()):
        where.append(Scan.name.icontains(words, autoescape=True))
    if query.type is not None:
        where.append(Scan.type == query.type)
    total = await session.scalar(select(func.count()).select_from(Scan).where(*where))
    page = await session.scalars(
        select(Scan)
        .where(*where)
        .order_by(order, Scan.id)
        .offset((query.page - 1) * query.limit)
        .limit(query.limit)
    )
    return list(page), total or 0


# Writing


def choices_of(scan: Scan) -> ScanChoices:
    sent, api, analysis = scan.customization, scan.api_import, scan.auto_analysis
    return ScanChoices(
        type=scan.type,
        preset=scan.preset,
        customization=None if sent is None else ScanSettings.model_validate(sent),
        policy_id=scan.policy_id,
        auth_profile_id=scan.auth_profile_id,
        api_import=None if api is None else ApiImportChoice.model_validate(api),
        auto_analysis=None if analysis is None else AutoAnalysis.model_validate(analysis),
    )


async def write(session: AsyncSession, place: Place, scan: Scan, choices: ScanChoices) -> None:
    """Refuses what no validation could ever accept. The rest is told by `preview`."""
    resolve(choices.type, choices.preset, choices.customization)
    _check_analysis(choices)
    await _policy(session, choices)
    await _profile(session, place, choices)
    await _description(session, place, choices.api_import)
    scan.type, scan.preset = choices.type, choices.preset
    # Only what was sent: the rest is read again from BALANCED.
    scan.customization = choices.customization and choices.customization.model_dump(
        mode="json", by_alias=True, exclude_unset=True
    )
    scan.policy_id, scan.auth_profile_id = choices.policy_id, choices.auth_profile_id
    scan.api_import = choices.api_import and choices.api_import.model_dump(
        mode="json", by_alias=True
    )
    scan.auto_analysis = choices.auto_analysis and choices.auto_analysis.model_dump(mode="json")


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
    scan.updated_at = lifecycle.utc_now()


def _check_analysis(choices: ScanChoices) -> None:
    stages = STAGES[choices.type]
    if choices.auto_analysis and not (stages.passive_scan or stages.active_scan):
        raise invalid("autoAnalysis", f"is not for a scan of type {choices.type}: no alert")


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


async def _description(
    session: AsyncSession, place: Place, choice: ApiImportChoice | None
) -> ApiDescription | None:
    if choice is None or choice.description_id is None:
        return None
    row = await session.scalar(
        select(ApiDescription).where(
            ApiDescription.id == choice.description_id,
            ApiDescription.project_id == place.project_id,
            ApiDescription.target_id == place.target_id,
        )
    )
    if row is None or row.format is not choice.format:
        raise invalid("apiImport.descriptionId", f"is not an {choice.format} file of this target")
    return row


# Checking


async def _operations(
    row: ApiDescription, scope: ScanScope, *, allow_writes: bool
) -> ApiOperationsOut:
    """What a scan would call, with the same code as the scan."""

    def read() -> ApiOperationsOut:
        found = api_description.select(row.format, row.content, scope, allow_writes=allow_writes)
        # Those kept first. Otherwise in the order of the file.
        shown = sorted(found.operations, key=lambda operation: operation.left_out is not None)
        return ApiOperationsOut(
            title=api_description.title_of(row.format, row.content),
            kept=found.kept,
            total=len(found.operations),
            operations=[
                ApiOperationOut(method=o.method, name=o.name[:300], left_out=o.left_out)
                for o in shown[:_SHOWN_OPERATIONS]
            ],
        )

    try:
        return await asyncio.to_thread(read)
    except DescriptionError as error:
        raise invalid("apiImport.descriptionId", str(error)) from None


async def preview(
    session: AsyncSession,
    place: Place,
    choices: ScanChoices,
    scope: ScanScope,
    settings: Settings,
) -> ScanPreviewOut:
    chosen = resolve(choices.type, choices.preset, choices.customization)
    _check_analysis(choices)
    policy = await _policy(session, choices)
    profile = await _profile(session, place, choices)
    api = choices.api_import
    file = await _description(session, place, api)
    zap = await session.get(ZapSettings, 1)
    stages = STAGES[choices.type]
    attack = chosen.active_scan if stages.active_scan else None
    client, ajax = chosen.client_spider, chosen.ajax_spider
    if profile and profile.method not in IN_BROWSER:
        # ZAP would let its browsers explore as anybody, without a word.
        client = client.model_copy(update={"enabled": False})
        ajax = ajax.model_copy(update={"enabled": False})
    rules = configured_rules(policy.row) if policy else []
    experimental = await experimental_rules(session) if attack else set[int]()

    configuration = EffectiveConfiguration(
        type=choices.type,
        preset=choices.preset,
        scope=scope,
        traditional_spider=chosen.traditional_spider,
        client_spider=client,
        ajax_spider=ajax,
        api_import=api
        and ApiImport(
            format=api.format,
            address=api.address,
            file=file
            and ApiFileReference(id=file.id, name=file.file_name, content_hash=file.content_hash),
            allow_writes=api.allow_writes,
        ),
        passive_scan=chosen.passive_scan if stages.passive_scan else None,
        active_policy=policy
        and PolicyReference(
            id=policy.row.id,
            name=policy.row.name,
            configuration_hash=policy.row.configuration_hash,
        ),
        active_scan=attack,
        active_rules=effective_rules(rules, attack, experimental) if attack else [],
        authentication=profile
        and ProfileReference(
            id=profile.id,
            name=profile.name,
            method=profile.method,
            revision=profile.revision,
            script_hash=script_in_use(profile),
        ),
        zap_version=zap and zap.version,
    )
    issues = await find_issues(session, configuration, (policy, profile), settings)
    notices = find_notices(chosen, configuration, rules, profile, experimental, ready_service(zap))
    operations = None
    if api and file:
        operations = await _operations(file, scope, allow_writes=api.allow_writes)
        if not operations.kept and (api.allow_writes or api.format is ApiFormat.OPENAPI):
            issues.append(("apiImport", "The scan may call no operation of this file."))
    return ScanPreviewOut(
        configuration=configuration,
        api=operations,
        issues=_told(issues),
        notices=_told(notices),
    )


def _told(found: Issues) -> list[ScanIssueOut]:
    return [ScanIssueOut(field=field, message=message) for field, message in found]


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
    scan.validated_at, scan.validated_by = lifecycle.utc_now(), place.actor_id
    touch(scan, place)


# Executing

# No scan lasts longer, whatever the engagement allows.
_LONGEST = timedelta(hours=5)


async def start(
    session: AsyncSession, place: Place, scan: Scan, body: StartIn, settings: Settings
) -> None:
    """Refuses, with an explanation, what the worker would refuse."""
    if scan.archived_at:
        raise conflict("The scan is archived.")
    if scan.status is not ScanStatus.READY:
        raise conflict("Only a validated scan can start, and only once.")
    configuration = frozen_configuration(scan)
    if configuration is None:
        raise conflict("The configuration of the scan was altered. Create another scan.")
    if configuration.scope != body.scope:
        raise conflict("The scope changed since the validation. Create another scan.")
    if issues := await execution_issues(session, configuration, settings):
        raise conflict(" ".join(message for _, message in issues))
    now = lifecycle.utc_now()
    if body.authorized_until <= now:
        raise conflict("The engagement is over.")
    if await lifecycle.zap_is_taken(session):
        raise conflict(_TAKEN)
    try:
        await lifecycle.move(
            session,
            ScanStatus.QUEUED,
            Scan.id == scan.id,
            queued_at=now,
            started_by=place.actor_id,
            authorized_until=min(body.authorized_until, now + _LONGEST),
        )
    except IntegrityError:
        # Two of them started together: the index decides.
        raise conflict(_TAKEN) from None


_TAKEN = "ZAP already runs a scan. Wait for its end."


async def cancel(session: AsyncSession, scan: Scan) -> None:
    """Asking twice changes nothing."""
    if scan.status in {ScanStatus.CANCEL_REQUESTED, ScanStatus.CANCELLED}:
        return
    if scan.status not in lifecycle.ACTIVE:
        raise conflict("The scan is not running.")
    await lifecycle.cancel(session, Scan.id == scan.id)
    await session.refresh(scan)
