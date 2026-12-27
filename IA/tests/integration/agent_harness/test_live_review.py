"""The document review with a real model. See "Live tests" in the README.

The person who answers knows each document, and answers what the model asked about it.
"""

import pytest

from tests.support import live_llm

pytestmark = live_llm.needs_a_model

# What the person knows about each document: the words of a question, then the answer.
FACTS = {
    "COMPLETE": {
        ("where", "address", "location", "city", "street"): "12 Elm Street, Springfield",
        ("year", "date", "when"): "Monday 4 May 2026",
        ("member", "join", "eligib", "access"): "anyone can join at the desk, for free",
        ("clos", "hour", "time", "schedule"): "from 9:00 to 18:00, Monday to Friday",
        ("contact", "phone", "mail", "organi"): "the library team, at the front desk",
    },
    "INCOMPLETE": {
        ("date", "time", "when", "schedule", "soon"): "12 May 2026, from 14:00 to 16:00",
        ("room", "where", "location", "place", "venue", "address"): "room 4, second floor",
        ("bring", "agreed", "material", "item", "prepare"): "a laptop and the signed form",
        ("topic", "subject", "purpose", "about", "title"): "an introduction to pottery",
        ("who", "organi", "contact", "participant", "audience"): "the arts club, for its members",
    },
    "CONTRADICTORY": {
        ("sunday", "contradict", "conflict", "day", "whether"): "it is closed on Sundays",
        ("open", "hour", "time", "clos", "when"): "from 9:00 to 18:00, Monday to Saturday",
        ("name", "where", "location", "address", "which"): "the Rose Garden, 3 Park Lane",
        ("fee", "cost", "price", "ticket", "admission"): "the entry is free",
    },
}
SUBJECT = {"COMPLETE": "library", "INCOMPLETE": "workshop", "CONTRADICTORY": "garden"}


def reply(document: str, questions: list[str]) -> str:
    """One line per question. A person does not know everything, and says so."""

    def fact(question: str) -> str:
        for words, known in FACTS[document].items():
            if any(word in question.lower() for word in words):
                return known
        return "I do not know"

    return "\n".join(f"{question}: {fact(question)}" for question in questions)


@pytest.mark.parametrize("document", ["COMPLETE", "INCOMPLETE", "CONTRADICTORY"])
async def test_a_real_model_reviews_a_document(call, db, data, start, work, document):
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
            {"text": reply(document, review["details"]["missingInformation"])}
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
