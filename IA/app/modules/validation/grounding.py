"""Does what the model wrote come from what it read?

It compares words, right after the answer and with the very blocks that the model had. What they
mean is for the model, then for a person. The state only keeps the result: never the words.
"""

import re
from collections.abc import Collection, Iterable, Mapping, Sequence
from html import escape
from typing import cast

from app.modules.context.contracts import Block
from app.modules.findings.enums import ExchangeKind
from app.modules.validation.enums import Source, Verdict
from app.modules.validation.schemas import MAX_EXCERPT, Decision, Grounds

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
_QUOTE_OF = f"{Source.EVIDENCE} of "
_OURS = frozenset(name.casefold() for name in (*Verdict, *Source))


def unescaped(text: str) -> str:
    """The text itself, when the model copied it as JSON writes it."""
    for written, meant in _ESCAPES.items():
        text = text.replace(written, meant)
    return text


def is_a_status(text: str) -> bool:
    """`HTTP/1.1 500 Internal Server Error` tells that something failed, and not what."""
    return _STATUS.fullmatch(_plain(text)) is not None


def tidied(answer: Decision, blocks: Sequence[Block], left_out: Collection[str]) -> Decision:
    """What a small model means, when it does not write it as it was asked.

    - It copies the right words, and forgets to cite the evidence that holds them.
    - It writes that an evidence contradicts, when it contradicts the finding: for a false
      positive, that supports the verdict.
    - It writes `E1` for what the scanner quoted in E1.
    - It corrects the markup that it copies: with the same letters and digits, the quote takes the
      place of its copy. What a person reads is always the evidence.
    """
    seen = [block for block in blocks if _label(block) not in left_out]
    told = {
        label.removeprefix(_QUOTE_OF): content.get("evidence")
        for block in seen
        if (label := _label(block)).startswith(_QUOTE_OF)
        for content in _contents([block])
    }
    against = answer.contradicting
    supporting = answer.supporting or [
        name for name in told if name not in against and _holds(name, answer.excerpts, seen)
    ]
    if answer.verdict is Verdict.FALSE_POSITIVE and not supporting:
        supporting = [name for name in against if _holds(name, answer.excerpts, seen)]
        against = [name for name in against if name not in supporting]
    quotes = {name: str(told[name])[:MAX_EXCERPT] for name in supporting if told.get(name)}
    same = {_letters(quote): quote for quote in quotes.values() if not _too_short(quote)}
    excerpts = [
        quotes.get(text.strip()) or same.get(_letters(text)) or text for text in answer.excerpts
    ]
    return answer.model_copy(
        update={"excerpts": excerpts, "supporting": supporting, "contradicting": against}
    )


def _holds(name: str, excerpts: Sequence[str], seen: Sequence[Block]) -> bool:
    """All of the words are in this evidence, or it is the one that they name."""
    *_, everything = _of_the_evidence(seen, [name])
    copied = [text for text in excerpts if text.strip()]
    return bool(copied) and all(
        text.strip() == name or _is_copied(_plain(text), everything) for text in copied
    )


def ground(answer: Decision, blocks: Sequence[Block], left_out: Collection[str]) -> Grounds:
    """`blocks`: all that was read. Those of `left_out` were not in front of the model."""
    seen = [block for block in blocks if _label(block) not in left_out]
    excerpts = [plain for text in answer.excerpts if (plain := _plain(text))]
    answers, quotes, everything = _of_the_evidence(seen, answer.supporting)
    telling = [text for text in excerpts if not is_a_status(text)]
    shown = [text for text in telling if text in answers]
    sent, before = _before_the_attack(seen, answer.supporting)
    return Grounds(
        given=bool(excerpts),
        missing=not all(_is_copied(text, everything) for text in excerpts),
        in_answer=bool(shown),
        in_quote=any(text in quotes for text in telling),
        echo=bool(shown) and all(_is_an_echo(text, sent, before) for text in shown),
        unseen=_names_unseen(
            answer.assessment, _plain(" ".join(_texts(_contents(seen), names=True)))
        ),
    )


def _of_the_evidence(seen: Sequence[Block], supporting: Collection[str]) -> tuple[str, str, str]:
    """What the application answered, what the scanner quoted, and all the rest with them."""
    answers: list[str] = []
    quotes: list[str] = []
    everything: list[str] = []
    for name in supporting:
        for content in _contents(b for b in seen if _label(b).endswith(f" of {name}")):
            everything += _texts([content])
            quotes += _texts([content.get("evidence"), content.get("quote")])
            exchanges = cast("list[dict[str, object]]", content.get("items") or [])
            answers += [
                text
                for one in exchanges
                # Not the answer to the request before the attack.
                if one.get("kind") == ExchangeKind.OBSERVED
                for text in _texts([one.get("responseHead"), one.get("responseBody")])
            ]
    # A line that the model joins to the next one is still there.
    joined = (_plain(" ".join(texts)) for texts in (answers, quotes, everything))
    return cast("tuple[str, str, str]", tuple(joined))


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
    parts = [plain] if plain in seen else [part.strip() for part in _DOTS.split(plain)]
    return all(not _too_short(part) and part in seen for part in parts)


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
