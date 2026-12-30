"""Runs the Validation Agent on findings that are already stored, one after the other.

uv run python -m app.modules.validation --rule 10038 10021 --limit 3
uv run python -m app.modules.validation --finding <id> --json

A run is the same as one of the API: recorded, traced, under the limits and the budget of the AI
policy, with the models of the REASONING profile. It sends nothing to the application. The result
holds confidential text: it is printed here, and the logs go to the error output.
"""

import argparse
import asyncio
import json
import sys
from collections.abc import Sequence
from typing import Any
from uuid import UUID, uuid4

from sqlalchemy import select
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import ConfigurationError, load_settings
from app.core.logging import configure_logging
from app.core.resources import Resources
from app.modules.agent_harness.runtime import run_agent
from app.modules.agent_harness.tables import AgentRun
from app.modules.agent_harness.workflows import find_workflow
from app.modules.findings.tables import Finding
from app.modules.tracing.enums import SpanKind
from app.modules.tracing.tables import AgentSpan, AgentTrace
from app.modules.validation.agent import FINDING_VALIDATION
from app.modules.validation.schemas import ValidationParameters
from app.modules.validation.service import analyses

_TOLD = ("decision", "source", "refused", "verdict", "termination")


async def _chosen(session: AsyncSession, options: argparse.Namespace) -> Sequence[Finding]:
    query = select(Finding).order_by(Finding.plugin_id, Finding.id).limit(options.limit)
    if options.finding:
        query = query.where(Finding.id.in_(options.finding))
    if options.rule:
        query = query.where(Finding.plugin_id.in_(options.rule))
    return (await session.scalars(query)).all()


async def _validate(resources: Resources, finding: Finding) -> dict[str, Any]:
    run = AgentRun(
        id=uuid4(),
        workflow=FINDING_VALIDATION.name,
        workflow_version=FINDING_VALIDATION.version,
        project_id=finding.project_id,
        parameters=ValidationParameters(finding_id=finding.id).model_dump(mode="json"),
    )
    async with resources.database.sessions.begin() as session:
        session.add(run)
    await run_agent(resources, run.id)
    async with resources.database.sessions() as session:
        ended = await session.get_one(AgentRun, run.id)
        steps = await session.execute(
            select(AgentSpan.name, AgentSpan.details, AgentSpan.duration_ms)
            .join(AgentTrace, AgentTrace.id == AgentSpan.trace_id)
            .where(AgentTrace.run_id == run.id, AgentSpan.kind == SpanKind.STEP)
            .order_by(AgentSpan.started_at)
        )
        found = await analyses(session, finding.project_id, finding.id)
    told = [(name, details, spent) for name, details, spent in steps]
    analysis = next((one for one in found if one.run_id == run.id), None)
    return {
        "finding": str(finding.id),
        "rule": finding.alert_ref,
        "title": finding.title,
        "status": ended.status.value,
        "error": ended.error_code,
        "seconds": round(sum(spent for _, _, spent in told) / 1000, 1),
        "iterations": [details for name, details, _ in told if name == "decide"],
        "analysis": analysis and analysis.model_dump(mode="json", by_alias=True),
    }


def _as_text(result: dict[str, Any]) -> list[str]:
    lines = [f"{result['rule']}  {result['title']}  {result['finding']}"]
    for one in result["iterations"]:
        codes = [str(one[name]) for name in _TOLD if one.get(name)]
        lines.append(f"  {one['iteration']}. {' '.join(codes)}")
    outcome = result["status"] + (f" {result['error']}" if result["error"] else "")
    lines.append(f"  {outcome}, {result['seconds']} s")
    if analysis := result["analysis"]:
        lines.append(f"  {analysis['justification']}")
        lines += [f"  Open question: {point}" for point in analysis["openQuestions"]]
        lines.append(f"  Review: {analysis['reviewStatus']}")
    return lines


async def _run(options: argparse.Namespace) -> list[dict[str, Any]]:
    settings = load_settings()
    configure_logging(settings, sys.stderr)
    if find_workflow(FINDING_VALIDATION.name, settings) is None:
        sys.exit("The Validation Agent is not available in production.")
    resources = Resources.create(settings)
    try:
        async with resources.database.sessions() as session:
            findings = await _chosen(session, options)
        results: list[dict[str, Any]] = []
        for finding in findings:
            results.append(await _validate(resources, finding))
            if not options.json:
                print("\n".join([*_as_text(results[-1]), ""]))
        return results
    finally:
        await resources.close()


def main() -> None:
    parser = argparse.ArgumentParser(description="Runs the Validation Agent on stored findings.")
    which = parser.add_mutually_exclusive_group(required=True)
    which.add_argument("--finding", nargs="+", type=UUID)
    which.add_argument("--rule", nargs="+", type=int, help="the numbers of the rules of ZAP")
    parser.add_argument("--limit", type=int, choices=range(1, 51), default=5, metavar="1-50")
    parser.add_argument("--json", action="store_true", help="instead of the text")
    options = parser.parse_args()
    try:
        # As in `workers/tasks.py`: the checkpoints refuse the default loop of Windows.
        results = asyncio.run(_run(options), loop_factory=asyncio.SelectorEventLoop)
    except ConfigurationError as error:
        sys.exit(str(error))
    except (OSError, DBAPIError) as error:
        sys.exit(f"The database refused: {type(error).__name__}. Are the migrations applied?")
    if not results:
        sys.exit("No finding matches.")
    if options.json:
        print(json.dumps(results, indent=2))


if __name__ == "__main__":
    main()
