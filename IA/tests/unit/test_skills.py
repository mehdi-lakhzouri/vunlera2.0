"""The rules of the SKILL.md files and of the registry, on skills made for the tests."""

import hashlib
import json
import os
from pathlib import Path

import pytest

from app.modules.skills import registry as registry_module
from app.modules.skills.__main__ import main
from app.modules.skills.errors import SkillError, SkillErrorCode
from app.modules.skills.loader import MAX_HEADER_BYTES, MAX_INSTRUCTION_BYTES, read_skill
from app.modules.skills.registry import SkillsRegistry, scan
from app.modules.skills.schemas import SkillRef

HEADER = """\
name: demo
description: Reads a document. Use it for documents.
metadata:
  version: "1.2.0"
  category: document-analysis
  owner: vunlera
"""
BODY = "# Objective\n\nSECRET-BODY: say what the document says.\n"


def text(header: str = HEADER, body: str = BODY) -> str:
    return f"---\n{header}---\n{body}"


def add(root: Path, name: str = "demo", content: str | bytes | None = None) -> Path:
    """A skill of this name, valid unless another content is given."""
    if content is None:
        content = text(HEADER.replace("name: demo", f"name: {name}"))
    directory = root / name
    directory.mkdir()
    data = content if isinstance(content, bytes) else content.encode()
    (directory / "SKILL.md").write_bytes(data)
    return directory


def problem(directory: Path) -> str:
    with pytest.raises(SkillError) as caught:
        read_skill(directory)
    assert caught.value.code is SkillErrorCode.SKILL_INVALID
    assert directory.name in caught.value.message
    assert "SECRET" not in caught.value.message
    return caught.value.message


def code_of(call, *arguments) -> SkillErrorCode:
    with pytest.raises(SkillError) as caught:
        call(*arguments)
    return caught.value.code


def link(source: Path, target: Path) -> None:
    try:
        source.symlink_to(target, target_is_directory=target.is_dir())
    except OSError:
        pytest.skip("this system refuses to create a symbolic link")


def link_directory(source: Path, target: Path) -> None:
    if os.name == "nt":  # needs no privilege, unlike a symbolic link
        import _winapi  # noqa: PLC0415

        _winapi.CreateJunction(str(target), str(source))
    else:
        link(source, target)


def test_a_valid_skill(tmp_path):
    header = HEADER + "license: MIT\ncompatibility: Any model\n"
    skill = read_skill(add(tmp_path, content=text(header)))
    info = skill.info
    assert (info.name, info.version, info.category) == ("demo", "1.2.0", "document-analysis")
    assert (info.owner, info.description) == ("vunlera", "Reads a document. Use it for documents.")
    assert info.sha256 == hashlib.sha256(text(header).encode()).hexdigest()
    assert (info.header_bytes, info.instruction_bytes) == (len(header), len(BODY.strip()))
    assert skill.instructions == BODY.strip()
    assert "SECRET" not in repr(skill)
    assert SkillRef.model_validate(json.loads(json.dumps(info.ref.model_dump()))) == info.ref


def test_windows_and_linux_checkouts_are_the_same_skill(tmp_path):
    (tmp_path / "linux").mkdir()
    (tmp_path / "windows").mkdir()
    linux = read_skill(add(tmp_path / "linux"))
    windows = read_skill(add(tmp_path / "windows", content=text().replace("\n", "\r\n")))
    assert windows == linux


@pytest.mark.parametrize("version", ["0.0.1", "10.20.30", "1.0.0-rc.1", "1.0.0-0a.x-y"])
def test_semantic_versions(tmp_path, version):
    content = text(HEADER.replace("1.2.0", version))
    assert read_skill(add(tmp_path, content=content)).info.version == version


@pytest.mark.parametrize(
    ("old", "new", "field"),
    [
        *[
            ('"1.2.0"', version, "metadata.version")
            for version in ["1.0", "2", '"1.0"', '"01.0.0"', '"1.0.0-01"', '"1.0.0-"', '"v1.0.0"']
        ],
        ('"1.2.0"', '"1.0.0+build"', "metadata.version"),
        ("document-analysis", "Document Analysis", "metadata.category"),
        ("document-analysis", "a" * 41, "metadata.category"),
        ("owner: vunlera", 'owner: " "', "metadata.owner"),
        ("owner: vunlera", f"owner: {'a' * 81}", "metadata.owner"),
        ("owner: vunlera", "owner: vunlera\n  author: SECRET", "metadata.author"),
        ('  version: "1.2.0"\n', "", "metadata.version"),
        ("name: demo\n", "", "name"),
        ("description: Reads a document. Use it for documents.\n", "", "description"),
        ("Reads a document. Use it for documents.", '" "', "description"),
        ("Reads a document. Use it for documents.", "a" * 1025, "description"),
        ("name: demo", "name: demo\nmodel: SECRET", "model"),
        ("name: demo", "name: demo\n1: SECRET", "1"),
        ("name: demo", "name: demo\nallowed-tools: SECRET", "allowed-tools"),
        ("name: demo", f"name: demo\nlicense: {'a' * 201}", "license"),
        ("name: demo", 'name: demo\ncompatibility: ""', "compatibility"),
    ],
)
def test_a_wrong_field_is_named(tmp_path, old, new, field):
    assert old in HEADER
    message = problem(add(tmp_path, content=text(HEADER.replace(old, new))))
    assert f" {field}" in message


def test_metadata_is_required(tmp_path):
    assert "metadata: " in problem(
        add(tmp_path, content=text(HEADER.split("metadata", maxsplit=1)[0]))
    )


@pytest.mark.parametrize("name", ["Demo", "de_mo", "-demo", "demo-", "de--mo", "a" * 65, "démo"])
def test_invalid_names(tmp_path, name):
    assert " name: " in problem(add(tmp_path, name))


def test_a_skill_has_the_name_of_its_directory(tmp_path):
    add(tmp_path, "demo")
    add(tmp_path, "other", text())  # also claims to be "demo"
    assert "not that of the directory" in problem(tmp_path / "other")
    assert code_of(SkillsRegistry, tmp_path) is SkillErrorCode.SKILL_INVALID


@pytest.mark.parametrize(
    ("header", "reason"),
    [
        ("name: [SECRET\n", "not valid YAML"),
        ("name: demo\n\tSECRET: x\n", "(line 3): it is not valid YAML"),
        ("name: 2026-99-99\n", "not valid YAML"),
        ("name: " + "1:" * 300 + "1.0\n", "not valid YAML"),
        ("a: " + "[" * 1_900 + "\n", "not valid YAML"),
        ("name: demo\n--- \nname: SECRET\n", "not valid YAML"),
        (HEADER + "name: SECRET\n", "appears twice"),
        (HEADER + "  owner: SECRET\n", "(line 5): a key of this mapping appears twice"),
        ("<<: {name: SECRET}\n" + HEADER, "appears twice"),
        ("name: &SECRET demo\n", "(line 2): anchors"),
        ("name: *SECRET\n", "anchors"),
        ("name: !!python/name:SECRET x\n", "tags"),
        ("- SECRET\n", "not a mapping"),
        ("", "not a mapping"),
    ],
)
def test_the_frontmatter_is_plain_yaml(tmp_path, header, reason):
    assert reason in problem(add(tmp_path, content=text(header)))


@pytest.mark.parametrize(
    ("content", "reason"),
    [
        ("", "must start with"),
        (BODY, "must start with"),
        (b"\xef\xbb\xbf" + text().encode(), "BOM"),
        (text().encode() + b"\xff", "not UTF-8"),
        (f"---\n{HEADER}", "no closing"),
        (text(body=""), "no instructions"),
        (text(body=" \n\n"), "no instructions"),
        (text(body="Do this.\n\n```sh\nSECRET\n```\n"), "a code fence (line 11)"),
        (text(body="~~~\nSECRET\n~~~\n"), "a code fence (line 9)"),
        (text(body="Read https://SECRET.example\n"), "a URL (line 9)"),
        (text(HEADER + f"license: {'a' * MAX_HEADER_BYTES}\n"), "the frontmatter is larger"),
        (text(body="é" * (MAX_INSTRUCTION_BYTES // 2 + 1)), "the instructions are larger"),
        ("a" * 50_000, "is larger than"),
    ],
)
def test_the_file_has_limits(tmp_path, content, reason):
    assert reason in problem(add(tmp_path, content=content))


def test_the_largest_skill_is_accepted_on_windows_too(tmp_path):
    body = "a\n" * (MAX_INSTRUCTION_BYTES // 2)
    read_skill(add(tmp_path, content=text(body=body).replace("\n", "\r\n")))


def test_nothing_but_a_skill_file(tmp_path):
    directory = add(tmp_path)
    (directory / "scripts").mkdir()
    assert "remove scripts" in problem(directory)
    (directory / "SKILL.md").unlink()
    assert "SKILL.md is missing" in problem(directory)
    (directory / "scripts").rmdir()
    (directory / "SKILL.md").mkdir()
    assert "not a regular file" in problem(directory)


def test_linked_directories_are_refused(tmp_path):
    (tmp_path / "elsewhere").mkdir()
    target = add(tmp_path / "elsewhere")
    source = tmp_path / "demo"
    link_directory(source, target)
    assert "is a link" in problem(source)


def test_a_link_put_after_the_discovery_is_refused(tmp_path):
    (tmp_path / "skills").mkdir()
    directory = add(tmp_path / "skills")
    registry = SkillsRegistry(tmp_path / "skills")
    target = directory.rename(tmp_path / "demo")
    link_directory(directory, target)
    assert code_of(registry.load, "demo") is SkillErrorCode.SKILL_CHANGED


def test_linked_files_are_refused(tmp_path):
    directory = add(tmp_path)
    file = directory / "SKILL.md"
    target = file.rename(tmp_path / "elsewhere.md")
    link(file, target)
    assert "not a regular file" in problem(directory)


def test_the_registry_is_sorted_and_holds_no_instructions(tmp_path):
    for name in ("b-skill", "c-skill", "a-skill"):
        add(tmp_path, name)
    registry = SkillsRegistry(tmp_path)
    skills = registry.list_skills()
    assert [skill.name for skill in skills] == ["a-skill", "b-skill", "c-skill"]
    assert registry.get("b-skill") is skills[1]
    assert "SECRET" not in repr((vars(registry), skills))
    assert [str(item) for item in scan(tmp_path)] == [str(skill) for skill in skills]


def test_every_problem_is_reported_at_once(tmp_path):
    add(tmp_path, "good")
    add(tmp_path, "empty", "")
    (tmp_path / "stray.txt").write_text("SECRET")
    with pytest.raises(SkillError) as caught:
        SkillsRegistry(tmp_path)
    first, second = caught.value.message.splitlines()
    assert "'empty'" in first
    assert "'stray.txt': it is not a directory" in second


@pytest.mark.parametrize("root", [".", "missing"])
def test_a_registry_needs_skills(tmp_path, root):
    assert code_of(SkillsRegistry, tmp_path / root) is SkillErrorCode.SKILL_INVALID


def test_only_the_asked_skill_is_read(tmp_path, monkeypatch):
    add(tmp_path, "one")
    add(tmp_path, "two")
    registry = SkillsRegistry(tmp_path)
    read: list[str] = []

    def spy(directory: Path):
        read.append(directory.name)
        return read_skill(directory)

    monkeypatch.setattr(registry_module, "read_skill", spy)
    registry.get("one")
    registry.list_skills()
    assert read == []
    assert registry.load("two").instructions == BODY.strip()
    assert read == ["two"]


@pytest.mark.parametrize("name", ["", ".", "..", "../demo", "./demo", "demo/", "DEMO", "unknown"])
def test_only_discovered_names_are_accepted(tmp_path, name):
    add(tmp_path)
    registry = SkillsRegistry(tmp_path)
    assert code_of(registry.get, name) is SkillErrorCode.SKILL_NOT_FOUND
    assert code_of(registry.load, name) is SkillErrorCode.SKILL_NOT_FOUND


@pytest.mark.parametrize("content", [text(body="Other instructions."), "broken", None])
def test_a_skill_that_changed_on_the_disk_is_refused(tmp_path, content):
    file = add(tmp_path) / "SKILL.md"
    registry = SkillsRegistry(tmp_path)
    ref = registry.get("demo").ref
    assert registry.activate(ref) == registry.load("demo")
    if content is None:
        file.unlink()
    else:
        file.write_text(content)
    assert code_of(registry.load, "demo") is SkillErrorCode.SKILL_CHANGED
    assert code_of(registry.activate, ref) is SkillErrorCode.SKILL_CHANGED


def test_a_skill_that_cannot_be_read_again_says_why(tmp_path, monkeypatch):
    add(tmp_path)
    registry = SkillsRegistry(tmp_path)

    def fail(_file: Path) -> bytes:
        raise PermissionError("SECRET")

    monkeypatch.setattr(Path, "read_bytes", fail)
    with pytest.raises(SkillError, match=r"PermissionError") as caught:
        registry.load("demo")
    assert caught.value.code is SkillErrorCode.SKILL_CHANGED
    assert "SECRET" not in caught.value.message


@pytest.mark.parametrize("change", [{"version": "1.1.0"}, {"sha256": "0" * 64}, {"name": "gone"}])
def test_a_run_does_not_go_on_with_another_skill(tmp_path, change):
    add(tmp_path)
    registry = SkillsRegistry(tmp_path)
    old = registry.get("demo").ref.model_copy(update=change)
    assert code_of(registry.activate, old) is SkillErrorCode.SKILL_CHANGED


def test_the_working_directory_does_not_matter(tmp_path, monkeypatch):
    (tmp_path / "skills").mkdir()
    add(tmp_path / "skills")
    monkeypatch.chdir(tmp_path)
    registry = SkillsRegistry(Path("skills"))
    monkeypatch.chdir(tmp_path / "skills")
    assert registry.load("demo").info.name == "demo"
    assert registry_module.DEFINITIONS.is_absolute()


def test_the_validate_command(tmp_path, capsys):
    add(tmp_path)
    assert main(["validate"], tmp_path) == 0
    assert capsys.readouterr().out.split() == ["OK", "demo", "1.2.0"]
    add(tmp_path, "broken", "SECRET")
    assert main(["validate"], tmp_path) == 1
    first, second = capsys.readouterr().out.splitlines()
    assert first.startswith("INVALID  Skill 'broken'")
    assert second.startswith("OK")
    assert main(["validate"], tmp_path / "missing") == 1


def test_the_list_command(tmp_path, capsys):
    info = read_skill(add(tmp_path)).info
    assert main(["list"], tmp_path) == 0
    (line,) = capsys.readouterr().out.splitlines()
    assert line.split()[:3] == ["demo", "1.2.0", "document-analysis"]
    assert line.endswith(info.sha256[:12])
    assert "SECRET" not in line
    assert main(["list", "--json"], tmp_path) == 0
    (listed,) = json.loads(capsys.readouterr().out)
    assert listed["sha256"] == info.sha256
    assert 0 < listed["estimated_tokens"] < info.instruction_bytes
    add(tmp_path, "broken", "")
    assert main(["list", "--json"], tmp_path) == 1
    output = capsys.readouterr()
    assert not output.out
    assert "'broken'" in output.err
