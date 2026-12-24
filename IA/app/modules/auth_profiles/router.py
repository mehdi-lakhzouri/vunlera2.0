"""Authentication profiles of a target.

backend-next checks the user, the project, the scope and the engagement before it calls.
"""

import asyncio
from http import HTTPStatus
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from sqlalchemy import delete, func, select

from app.core.credentials import CipherDep
from app.core.database import SessionDep, save
from app.core.exceptions import AppError, ErrorCode, conflict, invalid, not_found
from app.core.logging import get_logger
from app.core.resources import ResourcesDep
from app.core.responses import ApiResponse, success
from app.core.security import CallerDep
from app.integrations.zap.tables import ZapSettings
from app.modules.auth_profiles import service
from app.modules.auth_profiles.enums import AuthTestReason, AuthTestStatus
from app.modules.auth_profiles.readiness import capabilities, check_transfer
from app.modules.auth_profiles.schemas import (
    ApproveScriptIn,
    AuthCapabilitiesOut,
    AuthProfileIn,
    AuthProfileOut,
    AuthProfilePageOut,
    AuthProfilePatch,
    AuthScriptOut,
    AuthTestOut,
    AuthTestPageOut,
    CountOut,
    CredentialsIn,
    DuplicateIn,
    ProfilesQuery,
    StartTestIn,
    TestsQuery,
)
from app.modules.auth_profiles.service import Place
from app.modules.auth_profiles.tables import AuthProfile, AuthProfileTest

logger = get_logger(__name__)

router = APIRouter(prefix="/auth-profiles", tags=["Authentication profiles"])

_DUPLICATE = "Another profile of this target already has this name."


def _project(caller: CallerDep) -> UUID:
    if caller.project_id is None:
        raise invalid("projectId", "is missing from the service token")
    return caller.project_id


ProjectDep = Annotated[UUID, Depends(_project)]


def _place(
    project_id: ProjectDep,
    caller: CallerDep,
    target_id: Annotated[UUID, Query(alias="targetId")],
    scope_revision: Annotated[int, Query(alias="scopeRevision", ge=0)],
) -> Place:
    return Place(project_id, target_id, scope_revision, caller.actor_id)


PlaceDep = Annotated[Place, Depends(_place)]


async def _describe(
    session: SessionDep, place: Place, profile: AuthProfile
) -> ApiResponse[AuthProfileOut]:
    return success((await service.describe(session, place, [profile]))[0])


# The whole project or target


@router.get("/capabilities", summary="Which methods can be tested, and what is missing.")
async def get_capabilities(
    session: SessionDep, resources: ResourcesDep, cipher: CipherDep
) -> ApiResponse[AuthCapabilitiesOut]:
    zap = await session.get(ZapSettings, 1)
    found = capabilities(resources.settings, zap)
    methods = [
        await check_transfer(method, zap, cipher, resources.settings) for method in found.methods
    ]
    return success(AuthCapabilitiesOut(blockers=found.blockers, methods=methods))


TargetFilter = Annotated[UUID | None, Query(alias="targetId", description="Null: all of them.")]


@router.post("/cancel-tests", summary="The scope or the lifecycle of the target changed.")
async def cancel_all_tests(
    session: SessionDep, project_id: ProjectDep, target_id: TargetFilter = None
) -> ApiResponse[CountOut]:
    which = AuthProfile.project_id == project_id
    if target_id is not None:
        which &= AuthProfile.target_id == target_id
    return success(CountOut(count=await service.cancel_tests(session, which)))


@router.delete("", summary="Erase the profiles and their tests, before a permanent deletion.")
async def purge(
    session: SessionDep, project_id: ProjectDep, target_id: TargetFilter = None
) -> ApiResponse[CountOut]:
    which = AuthProfile.project_id == project_id
    if target_id is not None:
        which &= AuthProfile.target_id == target_id
    erased = await session.scalars(delete(AuthProfile).where(which).returning(AuthProfile.id))
    return success(CountOut(count=len(erased.all())))


# Profiles


@router.get("", summary="Search the profiles of a target.")
async def list_profiles(
    query: Annotated[ProfilesQuery, Query()], session: SessionDep, place: PlaceDep
) -> ApiResponse[AuthProfilePageOut]:
    found = await service.search(session, place, query.search, query.method, query.state)
    # The status is deduced, and a target has a handful of profiles.
    profiles = await service.describe(session, place, found)
    if query.status is not None:
        profiles = [profile for profile in profiles if profile.status is query.status]
    start = (query.page - 1) * query.limit
    return success(
        AuthProfilePageOut(items=profiles[start : start + query.limit], total=len(profiles))
    )


@router.post("", summary="Create a profile.", status_code=HTTPStatus.CREATED)
async def create_profile(
    body: AuthProfileIn, session: SessionDep, place: PlaceDep, cipher: CipherDep
) -> ApiResponse[AuthProfileOut]:
    profile = AuthProfile(
        id=body.id,
        project_id=place.project_id,
        target_id=place.target_id,
        name=body.name,
        role=body.role,
        test_identity=body.test_identity,
        method=body.configuration.method,
        configuration=body.configuration.model_dump(mode="json", by_alias=True),
        verification=body.verification.model_dump(mode="json", by_alias=True),
        revision=1,
        created_by=place.actor_id,
        updated_by=place.actor_id,
    )
    if body.credentials is not None:
        service.set_credentials(profile, body.credentials, cipher)
    session.add(profile)
    await save(session, _DUPLICATE)
    return await _describe(session, place, profile)


@router.get("/{profile_id}", summary="A profile, without its credentials.")
async def get_profile(
    profile_id: UUID, session: SessionDep, place: PlaceDep
) -> ApiResponse[AuthProfileOut]:
    return await _describe(session, place, await service.find(session, place, profile_id))


@router.patch("/{profile_id}", summary="Change a profile. A new configuration needs a new test.")
async def update_profile(
    profile_id: UUID, body: AuthProfilePatch, session: SessionDep, place: PlaceDep
) -> ApiResponse[AuthProfileOut]:
    profile = await service.find_usable(session, place, profile_id)
    service.apply(profile, body)
    service.touch(profile, place)
    await save(session, _DUPLICATE)
    return await _describe(session, place, profile)


@router.put("/{profile_id}/credentials", summary="Replace the credentials.")
async def replace_credentials(
    profile_id: UUID,
    body: CredentialsIn,
    session: SessionDep,
    place: PlaceDep,
    cipher: CipherDep,
) -> ApiResponse[AuthProfileOut]:
    profile = await service.find_usable(session, place, profile_id)
    service.set_credentials(profile, body, cipher)
    profile.revision += 1
    service.touch(profile, place)
    return await _describe(session, place, profile)


@router.post(
    "/{profile_id}/duplicate",
    summary="Copy the settings, without the credentials or the script.",
    status_code=HTTPStatus.CREATED,
)
async def duplicate_profile(
    profile_id: UUID, body: DuplicateIn, session: SessionDep, place: PlaceDep
) -> ApiResponse[AuthProfileOut]:
    source = await service.find(session, place, profile_id)
    names = ("project_id", "target_id", "role", "test_identity", "method", "configuration")
    copy = AuthProfile(
        **{name: getattr(source, name) for name in (*names, "verification")},
        id=body.id,
        name=body.name,
        revision=1,
        created_by=place.actor_id,
        updated_by=place.actor_id,
    )
    session.add(copy)
    await save(session, _DUPLICATE)
    return await _describe(session, place, copy)


# Lifecycle. Whatever stops the use of a profile also stops its test.


async def _stop(session: SessionDep, place: Place, profile: AuthProfile) -> None:
    await service.cancel_tests(session, AuthProfile.id == profile.id)
    service.touch(profile, place)


@router.post("/{profile_id}/enable", summary="Use the profile again.")
async def enable_profile(
    profile_id: UUID, session: SessionDep, place: PlaceDep
) -> ApiResponse[AuthProfileOut]:
    profile = await service.find_usable(session, place, profile_id)
    profile.enabled = True
    service.touch(profile, place)
    return await _describe(session, place, profile)


@router.post("/{profile_id}/disable", summary="Keep the profile, without using it.")
async def disable_profile(
    profile_id: UUID, session: SessionDep, place: PlaceDep
) -> ApiResponse[AuthProfileOut]:
    profile = await service.find_usable(session, place, profile_id)
    profile.enabled = False
    await _stop(session, place, profile)
    return await _describe(session, place, profile)


@router.post("/{profile_id}/archive", summary="Put the profile away. It becomes read-only.")
async def archive_profile(
    profile_id: UUID, session: SessionDep, place: PlaceDep
) -> ApiResponse[AuthProfileOut]:
    profile = await service.find_usable(session, place, profile_id)
    profile.archived_at = service.utc_now()
    await _stop(session, place, profile)
    await session.flush()
    return await _describe(session, place, profile)


@router.post("/{profile_id}/unarchive", summary="Take the profile out of the archive.")
async def unarchive_profile(
    profile_id: UUID, session: SessionDep, place: PlaceDep
) -> ApiResponse[AuthProfileOut]:
    profile = await service.find(session, place, profile_id)
    profile.archived_at = None
    service.touch(profile, place)
    return await _describe(session, place, profile)


@router.delete("/{profile_id}", summary="Delete a profile. It can be restored.")
async def delete_profile(
    profile_id: UUID, session: SessionDep, place: PlaceDep
) -> ApiResponse[AuthProfileOut]:
    profile = await service.find(session, place, profile_id)
    profile.deleted_at = service.utc_now()
    await _stop(session, place, profile)
    await session.flush()
    return await _describe(session, place, profile)


@router.post("/{profile_id}/restore", summary="Bring a deleted profile back.")
async def restore_profile(
    profile_id: UUID, session: SessionDep, place: PlaceDep
) -> ApiResponse[AuthProfileOut]:
    profile = await service.find(session, place, profile_id, deleted=True)
    profile.deleted_at = None
    service.touch(profile, place)
    await save(session, _DUPLICATE)
    return await _describe(session, place, profile)


# The script of the AI


@router.get("/{profile_id}/script", summary="The script written by the AI, to review it.")
async def get_script(
    profile_id: UUID, session: SessionDep, place: PlaceDep
) -> ApiResponse[AuthScriptOut]:
    profile = await service.find(session, place, profile_id)
    summary = service.script_of(profile)
    if summary is None or profile.script_content is None:
        raise not_found("Script")
    return success(AuthScriptOut(**summary.model_dump(), content=profile.script_content))


@router.post("/{profile_id}/script/approve", summary="Replay this script from now on, without AI.")
async def approve_script(
    profile_id: UUID, body: ApproveScriptIn, session: SessionDep, place: PlaceDep
) -> ApiResponse[AuthProfileOut]:
    profile = await service.find_usable(session, place, profile_id)
    if profile.script_hash is None:
        raise not_found("Script")
    if profile.script_hash != body.hash:
        raise conflict("The script changed since you read it. Review it again.")
    profile.script_approved_at = service.utc_now()
    profile.script_approved_by = place.actor_id
    service.touch(profile, place)
    await session.flush()
    return await _describe(session, place, profile)


@router.delete("/{profile_id}/script", summary="Forget the script. The next test asks the AI.")
async def delete_script(
    profile_id: UUID, session: SessionDep, place: PlaceDep
) -> ApiResponse[AuthProfileOut]:
    profile = await service.find_usable(session, place, profile_id)
    profile.forget_script()
    service.touch(profile, place)
    return await _describe(session, place, profile)


# Tests


def _enqueue(test_id: UUID) -> None:
    # Loaded on the first use: it reads the environment of the worker.
    from app.workers.tasks import run_authentication_test  # noqa: PLC0415

    # Nothing keeps the result: the row does.
    run_authentication_test.apply_async(args=(str(test_id),), ignore_result=True, retry=False)


@router.post(
    "/{profile_id}/tests", summary="Queue a sign-in test.", status_code=HTTPStatus.ACCEPTED
)
async def start_test(
    profile_id: UUID,
    body: StartTestIn,
    resources: ResourcesDep,
    place: PlaceDep,
    cipher: CipherDep,
) -> ApiResponse[AuthTestOut]:
    sessions = resources.database.sessions
    # Committed first: the worker may be faster than the end of this request.
    async with sessions.begin() as session:
        profile = await service.find_usable(session, place, profile_id)
        test = await service.create_test(session, place, profile, body, resources.settings, cipher)
    try:
        await asyncio.to_thread(_enqueue, test.id)
    except Exception as error:
        logger.warning(
            "Test not queued", event_type="auth_test.not_queued", error_type=type(error).__name__
        )
        async with sessions.begin() as session:
            lost = await session.get_one(AuthProfileTest, test.id)
            lost.status, lost.reason = AuthTestStatus.FAILED, AuthTestReason.WORKER_LOST
            lost.finished_at = service.utc_now()
        raise AppError(
            ErrorCode.SERVICE_UNAVAILABLE,
            "The test could not be queued.",
            HTTPStatus.SERVICE_UNAVAILABLE,
        ) from None
    return success(AuthTestOut.model_validate(test))


async def _find_test(
    session: SessionDep, place: Place, profile_id: UUID, test_id: UUID
) -> AuthProfileTest:
    await service.find(session, place, profile_id)
    await service.close_lost_tests(session, [profile_id])
    test = await session.scalar(
        select(AuthProfileTest).where(
            AuthProfileTest.id == test_id, AuthProfileTest.profile_id == profile_id
        )
    )
    if test is None:
        raise not_found("Test")
    return test


@router.get("/{profile_id}/tests", summary="History, newest first.")
async def list_tests(
    profile_id: UUID,
    query: Annotated[TestsQuery, Query()],
    session: SessionDep,
    place: PlaceDep,
) -> ApiResponse[AuthTestPageOut]:
    await service.find(session, place, profile_id)
    await service.close_lost_tests(session, [profile_id])
    tests = select(AuthProfileTest).where(AuthProfileTest.profile_id == profile_id)
    total = await session.scalar(select(func.count()).select_from(tests.subquery()))
    page = await session.scalars(
        tests.order_by(AuthProfileTest.created_at.desc(), AuthProfileTest.id)
        .offset((query.page - 1) * query.limit)
        .limit(query.limit)
    )
    items = [AuthTestOut.model_validate(test) for test in page]
    return success(AuthTestPageOut(items=items, total=total or 0))


@router.get("/{profile_id}/tests/{test_id}", summary="Progress and result of a test.")
async def get_test(
    profile_id: UUID, test_id: UUID, session: SessionDep, place: PlaceDep
) -> ApiResponse[AuthTestOut]:
    return success(
        AuthTestOut.model_validate(await _find_test(session, place, profile_id, test_id))
    )


@router.post("/{profile_id}/tests/{test_id}/cancel", summary="Stop a test between two steps.")
async def cancel_test(
    profile_id: UUID, test_id: UUID, session: SessionDep, place: PlaceDep
) -> ApiResponse[AuthTestOut]:
    test = await _find_test(session, place, profile_id, test_id)
    if test.finished_at:
        raise conflict("The test is already over.")
    await service.cancel_tests(session, AuthProfile.id == profile_id)
    await session.refresh(test)
    return success(AuthTestOut.model_validate(test))
