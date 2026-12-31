"""The document review with a real model. See "Live tests" in the README.

The person who answers knows each document, and answers what the model asked about it.
"""

import pytest

from app.modules.agent_harness.evaluate import load_cases
from tests.support import live_llm

pytestmark = live_llm.needs_a_model

SUBJECT = {"COMPLETE": "library", "INCOMPLETE": "workshop", "CONTRADICTORY": "garden"}


@pytest.mark.parametrize("document", ["COMPLETE", "INCOMPLETE", "CONTRADICTORY"])
async def test_a_real_model_reviews_a_document(call, db, data, start, work, document):
    known = {case.name.upper(): case for case in load_cases()}
    await live_llm.configure(call)
    run = await start(document)
    asked: list[str] = []
    current = await data("GET", f"/{run}")
    # One clarification and one decision, at most.
    for _ in range(3):
        await work(run)
        current = await data("GET", f"/{run}")
        if current["status"] != "WAITING_FOR_REVIEW":
            break
        review = current["review"]
        asked.append(review["kind"])
        answer = (
            {"text": known[document].reply(review["details"]["missingInformation"])}
            if review["kind"] == "CLARIFICATION"
            else {"approved": True}
        )
        await data("POST", f"/{run}/resume", {"reviewId": review["id"], "answer": answer})

    assert current["status"] == "COMPLETED", current["errorCode"]
    summary = current["result"]["summary"]
    assert SUBJECT[document] in summary.lower()
    others = {subject for name, subject in SUBJECT.items() if name != document}
    assert not [subject for subject in others if subject in summary.lower()]
    # What is missing or contradictory never goes through without a person.
    assert asked or document == "COMPLETE"
    rows = await db.fetch(
        "SELECT status, input_tokens, output_tokens, latency_ms FROM ai_usage_logs"
        " ORDER BY created_at"
    )
    assert {row["status"] for row in rows} == {"SUCCEEDED"}
    calls = [(row["input_tokens"], row["output_tokens"], row["latency_ms"]) for row in rows]
    print(f"\n{document}: asked {asked}, calls (in, out, ms) {calls}\n  {summary}")
