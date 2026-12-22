"""Uses the LLM service in a process of its own, as a worker would.

    python -m tests.support.llm_session <number of parallel calls> <prompt>

Prints the outcome of each call as JSON on the last line.
"""

import asyncio
import json
import sys

from pydantic import BaseModel

from app.ai.enums import ProfileName
from app.ai.errors import LlmError
from app.ai.providers import client
from app.ai.schemas.llm import Message
from app.ai.service import LlmService, Origin
from app.core.config import get_settings
from app.core.credentials import CredentialCipher
from app.core.database import Database
from app.core.logging import configure_logging, get_logger


class Answer(BaseModel):
    severity: str


async def _call(service: LlmService, prompt: str) -> str:
    messages = [Message(role="user", content=prompt)]
    try:
        await service.complete_structured(ProfileName.FAST, messages, Answer, Origin())
    except LlmError as error:
        # What a feature would do with a failure it did not expect.
        get_logger(__name__).exception("The call failed")
        return error.code.value
    return "OK"


async def main(calls: int, prompt: str) -> None:
    settings = get_settings()
    configure_logging(settings)
    database = Database(settings)
    service = LlmService(database, CredentialCipher(settings.credential_encryption_key))
    outcomes = await asyncio.gather(*(_call(service, prompt) for _ in range(calls)))
    await client.close()
    await database.close()
    print(json.dumps(outcomes))


if __name__ == "__main__":
    asyncio.run(main(int(sys.argv[1]), sys.argv[2]))
