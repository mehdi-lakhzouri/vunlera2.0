"""The public documents that Vunlera quotes. Their addresses are here, and nowhere else.

Everything is read in memory. Nothing about a project is sent.
"""

import hashlib
import io
import re
import zipfile
from collections.abc import Iterator
from dataclasses import dataclass
from typing import Final
from uuid import UUID, uuid5
from xml.etree import ElementTree

import httpx
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.integrations.github import DownloadError, Folder, get, read_folder, web_client
from app.integrations.zap.tables import ZapRule
from app.modules.knowledge.enums import KnowledgeSource, PassageKind
from app.modules.knowledge.passages import Section, split

_NAMESPACE = UUID("5f0c1d1e-6a0b-4b52-9d38-3d1f0a5f7c11")
_CC_BY_SA = "CC BY-SA 4.0"


@dataclass(frozen=True, slots=True)
class SourceInfo:
    name: str
    home_url: str
    license: str
    license_url: str
    # What the licence asks to show.
    notice: str


SOURCES: Final = {
    KnowledgeSource.CHEAT_SHEETS: SourceInfo(
        "OWASP Cheat Sheet Series",
        "https://cheatsheetseries.owasp.org/",
        _CC_BY_SA,
        "https://creativecommons.org/licenses/by-sa/4.0/",
        "By the OWASP Cheat Sheet Series team. Extracts, without their images and links.",
    ),
    KnowledgeSource.CWE: SourceInfo(
        "MITRE CWE",
        "https://cwe.mitre.org/",
        "CWE Terms of Use",
        "https://cwe.mitre.org/about/termsofuse.html",
        "Copyright © 2006-2026, The MITRE Corporation. CWE is a trademark of The MITRE"
        " Corporation. Extracts.",
    ),
    KnowledgeSource.TOP_10: SourceInfo(
        "OWASP Top 10:2025",
        "https://top10.owasp.org/2025/",
        _CC_BY_SA,
        "https://creativecommons.org/licenses/by-sa/4.0/",
        "By the OWASP Top 10 team. Extracts, without their images and links.",
    ),
    KnowledgeSource.API_TOP_10: SourceInfo(
        "OWASP API Security Top 10 2023",
        "https://api-security.owasp.org/editions/2023/en/0x00-header/",
        _CC_BY_SA,
        "https://creativecommons.org/licenses/by-sa/4.0/",
        "By the OWASP API Security Project team. Extracts, without their images and links.",
    ),
    KnowledgeSource.ZAP_ALERTS: SourceInfo(
        "ZAP Alert Reference",
        "https://www.zaproxy.org/docs/alerts/",
        "MIT",
        "https://github.com/zaproxy/zaproxy-website/blob/main/LICENSE",
        "By the ZAP team. Read from the catalog of rules of Vunlera.",
    ),
}


@dataclass(frozen=True, slots=True)
class Passage:
    source: KnowledgeSource
    kind: PassageKind
    title: str
    headings: tuple[str, ...]
    content: str
    url: str
    # CWE-89, A05:2025, API7:2023, ZAP-40018.
    refs: tuple[str, ...] = ()
    # The weaknesses that this one is a case of.
    broader: tuple[str, ...] = ()
    # The addresses of the documents that it names as its references.
    cites: tuple[str, ...] = ()

    @property
    def document(self) -> str:
        """The address of the whole document."""
        return self.url.partition("#")[0]

    @property
    def text(self) -> str:
        """What the search reads: a passage alone does not say what it is about."""
        return "\n".join((" > ".join((self.title, *self.headings)), "", self.content))

    @property
    def sha256(self) -> str:
        return hashlib.sha256(self.text.encode()).hexdigest()

    @property
    def id(self) -> UUID:
        """The same passage keeps its identifier from one version to the next."""
        return uuid5(_NAMESPACE, f"{self.url}\n{self.sha256}")


@dataclass(frozen=True, slots=True)
class Reading:
    version: str
    passages: list[Passage]


_SKIPPED = re.compile(
    r"(?:Additional |External |Further |OWASP |Related )?"
    r"(?:references?|resources|reading|articles?|links)(?: and .*)?"
    r"|External|OWASP|Score table\.?|List of Mapped CWEs\.?|Mapping to OWASP projects"
    r"|Acknowledge?ments?|Authors?(?: and .*)?|Table of Contents"
    r"|(?:Document )?(?:Revision|Version) History",
    re.I,
)
# They show a flaw. The rest of a cheat sheet is about how to avoid it.
_FLAW = re.compile(r"Examples? of .*|(?:Example|Vulnerability): .*", re.I)
_CWE = re.compile(r"\bCWE-(\d{1,5})\b|cwe\.mitre\.org/data/definitions/(\d{1,5})\.html")
_MAX_FILE_BYTES = 500_000


def _cwes(text: str) -> tuple[str, ...]:
    return tuple(dict.fromkeys(f"CWE-{one or other}" for one, other in _CWE.findall(text)))


def _anchor(heading: str) -> str:
    """As MkDocs names it. A wrong one still opens the page."""
    return re.sub(r"[-\s]+", "-", re.sub(r"[^\w\s-]", "", heading).strip().lower())


def _decoded(name: str, content: bytes) -> tuple[str, str]:
    """The title of the document, and all of it."""
    try:
        text = content.decode()
    except UnicodeDecodeError:
        raise DownloadError(f"{name} cannot be read.") from None
    title = re.search(r"^#\s+(.+?)\s*(?:!\[.*)?$", text, re.M)
    if title is None:
        raise DownloadError(f"{name} has no title.")
    return title[1].strip(), text


async def _cheat_sheets(http: httpx.AsyncClient) -> Reading:
    folder = Folder.of("OWASP/CheatSheetSeries", "master", "cheatsheets")
    read = await read_folder(http, folder, _guides, _MAX_FILE_BYTES)
    passages: list[Passage] = []
    for name, content in read.files.items():
        title, text = _decoded(name, content)
        if title.startswith("DEPRECATED"):
            continue  # It only names the one that replaces it.
        url = f"https://cheatsheetseries.owasp.org/cheatsheets/{name.removesuffix('.md')}.html"
        for section in split(text, _SKIPPED):
            anchor = f"#{_anchor(section.headings[-1])}" if section.headings else ""
            shows = any(_FLAW.fullmatch(heading) for heading in section.headings)
            passages.append(
                Passage(
                    KnowledgeSource.CHEAT_SHEETS,
                    PassageKind.WEAKNESS if shows else PassageKind.FIX,
                    title,
                    section.headings,
                    section.content,
                    url + anchor,
                    _cwes(section.content),
                )
            )
    return Reading(read.version, passages)


def _guides(files: list[str]) -> list[str]:
    # A list of attacks, not a guide. Antivirus programs take it for one.
    return [f for f in files if f.endswith(".md") and f != "XSS_Filter_Evasion_Cheat_Sheet.md"]


async def _top_10(http: httpx.AsyncClient) -> Reading:
    return await _risks(
        http,
        KnowledgeSource.TOP_10,
        Folder.of("OWASP/Top10", "master", "2025/docs/en"),
        re.compile(r"A\d\d_2025-.+\.md"),
        "https://top10.owasp.org/2025/",
    )


async def _api_top_10(http: httpx.AsyncClient) -> Reading:
    return await _risks(
        http,
        KnowledgeSource.API_TOP_10,
        Folder.of("OWASP/API-Security", "master", "editions/2023/en"),
        re.compile(r"0xa[0-9a]-.+\.md"),
        "https://api-security.owasp.org/editions/2023/en/",
    )


async def _risks(
    http: httpx.AsyncClient,
    source: KnowledgeSource,
    folder: Folder,
    names: re.Pattern[str],
    site: str,
) -> Reading:
    """One document for each risk. It lists the weaknesses that it covers."""
    read = await read_folder(
        http, folder, lambda files: filter(names.fullmatch, files), _MAX_FILE_BYTES
    )
    passages: list[Passage] = []
    for name, content in read.files.items():
        title, text = _decoded(name, content)
        refs = (title.split(maxsplit=1)[0], *_cwes(text))
        # What says best what the risk is comes first.
        for section in sorted(split(text, _SKIPPED), key=lambda s: not _describes(s)):
            prevents = any("prevent" in heading.lower() for heading in section.headings)
            passages.append(
                Passage(
                    source,
                    PassageKind.FIX if prevents else PassageKind.RISK,
                    title,
                    section.headings,
                    section.content,
                    f"{site}{name.removesuffix('.md')}/",
                    refs,
                )
            )
    return Reading(read.version, passages)


def _describes(section: Section) -> bool:
    heading = section.headings[0].lower() if section.headings else ""
    return heading.startswith("description") or heading.endswith("vulnerable?")


_CWE_URL = "https://cwe.mitre.org/data/xml/cwec_latest.xml.zip"
_MAX_ARCHIVE_BYTES = 20 * 1_048_576
_MAX_CATALOG_BYTES = 100 * 1_048_576


async def _weaknesses(http: httpx.AsyncClient) -> Reading:
    archive = await get(http, _CWE_URL, _MAX_ARCHIVE_BYTES)
    try:
        with zipfile.ZipFile(io.BytesIO(archive)) as files, files.open(files.namelist()[0]) as file:
            # Whatever size the archive announces.
            catalog = file.read(_MAX_CATALOG_BYTES + 1)
        if len(catalog) > _MAX_CATALOG_BYTES or b"<!DOCTYPE" in catalog or b"<!ENTITY" in catalog:
            raise ValueError
        root = ElementTree.fromstring(catalog)  # noqa: S314 - no entity can be declared.
        version = root.attrib["Version"]
    except (ValueError, KeyError, IndexError, zipfile.BadZipFile, ElementTree.ParseError):
        raise DownloadError("The catalog of MITRE is not in the expected format.") from None
    space = root.tag.partition("}")[0] + "}"
    passages = [
        passage
        for weakness in root.iter(f"{space}Weakness")
        if weakness.get("Status") != "Deprecated"
        for passage in _weakness(weakness, space)
    ]
    return Reading(version, passages)


def _words(element: ElementTree.Element | None) -> str:
    """Its paragraphs, without the numbers of the bibliography."""
    if element is None:
        return ""
    # An element of XHTML starts a paragraph, or an item of a list.
    parts: list[str] = []
    for inner in element.iter():
        name = inner.tag.rpartition("}")[2]
        if inner is not element and name in {"p", "li", "div"}:
            parts.append("\n\n- " if name == "li" else "\n\n")
        parts.append(re.sub(r"\s+", " ", inner.text or ""))
        if inner is not element:
            parts.append(re.sub(r"\s+", " ", inner.tail or ""))
    text = re.sub(r"\s*\[REF-\d+\]", "", "".join(parts))
    return re.sub(r" *\n+ *(\n) *", r"\n\1", text).strip()


def _weakness(weakness: ElementTree.Element, space: str) -> Iterator[Passage]:
    reference = f"CWE-{weakness.attrib['ID']}"
    title = f"{reference}: {weakness.attrib['Name']}"

    def of(path: str) -> list[ElementTree.Element]:
        return weakness.findall("/".join(f"{space}{name}" for name in path.split("/")))

    about = [_words(e) for name in ("Description", "Extended_Description") for e in of(name)]
    notes = [_words(note) for note in of("Common_Consequences/Consequence/Note")]
    fixes: list[str] = []
    for mitigation in of("Potential_Mitigations/Mitigation"):
        phases = ", ".join(_words(phase) for phase in mitigation.findall(f"{space}Phase"))
        advice = _words(mitigation.find(f"{space}Description"))
        if advice:
            fixes.append(f"{phases}: {advice}" if phases else advice)
    document = "\n\n".join(
        (
            f"# {title}",
            "## Description",
            *about,
            "## Consequences",
            *notes,
            "## Potential mitigations",
            *fixes,
        )
    )
    broader = {
        f"CWE-{related.attrib['CWE_ID']}"
        for related in of("Related_Weaknesses/Related_Weakness")
        if related.get("Nature") == "ChildOf"
    }
    for section in split(document, _SKIPPED):
        fixing = section.headings == ("Potential mitigations",)
        yield Passage(
            KnowledgeSource.CWE,
            PassageKind.FIX if fixing else PassageKind.WEAKNESS,
            title,
            section.headings,
            section.content,
            f"https://cwe.mitre.org/data/definitions/{weakness.attrib['ID']}.html",
            (reference,),
            tuple(sorted(broader)),
        )


async def read_alerts(session: AsyncSession) -> Reading:
    """Already in the database, thanks to the synchronization of the rules."""
    rules = list(
        await session.scalars(
            select(ZapRule)
            .where(ZapRule.unavailable_at.is_(None), ZapRule.documentation_url.is_not(None))
            .order_by(ZapRule.alert_ref)
        )
    )
    versions = {rule.documentation_version for rule in rules}
    return Reading(max((v for v in versions if v), default=""), [_alert(rule) for rule in rules])


def _alert(rule: ZapRule) -> Passage:
    return Passage(
        KnowledgeSource.ZAP_ALERTS,
        PassageKind.ALERT,
        rule.name,
        (),
        "\n\n".join(text for text in (rule.description, rule.solution) if text) or rule.name,
        rule.documentation_url or "",
        (f"ZAP-{rule.alert_ref}", *([f"CWE-{rule.cwe_id}"] if rule.cwe_id else [])),
        cites=tuple(dict.fromkeys(url.partition("#")[0] for url in rule.reference_urls)),
    )


async def download() -> dict[KnowledgeSource, Reading]:
    """Everything or an error."""
    async with web_client("security-documentation") as http:
        return {
            KnowledgeSource.CHEAT_SHEETS: await _cheat_sheets(http),
            KnowledgeSource.CWE: await _weaknesses(http),
            KnowledgeSource.TOP_10: await _top_10(http),
            KnowledgeSource.API_TOP_10: await _api_top_10(http),
        }
