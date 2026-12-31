"""Which server an attack may ask the application to call. Only the settings: a scan tells ZAP."""

import json

import asyncpg
import pytest

from tests.integration.zap.conftest import DEAD
from tests.integration.zap.test_settings import fields

SERVER, TOKEN = "https://oast.example.com", "a-token-of-the-server"
NOTHING = {"address": None, "port": None, "server": None, "hasToken": False}


@pytest.fixture
async def put(call, configure):
    await configure()

    async def send(service, **chosen):
        return await call("PUT", "callbacks", {"service": service} | chosen)

    return send


async def test_a_zap_is_needed_first(call, zap):
    assert (await call("GET", "callbacks")).status_code == 404
    assert (await call("PUT", "callbacks", {"service": "OFF"})).status_code == 404


async def test_the_service_of_zap_waits_for_an_address(put, data, db, zap):
    before = await data("GET", "callbacks")
    assert before == {"service": "PRIVATE", "problem": "ADDRESS_MISSING"} | NOTHING
    assert fields(await put("PRIVATE")) == ["address"]
    saved = (await put("PRIVATE", address=" zap.lab ", port=9095)).json()["data"]
    assert (saved["address"], saved["port"], saved["problem"]) == ("zap.lab", 9095, None)
    # ZAP is only told by a scan.
    assert not any("oast" in path for path, _ in zap.requests)

    await db.execute("UPDATE zap_settings SET add_ons = '[]', inventory_at = now()")
    assert (await data("GET", "callbacks"))["problem"] == "ADD_ON_MISSING"
    # Nothing is wrong with a service that nobody wants.
    assert (await put("OFF")).json()["data"]["problem"] is None


async def test_a_public_server_is_kept_with_its_token(put, call, data, db, caplog, capsys):
    caplog.set_level("DEBUG")
    assert fields(await put("PUBLIC")) == ["server"]
    assert fields(await put("OFF", token=TOKEN)) == ["server"]
    saved = await put("PUBLIC", server=f"{SERVER}/", token=TOKEN)
    assert saved.json()["data"] | {"problem": None} == saved.json()["data"]
    assert (saved.json()["data"]["server"], saved.json()["data"]["hasToken"]) == (SERVER, True)
    # The same server keeps it, and so does another choice.
    assert (await put("PUBLIC", server=SERVER)).json()["data"]["hasToken"] is True
    assert (await put("OFF")).json()["data"]["hasToken"] is True
    read = await call("GET", "callbacks")
    stored = await db.fetchval("SELECT callback_token_ciphertext FROM zap_settings")
    assert TOKEN not in saved.text + read.text + stored + caplog.text + capsys.readouterr().out
    # The token of one server never goes to another one.
    moved = await put("PUBLIC", server="https://other.example.com")
    assert moved.json()["data"]["hasToken"] is False


@pytest.mark.parametrize(
    "server",
    [
        "http://oast.example.com",
        "oast.example.com",
        "https://user:pass@oast.example.com",
        "https://oast.example.com/path",
        "https://oast.example.com?x=1",
        "https://a b",
        "",
    ],
)
async def test_a_wrong_server_is_refused(put, server):
    assert fields(await put("PUBLIC", server=server)) == ["server"]


@pytest.mark.parametrize(
    "address",
    ["http://zap.lab", "zap.lab:9095", "zap lab", "0.0.0.0", "169.254.169.254", "1.2.3", "-x", ""],
)
async def test_a_wrong_address_is_refused(put, address):
    assert fields(await put("PRIVATE", address=address, port=9095)) == ["address"]


@pytest.mark.parametrize("address", ["192.0.2.10", "2001:db8::1", "zap", "host.docker.internal"])
async def test_a_name_and_an_ip_address_are_accepted(put, address):
    saved = await put("PRIVATE", address=address, port=1)
    assert saved.json()["data"]["address"] == address


async def test_the_address_and_the_port_go_together(put):
    assert (await put("PRIVATE", address="zap.lab")).status_code == 400
    assert (await put("PRIVATE", port=9095)).status_code == 400
    assert fields(await put("PRIVATE", address="zap.lab", port=0)) == ["port"]


async def test_another_zap_is_somewhere_else(put, configure, data):
    await put("PRIVATE", address="zap.lab", port=9095, server=SERVER)
    await configure(baseUrl=DEAD)
    now = await data("GET", "callbacks")
    assert (now["address"], now["port"], now["server"]) == (None, None, SERVER)


async def test_the_database_refuses_a_public_service_without_a_server(put, db):
    with pytest.raises(asyncpg.CheckViolationError):
        await db.execute("UPDATE zap_settings SET callback_service = 'PUBLIC'")
    with pytest.raises(asyncpg.CheckViolationError):
        await db.execute("UPDATE zap_settings SET callback_port = 9095")


async def test_the_capability_follows_the_add_on(put, data, db):
    async def available() -> bool:
        found = (await data("GET", "capabilities"))["capabilities"]
        return next(c["available"] for c in found if c["name"] == "CALLBACKS")

    oast = [{"id": "oast", "name": "OAST Support", "version": "0.27.0", "status": "beta"}]
    for installed, expected in ((oast, True), ([], False)):
        await db.execute(
            "UPDATE zap_settings SET add_ons = $1, inventory_at = now()", json.dumps(installed)
        )
        assert await available() is expected
