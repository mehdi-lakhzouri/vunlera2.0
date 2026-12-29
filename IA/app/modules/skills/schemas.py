"""What a SKILL.md holds, and what is kept of it. Format: https://agentskills.io/specification."""

from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

# https://semver.org, without the build metadata.
_IDENTIFIER = r"(0|[1-9][0-9]*|[0-9]*[A-Za-z-][0-9A-Za-z-]*)"
_VERSION = (
    rf"^(0|[1-9][0-9]*)(\.(0|[1-9][0-9]*)){{2}}(-{_IDENTIFIER}(\.{_IDENTIFIER})*)?$"  # 1.0.0-rc.1
)
_SLUG = r"^[a-z0-9]+(-[a-z0-9]+)*$"

Name = Annotated[str, Field(max_length=64, pattern=_SLUG)]
Version = Annotated[str, Field(pattern=_VERSION)]
Category = Annotated[str, Field(max_length=40, pattern=_SLUG)]
Sha256 = Annotated[str, Field(pattern=r"^[0-9a-f]{64}$")]


def _text(max_length: int) -> StringConstraints:
    return StringConstraints(strip_whitespace=True, min_length=1, max_length=max_length)


Description = Annotated[str, _text(1024)]
Owner = Annotated[str, _text(80)]


class _Model(BaseModel):
    model_config = ConfigDict(frozen=True, extra="forbid", strict=True)


class SkillMetadata(_Model):
    """The `metadata` map. The standard leaves its keys to us, and wants strings."""

    version: Version
    category: Category
    owner: Owner


class SkillHeader(_Model):
    """The YAML frontmatter."""

    name: Name
    description: Description
    license: Annotated[str, _text(200)] | None = None
    compatibility: Annotated[str, _text(500)] | None = None
    metadata: SkillMetadata


class SkillRef(_Model):
    """What a run records, to go on with the same instructions."""

    name: Name
    version: Version
    # Of the whole file, with LF newlines.
    sha256: Sha256


class SkillInfo(_Model):
    """What is known of a skill before it is activated."""

    name: Name
    description: Description
    version: Version
    category: Category
    owner: Owner
    sha256: Sha256
    header_bytes: int
    instruction_bytes: int

    @property
    def ref(self) -> SkillRef:
        return SkillRef(name=self.name, version=self.version, sha256=self.sha256)


class Skill(_Model):
    """An activated skill. `repr` never shows the instructions."""

    info: SkillInfo
    instructions: str = Field(repr=False)
