"""Writing, finding and putting away profiles."""

from uuid import uuid4

import pytest

from tests.integration.auth_profiles.conftest import ACTOR, profile_body
from tests.support.login_app import PASSWORD, USERNAME
from tests.support.sign_in_stub import APP

COOKIES = {"cookies": [{"name": "sid", "value": "s3ss10n-value"}], "dedicatedAccount": True}


def fields(response) -> list[str]:
    return [detail["field"] for detail in response.json()["error"]["details"]]


async def test_a_new_profile_never_shows_its_credentials(api, db):
    response = await api("POST", "", profile_body())
    assert response.status_code == 201, response.text
    profile = response.json()["data"]
    assert profile["status"] == "NOT_TESTED"
    assert profile["method"] == "BROWSER"
    assert profile["hasCredentials"]
    assert (profile["revision"], profile["createdBy"]) == (1, ACTOR)
    for text in (response.text, (await api("GET")).text):
        assert PASSWORD not in text
        assert f'"{USERNAME}"' not in text
    stored = await db.fetchval("SELECT credential_ciphertext FROM auth_profiles")
    assert PASSWORD not in stored


@pytest.mark.parametrize(
    ("changes", "field"),
    [
        ({"configuration": {"method": "OAUTH2"}}, "configuration"),
        ({"configuration": {"method": "BROWSER"}}, "configuration.BROWSER.loginUrl"),
        ({"configuration": {"method": "BROWSER", "loginUrl": "file:///etc/passwd"}}, "loginUrl"),
        ({"configuration": {"method": "BROWSER", "loginUrl": "http://a:b@c.lab"}}, "loginUrl"),
        (
            {"configuration": {"method": "FORM", "loginUrl": APP, "requestBody": "u=1"}},
            "requestBody",
        ),
        (
            {
                "configuration": {
                    "method": "JSON",
                    "loginUrl": APP,
                    "requestBody": "{%username%} {%password%}",
                }
            },
            "requestBody",
        ),
        ({"verification": {"proofUrl": f"{APP}/#home", "loggedInText": "Hello"}}, "proofUrl"),
        ({"verification": {"proofUrl": APP, "loggedInText": r"a\E.*"}}, "loggedInText"),
        ({"credentials": {"username": "a", "password": "b"}}, "dedicatedAccount"),
        ({"credentials": COOKIES}, "credentials"),
        ({"script": "x"}, "script"),
    ],
)
async def test_refuses_what_cannot_be_a_profile(api, changes, field):
    response = await api("POST", "", profile_body(**changes))
    assert response.status_code == 400, response.text
    assert any(name.endswith(field) for name in fields(response)), response.text


async def test_a_refusal_does_not_repeat_the_password(api):
    body = profile_body(credentials={"username": "", "password": PASSWORD, "extra": PASSWORD})
    response = await api("POST", "", body)
    assert response.status_code == 400
    assert PASSWORD not in response.text


async def test_a_name_is_used_once_per_target(api, data):
    first = await data("POST", "", profile_body(name="Admin"))
    assert (await api("POST", "", profile_body(name="admin"))).status_code == 409
    assert (await api("POST", "", profile_body(name="Admin"), target=str(uuid4()))).is_success
    await data("DELETE", f"/{first['id']}")
    await data("POST", "", profile_body(name="Admin"))
    assert (await api("POST", f"/{first['id']}/restore")).status_code == 409


async def test_a_profile_only_exists_for_its_own_target_and_project(api, data):
    profile = await data("POST", "", profile_body())
    path = f"/{profile['id']}"
    for elsewhere in ({"target": str(uuid4())}, {"project": str(uuid4())}):
        assert (await data("GET", **elsewhere))["total"] == 0
        for method, end, body in (
            ("GET", "", None),
            ("PATCH", "", {"name": "Mine"}),
            ("DELETE", "", None),
            ("PUT", "/credentials", profile_body()["credentials"]),
            ("POST", "/duplicate", {"id": str(uuid4()), "name": "Copy"}),
            ("POST", "/tests", {"allowedOrigins": [APP]}),
            ("GET", "/tests", None),
            ("GET", "/script", None),
        ):
            assert (await api(method, path + end, body, **elsewhere)).status_code == 404


async def test_a_token_without_project_is_refused(api):
    assert (await api("GET", project=None)).status_code == 400


async def test_only_what_a_test_depends_on_changes_the_revision(data):
    path = f"/{(await data('POST', '', profile_body()))['id']}"
    assert (await data("PATCH", path, {"name": "Other", "role": "admin"}))["revision"] == 1
    verification = {"proofUrl": f"{APP}/account", "loggedInText": "Welcome"}
    assert (await data("PATCH", path, {"verification": verification}))["revision"] == 2
    assert (await data("PATCH", path, {"verification": verification}))["revision"] == 2
    account = {"username": "bob", "password": "x", "dedicatedAccount": True}
    assert (await data("PUT", f"{path}/credentials", account))["revision"] == 3


async def test_another_kind_of_method_forgets_the_credentials(data, api):
    path = f"/{(await data('POST', '', profile_body()))['id']}"
    form = {"method": "FORM", "loginUrl": f"{APP}/login"}
    assert (await data("PATCH", path, {"configuration": form}))["hasCredentials"]
    manual = await data("PATCH", path, {"configuration": {"method": "MANUAL"}})
    assert (manual["method"], manual["hasCredentials"]) == ("MANUAL", False)
    account = profile_body()["credentials"]
    assert (await api("PUT", f"{path}/credentials", account)).status_code == 400
    assert (await data("PUT", f"{path}/credentials", COOKIES))["hasCredentials"]


async def test_a_copy_starts_without_credentials(data):
    source = await data("POST", "", profile_body())
    copy = await data("POST", f"/{source['id']}/duplicate", {"id": str(uuid4()), "name": "Copy"})
    assert copy["id"] != source["id"]
    assert copy["configuration"] == source["configuration"]
    assert not copy["hasCredentials"]


async def test_the_life_of_a_profile(data, api):
    path = f"/{(await data('POST', '', profile_body()))['id']}"
    assert (await data("POST", f"{path}/disable"))["status"] == "DISABLED"
    assert (await data("POST", f"{path}/enable"))["status"] == "NOT_TESTED"

    assert (await data("POST", f"{path}/archive"))["archivedAt"]
    assert (await api("PATCH", path, {"name": "No"})).status_code == 409
    assert (await data("GET"))["total"] == 0
    assert (await data("GET", state="ARCHIVED"))["total"] == 1
    assert (await data("POST", f"{path}/unarchive"))["archivedAt"] is None

    assert (await data("DELETE", path))["deletedAt"]
    assert (await api("GET", path)).status_code == 404
    assert (await data("GET", state="DELETED"))["total"] == 1
    assert (await data("POST", f"{path}/restore"))["deletedAt"] is None
    assert (await data("GET"))["total"] == 1


async def test_search_filters_and_pages(data):
    for name, method in (("Admin 100%", "BROWSER"), ("Customer", "FORM"), ("Guest", "HTTP")):
        await data("POST", "", profile_body(method, name=name, role=name.lower()))
    assert [p["name"] for p in (await data("GET"))["items"]] == ["Admin 100%", "Customer", "Guest"]
    assert [p["name"] for p in (await data("GET", search="0%"))["items"]] == ["Admin 100%"]
    assert [p["name"] for p in (await data("GET", method="FORM"))["items"]] == ["Customer"]
    page = await data("GET", limit=2, page=2)
    assert ([p["name"] for p in page["items"]], page["total"]) == (["Guest"], 3)
    assert (await data("GET", status="NOT_TESTED"))["total"] == 3
    assert (await data("GET", status="VERIFIED"))["total"] == 0


async def test_a_permanent_deletion_leaves_nothing(data, db, place):
    await data("POST", "", profile_body())
    other = str(uuid4())
    await data("POST", "", profile_body(), target=other)
    assert (await data("DELETE", "", target=other))["count"] == 1
    assert (await data("GET"))["total"] == 1
    assert (await data("DELETE", "", target=None))["count"] == 1
    assert await db.fetchval("SELECT count(*) FROM auth_profiles") == 0


async def test_the_database_protects_the_essentials(data, db):
    profile = await data("POST", "", profile_body())
    for change in (
        "method = 'FORM'",
        "credentials_updated_at = NULL",
        "script_content = 'x'",
        "revision = 0",
    ):
        with pytest.raises(Exception, match="check constraint"):
            await db.execute(f"UPDATE auth_profiles SET {change} WHERE id = $1", profile["id"])
