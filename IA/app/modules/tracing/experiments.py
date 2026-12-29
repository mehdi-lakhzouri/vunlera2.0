"""Puts an evaluation in LangSmith: its dataset, its runs with their texts, and its scores.

The only place that sends what a model reads and writes. The evaluation command calls it, when it
is asked to, with the invented documents of this repository. Nothing else may.
"""

from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any
from uuid import UUID, uuid4, uuid5

from app.core.config import Settings
from app.modules.tracing.enums import ExportError
from app.modules.tracing.langsmith import LangSmith, LangSmithError


@dataclass(frozen=True, slots=True)
class Example:
    name: str
    inputs: dict[str, Any]
    outputs: dict[str, Any]


@dataclass(frozen=True, slots=True)
class Result:
    """`runs` come from `export.payload`: the first one is the root."""

    example: str
    runs: list[dict[str, Any]]
    outputs: dict[str, Any]
    scores: Mapping[str, float]


async def publish(
    settings: Settings,
    dataset: str,
    examples: Sequence[Example],
    metadata: Mapping[str, Any],
    results: Sequence[Result],
) -> str:
    """Where to read it. The name of a dataset has to change with its content."""
    async with LangSmith(settings) as langsmith:
        await langsmith.write(
            "POST",
            "/api/v1/datasets",
            {"name": dataset, "description": "Invented documents.", "data_type": "kv"},
        )
        # It may have been there already.
        known = await langsmith.find("/api/v1/datasets", dataset)
        if known is None:
            raise LangSmithError(ExportError.KEY_REFUSED)
        inputs = {example.name: example.inputs for example in examples}
        ids = {name: uuid5(known.id, name) for name in inputs}
        await langsmith.write(
            "POST",
            "/api/v1/examples/bulk",
            [
                {
                    "id": str(ids[example.name]),
                    "dataset_id": str(known.id),
                    "inputs": example.inputs,
                    "outputs": example.outputs,
                    "metadata": {"case": example.name},
                }
                for example in examples
            ],
        )
        experiment = uuid4()
        name = f"{dataset}-{datetime.now(UTC):%Y%m%d-%H%M%S}-{experiment.hex[:6]}"
        await langsmith.write(
            "POST",
            "/api/v1/sessions",
            {
                "id": str(experiment),
                "name": name,
                "reference_dataset_id": str(known.id),
                "start_time": min(result.runs[0]["start_time"] for result in results),
                "extra": {"metadata": dict(metadata)},
            },
        )
        for result in results:
            root = result.runs[0]
            root["reference_example_id"] = str(ids[result.example])
            root["inputs"], root["outputs"] = inputs[result.example], result.outputs
            for run in result.runs:
                run["session_name"] = name
            await langsmith.send(result.runs)
            for key, score in result.scores.items():
                feedback = {
                    "id": str(uuid5(UUID(root["id"]), key)),
                    "run_id": root["id"],
                    "trace_id": root["id"],
                    "session_id": str(experiment),
                    "key": key,
                    "score": score,
                    "feedback_source": {"type": "api"},
                }
                await langsmith.write("POST", "/api/v1/feedback", feedback)
        await langsmith.write(
            "PATCH", f"/api/v1/sessions/{experiment}", {"end_time": datetime.now(UTC).isoformat()}
        )
        return f"{langsmith.organization_url(known)}/datasets/{known.id}"
