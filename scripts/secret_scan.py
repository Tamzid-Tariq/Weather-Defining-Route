"""Fail closed on credential patterns in build assets, source and Git index.

Matched values are never printed. Ignored environment files are never opened.
This is a targeted credential/sentinel check, not a general secret detector.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import subprocess
import sys
from dataclasses import dataclass
from pathlib import Path

MAX_FILE_BYTES = 10 * 1024 * 1024
KEY_NAME = rb"(?:TOMTOM_API_KEY|DJANGO_SECRET_KEY|SECRET_KEY|API_KEY|ACCESS_TOKEN)"
QUOTED_CREDENTIAL = re.compile(
    rb"\b" + KEY_NAME + rb"\b[\"']?\s*[:=]\s*[\"']([A-Za-z0-9_./+=-]{16,})[\"']",
    re.IGNORECASE,
)
ENV_CREDENTIAL = re.compile(
    rb"^[ \t]*(?:export[ \t]+)?"
    + KEY_NAME
    + rb"[ \t]*=[ \t]*([A-Za-z0-9_./+=-]{16,})[ \t\r]*$",
    re.IGNORECASE | re.MULTILINE,
)
PATTERNS = (
    ("CREDENTIAL_LITERAL", QUOTED_CREDENTIAL),
    ("CREDENTIAL_LITERAL", ENV_CREDENTIAL),
    (
        "PROVIDER_KEY_IN_URL",
        re.compile(
            rb"[?&](?:key|api_key|apikey|access_token)=[A-Za-z0-9_./%+=-]{16,}",
            re.IGNORECASE,
        ),
    ),
    (
        "PRIVATE_KEY",
        re.compile(rb"-----BEGIN (?:(?:RSA|EC|OPENSSH|DSA) )?PRIVATE KEY-----"),
    ),
    (
        "GITHUB_TOKEN",
        re.compile(rb"\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{22,})"),
    ),
    ("AWS_ACCESS_KEY", re.compile(rb"\b(?:AKIA|ASIA)[A-Z0-9]{16}\b")),
    ("BEARER_TOKEN", re.compile(rb"\bBearer [A-Za-z0-9_./+=-]{20,}")),
)
CLIENT_PRIVATE_REFERENCE = re.compile(
    rb"\b(?:VITE_)?(?:TOMTOM_API_KEY|DJANGO_SECRET_KEY)\b"
)
SOURCE_PLACEHOLDERS = {
    ".env.example": {b"replace-with-an-owner-supplied-secret"},
    "backend/config/settings_test.py": {
        b"synthetic-test-signing-value-never-use-in-production"
    },
}


class ScanError(Exception):
    """An input could not be verified; the scan must not report success."""


@dataclass(frozen=True, order=True)
class Finding:
    path: str
    line: int
    rule: str
    origin: str


def scan_bytes(
    data: bytes, path: str, origin: str, sentinel: bytes | None
) -> list[Finding]:
    findings: list[Finding] = []
    for rule, pattern in PATTERNS:
        for match in pattern.finditer(data):
            if (
                origin != "bundle"
                and rule == "CREDENTIAL_LITERAL"
                and match.group(1) in SOURCE_PLACEHOLDERS.get(path, set())
            ):
                continue
            findings.append(
                Finding(path, data.count(b"\n", 0, match.start()) + 1, rule, origin)
            )
    if sentinel and sentinel in data:
        findings.append(
            Finding(
                path,
                data.count(b"\n", 0, data.index(sentinel)) + 1,
                "SYNTHETIC_SENTINEL",
                origin,
            )
        )
    if path.startswith("frontend/"):
        for match in CLIENT_PRIVATE_REFERENCE.finditer(data):
            findings.append(
                Finding(
                    path,
                    data.count(b"\n", 0, match.start()) + 1,
                    "CLIENT_PRIVATE_KEY_REFERENCE",
                    origin,
                )
            )
    return findings


def secret_filename(path: str) -> bool:
    name = Path(path).name
    return (
        (name == ".env" or name.startswith(".env.")) and name != ".env.example"
    ) or Path(path).suffix.lower() in {".pem", ".key", ".p12", ".pfx"}


def within_root(path: Path, root: Path) -> Path:
    if not path.resolve().is_relative_to(root):
        raise ScanError("An input path resolves outside the repository.")
    return path


def read_file(path: Path) -> bytes:
    with path.open("rb") as stream:
        data = stream.read(MAX_FILE_BYTES + 1)
    if len(data) > MAX_FILE_BYTES:
        raise ScanError("An input exceeds the 10 MiB scan limit.")
    return data


def git_output(root: Path, *args: str) -> bytes:
    try:
        return subprocess.run(
            ["git", "-C", str(root), *args],
            check=True,
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
            timeout=30,
        ).stdout
    except (OSError, subprocess.CalledProcessError, subprocess.TimeoutExpired):
        raise ScanError("Git could not enumerate the repository.") from None


def read_index_blob(root: Path, object_id: str) -> bytes:
    process = subprocess.Popen(
        ["git", "-C", str(root), "cat-file", "blob", object_id],
        stdout=subprocess.PIPE,
        stderr=subprocess.DEVNULL,
    )
    try:
        assert process.stdout is not None
        data = process.stdout.read(MAX_FILE_BYTES + 1)
        if len(data) > MAX_FILE_BYTES:
            raise ScanError("An index blob exceeds the 10 MiB scan limit.")
        if process.wait(timeout=30) != 0:
            raise ScanError("A Git index blob could not be read.")
        return data
    finally:
        if process.poll() is None:
            process.kill()
            process.wait()
        if process.stdout is not None:
            process.stdout.close()


def git_blob_id(data: bytes, expected: str) -> str:
    algorithm = {40: "sha1", 64: "sha256"}.get(len(expected))
    if algorithm is None:
        raise ScanError("Unsupported Git object format.")
    digest = hashlib.new(algorithm, usedforsecurity=False)
    digest.update(b"blob " + str(len(data)).encode("ascii") + b"\0" + data)
    return digest.hexdigest()


def scan_sources(root: Path, sentinel: bytes | None) -> tuple[list[Finding], int]:
    git_root = Path(
        os.fsdecode(git_output(root, "rev-parse", "--show-toplevel").rstrip(b"\r\n"))
    )
    if git_root.resolve() != root:
        raise ScanError("The scan root must be the repository root.")
    names = {
        os.fsdecode(name)
        for name in git_output(
            root, "ls-files", "--cached", "--others", "--exclude-standard", "-z"
        ).split(b"\0")
        if name
    }
    index: dict[str, tuple[str, str]] = {}
    for record in git_output(root, "ls-files", "--stage", "-z").split(b"\0"):
        if not record:
            continue
        header, name = record.split(b"\t", 1)
        mode, object_id, stage = header.decode("ascii").split()
        if stage != "0":
            raise ScanError("An unmerged index cannot be verified.")
        index[os.fsdecode(name)] = (mode, object_id)
    findings: list[Finding] = []
    worktree_hashes: dict[str, str] = {}
    count = 0
    for name in sorted(names):
        path = within_root(root / name, root)
        if secret_filename(name):
            findings.append(Finding(name, 1, "SECRET_FILE_IN_SOURCE", "source"))
            continue
        if path.is_symlink():
            findings.append(Finding(name, 1, "SYMLINK_NOT_SCANNED", "source"))
            continue
        if not path.exists():
            continue  # The index version is still checked below.
        if not path.is_file():
            raise ScanError("A source entry is not a regular file.")
        data = read_file(path)
        count += 1
        findings.extend(scan_bytes(data, name, "source", sentinel))
        if name in index:
            worktree_hashes[name] = git_blob_id(data, index[name][1])
    for name, (mode, object_id) in sorted(index.items()):
        if secret_filename(name):
            findings.append(Finding(name, 1, "SECRET_FILE_IN_SOURCE", "index"))
        elif mode not in {"100644", "100755"}:
            findings.append(Finding(name, 1, "UNSUPPORTED_INDEX_ENTRY", "index"))
        elif worktree_hashes.get(name) != object_id:
            data = read_index_blob(root, object_id)
            count += 1
            findings.extend(scan_bytes(data, name, "index", sentinel))
    return findings, count


def scan_bundle(
    root: Path, dist: Path, sentinel: bytes | None
) -> tuple[list[Finding], int]:
    within_root(dist, root)
    if dist.is_symlink() or not dist.is_dir():
        raise ScanError("Build output is missing or is not a regular directory.")
    findings: list[Finding] = []
    count = 0
    for path in sorted(dist.rglob("*")):
        within_root(path, root)
        name = path.relative_to(root).as_posix()
        if path.is_symlink():
            findings.append(Finding(name, 1, "SYMLINK_NOT_SCANNED", "bundle"))
        elif path.is_file():
            count += 1
            findings.extend(scan_bytes(read_file(path), name, "bundle", sentinel))
    if not count:
        raise ScanError("Build output is empty.")
    return findings, count


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--root", type=Path, default=Path(__file__).resolve().parents[1]
    )
    parser.add_argument("--dist", type=Path, help="Defaults to <root>/frontend/dist.")
    parser.add_argument(
        "--sentinel", help="Synthetic build value only; never pass a real key."
    )
    args = parser.parse_args(argv)
    root = args.root.resolve()
    dist = args.dist if args.dist is not None else root / "frontend" / "dist"
    if not dist.is_absolute():
        dist = root / dist
    sentinel = args.sentinel.encode("utf-8") if args.sentinel else None
    try:
        bundle, bundle_count = scan_bundle(root, dist, sentinel)
        source, source_count = scan_sources(root, sentinel)
        findings = sorted(set(bundle + source))
    except (OSError, ValueError, ScanError, subprocess.TimeoutExpired):
        print(
            "Secret scan failed: repository or build inputs could not be verified.",
            file=sys.stderr,
        )
        return 1
    if findings:
        for finding in findings:
            print(
                f"{json.dumps(finding.path)}:{finding.line}: {finding.rule} ({finding.origin})"
            )
        print(
            f"Secret scan rejected {len(findings)} finding(s); matched values are redacted."
        )
        return 1
    print(
        f"Secret scan passed: {source_count} source/index and {bundle_count} build file(s)."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
