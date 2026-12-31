"""Ollama discovery and atomic registration of a provider and its first model."""

import asyncio
from typing import Annotated, Any, cast
from uuid import UUID

import httpx
from fastapi import APIRouter
from pydantic import Field, SecretStr

from app.ai.enums import ModelType, ProviderType
from app.ai.schemas.llm import Capabilities
from app.ai.tables import AiModel, AiProvider
from app.core.credentials import CipherDep
from app.core.database import SessionDep, save
from app.core.exceptions import AppError, conflict, invalid
from app.core.resources import ResourcesDep
from app.core.responses import ApiModel, ApiResponse, success
from app.core.security import CallerDep
from app.modules.ai_settings.common import Identifier, Tokens
from app.modules.ai_settings.ollama_address import DEFAULT_ADDRESS, ollama_origin
from app.modules.ai_settings.providers import Name

router = APIRouter(prefix="/ollama", tags=["Local Ollama"])

_NOT_OLLAMA = "The service at this address is not Ollama."


class OllamaAddress(ApiModel):
    address: Annotated[str, Field(min_length=1, max_length=480)] = DEFAULT_ADDRESS
    port: Annotated[int, Field(strict=True, ge=1, le=65535)]


class OllamaModel(ApiModel):
    identifier: str
    context_window: int | None


class OllamaDiscovery(ApiModel):
    models: list[OllamaModel]


class OllamaCreate(OllamaAddress):
    id: UUID
    model_id: UUID
    name: Name
    model_identifier: Identifier
    context_window: Tokens
    max_output_tokens: Tokens


class OllamaConnection(ApiModel):
    provider_id: UUID
    model_id: UUID


async def _request(origin: str, path: str, model: str | None = None) -> dict[str, Any]:
    """Only Ollama's local metadata endpoints, with no proxy, redirects or credentials."""
    try:
        async with (
            asyncio.timeout(3),
            httpx.AsyncClient(trust_env=False, follow_redirects=False) as client,
        ):
            if model is None:
                response = await client.get(f"{origin}/api/{path}")
            else:
                response = await client.post(f"{origin}/api/show", json={"model": model})
            if model is not None and response.status_code == 404:
                raise invalid("modelIdentifier", "This model is not installed in Ollama.")
            response.raise_for_status()
            data = response.json()
    except (httpx.TimeoutException, TimeoutError):
        raise conflict("Ollama did not answer in time. Check the address and the port.") from None
    except httpx.HTTPStatusError:
        raise conflict("The service at this address did not accept the Ollama request.") from None
    except httpx.RequestError:
        raise conflict(
            "Cannot reach Ollama. Start it, then check the address and the port."
        ) from None
    except ValueError:
        raise conflict(_NOT_OLLAMA) from None
    if not isinstance(data, dict):
        raise conflict(_NOT_OLLAMA)
    return cast("dict[str, Any]", data)


def _models(data: dict[str, Any]) -> list[dict[str, Any]]:
    raw = data.get("models")
    if not isinstance(raw, list):
        raise conflict(_NOT_OLLAMA)
    rows: list[dict[str, Any]] = []
    for row in cast("list[Any]", raw):
        if not isinstance(row, dict) or not isinstance(row.get("name"), str):
            raise conflict(_NOT_OLLAMA)
        rows.append(cast("dict[str, Any]", row))
    return rows


def _is_remote(info: dict[str, Any]) -> bool:
    """Ollama hands over the requests to a "cloud" model: they leave this machine."""
    return bool(info.get("remote_host") or info.get("remote_model"))


async def find_local_model(origin: str, identifier: str) -> dict[str, Any]:
    info = await _request(origin, "show", identifier)
    if _is_remote(info):
        raise invalid(
            "modelIdentifier", "This model runs in the cloud of Ollama. Choose one that runs here."
        )
    return info


def _chats(row: dict[str, Any]) -> bool:
    """Older versions say nothing: the registration asks again."""
    features = row.get("capabilities")
    return not isinstance(features, list) or "completion" in features


@router.post("/discover", summary="Check Ollama and list its chat models.")
async def discover(body: OllamaAddress, resources: ResourcesDep) -> ApiResponse[OllamaDiscovery]:
    origin = ollama_origin(body.address, resources.settings, port=body.port)
    rows = _models(await _request(origin, "tags"))
    installed = [row for row in rows if _chats(row) and not _is_remote(row)]
    # The runtime context can be much smaller than the model's advertised maximum.
    # Older Ollama versions may omit /api/ps or the context length.
    running: dict[str, int] = {}
    if installed:
        try:
            for row in _models(await _request(origin, "ps")):
                length = row.get("context_length")
                if type(length) is int and 0 < length <= 100_000_000:
                    running[row["name"]] = length
        except AppError:
            pass
    names = {row["name"] for row in installed if row["name"]}
    models = [
        OllamaModel(identifier=name, context_window=running.get(name))
        for name in sorted(names, key=lambda name: (name not in running, name))
    ]
    return success(OllamaDiscovery(models=models))


@router.post("", status_code=201, summary="Register a local Ollama provider and its chat model.")
async def connect(
    body: OllamaCreate,
    resources: ResourcesDep,
    caller: CallerDep,
    cipher: CipherDep,
    session: SessionDep,
) -> ApiResponse[OllamaConnection]:
    origin = ollama_origin(body.address, resources.settings, port=body.port)
    if body.max_output_tokens >= body.context_window:
        raise invalid("maxOutputTokens", "Leave room in the context window for the prompt.")
    info = await find_local_model(origin, body.model_identifier)
    features = info.get("capabilities")
    if not isinstance(features, list) or "completion" not in features:
        raise invalid("modelIdentifier", "Choose an Ollama model that supports chat.")
    provider = AiProvider(
        id=body.id,
        name=body.name,
        provider_type=ProviderType.OLLAMA,
        base_url=f"{origin}/v1",
        # The OpenAI client requires a value. Ollama ignores it.
        credential_ciphertext=cipher.encrypt(SecretStr("ollama-local")),
        created_by=caller.actor_id,
        updated_by=caller.actor_id,
    )
    model = AiModel(
        id=body.model_id,
        provider=provider,
        model_identifier=body.model_identifier,
        display_name=body.model_identifier[:120],
        model_type=ModelType.CHAT,
        context_window=body.context_window,
        max_output_tokens=body.max_output_tokens,
        capabilities=Capabilities(
            structured_outputs=True,
            reasoning="thinking" in features,
            tool_calling="tools" in features,
            vision="vision" in features,
        ).model_dump(),
        input_cost_per_million=0,
        output_cost_per_million=0,
    )
    session.add(model)
    await save(session, "A provider with this name already exists.")
    return success(OllamaConnection(provider_id=provider.id, model_id=model.id))
