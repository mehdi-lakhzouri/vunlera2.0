"""Does what the model wrote come from what it read?

It compares words, right after the answer and with the very blocks that the model had. What they
mean is for the model, then for a person. The state only keeps the result: never the words.
"""

import re
from collections.abc import Collection, Iterable, Mapping, Sequence
from html import escape
from typing import cast

from app.core.redaction import REDACTED
from app.modules.context.contracts import Block
from app.modules.findings.enums import ExchangeKind
from app.modules.validation.enums import Source, Verdict
from app.modules.validation.schemas import MAX_EXCERPT, Decision, Grounds, Reference

# As the model reads them in JSON, and may copy them.
_ESCAPES = {
    "\\u003c": "<",
    "\\u003e": ">",
    '\\"': '"',
    "\\/": "/",
    "\\r": " ",
    "\\n": " ",
    "\\t": " ",
}
# `EXCHANGE of E1: ` before a copy: where it comes from, as the prompt names it.
_LABELLED = re.compile(r"^\s*(?:(?:EVIDENCE|EXCHANGE)\s+(?:of\s+)?)?E\d+\s*:\s*(?=\S)")
# What replaces a secret, in an address or in a text.
_MASK = re.compile(rf"\*{{3}}|{re.escape(REDACTED)}")
# In letters and digits. Less than that is found anywhere.
_SHORTEST = 4
_STATUS = re.compile(r"(http/[\d.]+ )?[1-5]\d\d( [a-z' -]+)?")

_NEGATIVE = re.compile(
    r"\b(no|not|without|missing|absent|absence|lacks?|lacking|never|neither|nor|none|cannot)\b|n't\b",
    re.IGNORECASE,
)
_SENTENCE = re.compile(r"(?<=[.!?;])\s+|\n+")
_CODED = re.compile(r"`([^`\n]{3,200})`")
_QUOTED = re.compile(r"[\"“«]([^\"”»\n]{3,200})[\"”»]")
# What people put between quotes is often a word. A value rarely is.
_VALUE = re.compile(r"[=:/<>;(){}\[\]_\d]")
_HEADER = re.compile(
    r"\b(?:X|WWW|Set|Cache|Referrer|Content|Permissions|Access-Control|Cross-Origin"
    r"|Strict-Transport)-[A-Z][A-Za-z]*(?:-[A-Z][A-Za-z]*)*\b"
)
_VERSION = re.compile(r"\b\d+(?:\.\d+)+\b")
_CODE = re.compile(r"\b(?:status(?: code)?|HTTP)(?: of| is)? ([1-5]\d\d)\b", re.IGNORECASE)
_DOTS = re.compile(r"\.\.\.|…")
# What a model writes when it has no question.
_NOTHING = re.compile(r"none|nothing|n/a|not applicable|(there are )?no( open)? questions?")
# In characters. What is around a quote explains it.
_AROUND = 200
_QUOTE_OF = f"{Source.EVIDENCE} of "
_SETTLED = frozenset({Verdict.TRUE_POSITIVE, Verdict.FALSE_POSITIVE})
_OURS = frozenset(name.casefold() for name in (*Verdict, *Source))


def unescaped(text: str) -> str:
    """The text itself, when the model copied it as JSON writes it."""
    for written, meant in _ESCAPES.items():
        text = text.replace(written, meant)
    return text


def is_a_status(text: str) -> bool:
    """`HTTP/1.1 500 Internal Server Error` tells that something failed, and not what."""
    return _STATUS.fullmatch(_plain(text)) is not None


def is_hidden(text: str) -> bool:
    """Only a mask: nobody can tell what it was."""
    return _MASK.search(text) is not None and not _letters(_MASK.sub("", text))


def tidied(
    answer: Decision,
    blocks: Sequence[Block],
    left_out: Collection[str],
    references: Mapping[str, Reference],
) -> Decision:
    """What a model means, when it does not write it as it was asked.

    - It forgets to cite the evidence: it is the one that holds its words, or else the only one
      whose exchange it read. The proof is checked all the same.
    - It writes that an evidence contradicts, when it contradicts the finding: for a false
      positive, that supports the verdict.
    - It cites an evidence that was altered: it is left out.
    - It writes `E1` for what the scanner quoted in E1, or before what it copies from E1.
    - It corrects the markup that it copies: with the same letters and digits, the quote takes the
      place of its copy. What a person reads is always the evidence.
    - It copies several pieces, and one is not there: it is left out, and the others are checked.
    - It asks `None`.
    """
    seen = [block for block in blocks if _label(block) not in left_out]
    given = [_LABELLED.sub("", text) for text in answer.excerpts]
    told = {
        label.removeprefix(_QUOTE_OF): content.get("evidence")
        for block in seen
        if (label := _label(block)).startswith(_QUOTE_OF)
        for content in _contents([block])
    }
    against = answer.contradicting
    copied = {text.strip() for text in given}
    supporting = answer.supporting or [
        name
        for name in told
        if name not in against and (name in copied or _holds(name, given, seen))
    ]
    if answer.verdict is Verdict.FALSE_POSITIVE and not supporting:
        held = [name for name in against if _holds(name, given, seen)]
        supporting = held or against
        against = [name for name in against if name not in supporting]
    if answer.verdict in _SETTLED and not supporting:
        read = [name for name, known in references.items() if known.exchange_read]
        supporting = read if len(read) == 1 and read[0] not in against else []
    altered = {name for name, known in references.items() if known.altered}
    supporting = [name for name in supporting if name not in altered]
    quotes = {name: str(told[name])[:MAX_EXCERPT] for name in supporting if told.get(name)}
    same = {_letters(quote): quote for quote in quotes.values() if not _too_short(quote)}
    excerpts = [quotes.get(text.strip()) or same.get(_letters(text)) or text for text in given]
    held = [text for text in excerpts if _is_held(_plain(text), seen, supporting)]
    questions = [q for q in answer.open_questions if not _NOTHING.fullmatch(_plain(q))]
    return answer.model_copy(
        update={
            "excerpts": held or excerpts,
            "supporting": supporting,
            "contradicting": against,
            "open_questions": [question for question in questions if question.strip()],
        }
    )


def _holds(name: str, excerpts: Sequence[str], seen: Sequence[Block]) -> bool:
    """All of the words are in this evidence."""
    copied = [plain for text in excerpts if (plain := _plain(text))]
    return bool(copied) and all(_is_held(text, seen, [name]) for text in copied)


def _is_held(plain: str, seen: Sequence[Block], names: Collection[str]) -> bool:
    """The whole quote is a copy, even if it is short, or hidden."""
    *_, quotes, everything = _of_the_evidence(seen, names)
    return plain in quotes or _is_copied(plain, everything)


def ground(answer: Decision, blocks: Sequence[Block], left_out: Collection[str]) -> Grounds:
    """`blocks`: all that was read. Those of `left_out` were not in front of the model."""
    seen = [block for block in blocks if _label(block) not in left_out]
    excerpts = [plain for text in answer.excerpts if (plain := _plain(text))]
    answers, requests, quotes, _ = _of_the_evidence(seen, answer.supporting)
    telling = [text for text in excerpts if not is_a_status(text)]
    shown = [p for text in telling if _is_copied(text, answers) for p in _parts(text, answers)]
    sent, before = _before_the_attack(seen, answer.supporting)
    return Grounds(
        given=bool(excerpts),
        missing=not all(_is_held(text, seen, answer.supporting) for text in excerpts),
        in_answer=bool(shown),
        in_quote=any(t == quote or _is_copied(t, quote) for t in telling for quote in quotes),
        in_request=any(_is_copied(text, requests) for text in telling),
        echo=bool(shown)
        and all(
            _is_an_echo(text, sent, before)
            # The address that was sent, for instance. The scanner did not quote it as an effect.
            or (_is_in_any(text, sent) and not _is_in_any(text, quotes))
            for text in shown
        ),
        beside=bool(shown) and _is_beside(shown, [*quotes, *sent], answers),
        reported=bool(shown) and all(_is_in_any(text, quotes) for text in shown),
        unseen=_names_unseen(
            answer.assessment, _plain(" ".join(_texts(_contents(seen), names=True)))
        ),
    )


def _of_the_evidence(
    seen: Sequence[Block], supporting: Collection[str]
) -> tuple[str, str, list[str], str]:
    """The answer of the application, the request, what the scanner quoted, and all of it."""
    answers: list[str] = []
    requests: list[str] = []
    quotes: list[str] = []
    everything: list[str] = []
    for name in supporting:
        for content in _contents(b for b in seen if _label(b).endswith(f" of {name}")):
            everything += _texts([content])
            told = _texts([content.get("evidence"), content.get("quote")])
            quotes += [plain for text in told if (plain := _plain(text))]
            for one in cast("list[dict[str, object]]", content.get("items") or []):
                # Not those before the attack.
                if one.get("kind") == ExchangeKind.OBSERVED:
                    answers += _texts([one.get("responseHead"), one.get("responseBody")])
                    requests += _texts([one.get("requestHead"), one.get("requestBody")])
    # A line that the model joins to the next one is still there.
    joined = [_plain(" ".join(texts)) for texts in (answers, requests, everything)]
    return joined[0], joined[1], quotes, joined[2]


def _before_the_attack(seen: Sequence[Block], supporting: Collection[str]) -> tuple[list[str], str]:
    """What was sent, as a page may write it, and the answer to the request it started from."""
    sent: list[str] = []
    before: list[str] = []
    for content in _contents(b for b in seen for n in supporting if _label(b).endswith(f" of {n}")):
        if attack := str(content.get("attack") or ""):
            sent += [plain for form in (attack, escape(attack)) if (plain := _plain(form))]
        for one in cast("list[dict[str, object]]", content.get("items") or []):
            if one.get("kind") == ExchangeKind.ORIGINAL:
                before += _texts([one.get("responseHead"), one.get("responseBody")])
    return sent, _plain(" ".join(before))


def _is_an_echo(text: str, sent: Iterable[str], before: str) -> bool:
    """An error that quotes the attack is not one: the error was not there before."""
    return any(
        attack in text and all(part.strip() in before for part in text.split(attack))
        for attack in sent
    )


def _is_in_any(text: str, texts: Iterable[str]) -> bool:
    return any(text in one for one in texts)


def _is_beside(shown: Collection[str], topics: Iterable[str], answers: str) -> bool:
    """When the answer holds what the finding is about, the words that explain it are next to it.

    Otherwise any sentence of the page would do, such as one that tells what to think of it.
    """
    there = [
        topic
        for topic in topics
        # A status is at the top of any answer.
        if not (_too_short(topic) or is_a_status(topic)) and topic in answers
    ]
    near = [
        answers[max(0, found.start() - _AROUND) : found.end() + _AROUND]
        for topic in there
        for found in re.finditer(re.escape(topic), answers)
    ]
    return bool(near) and not any(
        _is_in_any(text, near) or any(topic in text for topic in there) for text in shown
    )


def _names_unseen(assessment: str, seen: str) -> bool:
    """Only what is written as a value, a header, a version or a status.

    To say that something is not there is not to name it: those sentences are left alone.
    """
    for sentence in _SENTENCE.split(assessment):
        if _NEGATIVE.search(sentence):
            continue
        named = _CODED.findall(sentence) + _HEADER.findall(sentence) + _VERSION.findall(sentence)
        named += [text for text in _QUOTED.findall(sentence) if _VALUE.search(text)]
        if any(
            (plain := _plain(text)) and plain not in _OURS and not _is_in(plain, seen)
            for text in named
        ):
            return True
        if any(not re.search(rf"\b{code}\b", seen) for code in _CODE.findall(sentence)):
            return True
    return False


def _is_copied(plain: str, seen: str) -> bool:
    """A quote may leave out its middle, with dots: each part has to be there."""
    return all(not _too_short(part) and part in seen for part in _parts(plain, seen))


def _parts(plain: str, seen: str) -> list[str]:
    return [plain] if plain in seen else [part.strip() for part in _DOTS.split(plain)]


def _is_in(plain: str, seen: str) -> bool:
    # A tag that the model closed by itself is a clumsy copy, not an invented detail.
    return plain in seen or ("<" in plain and _letters(plain) in _letters(seen))


def _label(block: Block) -> str:
    return block.label or block.name


def _contents(blocks: Iterable[Block]) -> list[Mapping[str, object]]:
    return [
        {"text": block.content} if isinstance(block.content, str) else block.content
        for block in blocks
    ]


def _texts(values: Iterable[object], *, names: bool = False) -> list[str]:
    """All that is written in some JSON. `names`: with those of its fields."""
    found: list[str] = []
    for value in values:
        if isinstance(value, Mapping):
            fields = cast("Mapping[str, object]", value)
            found += [*(fields if names else ()), *_texts(fields.values(), names=names)]
        elif isinstance(value, list):
            found += _texts(cast("list[object]", value), names=names)
        elif value is not None and not isinstance(value, bool):
            found.append(str(value))
    return found


def _plain(text: str) -> str:
    return " ".join(unescaped(text).casefold().split()).strip(" .…`\"'“”")


def _letters(text: str) -> str:
    return "".join(character for character in _plain(text) if character.isalnum())


def _too_short(text: str) -> bool:
    return len(_letters(text)) < _SHORTEST
