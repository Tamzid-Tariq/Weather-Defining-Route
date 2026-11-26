"""Check the scan using synthetic data in temporary, unpublished repositories."""

import subprocess
import sys
from pathlib import Path

import pytest

from scripts import secret_scan


def git(root: Path, *args: str) -> None:
    subprocess.run(
        ["git", "-C", str(root), "-c", "core.autocrlf=false", *args],
        check=True,
        capture_output=True,
    )


@pytest.fixture
def repository(tmp_path: Path) -> Path:
    git(tmp_path, "init", "--quiet")
    (tmp_path / ".gitignore").write_text(".env\nfrontend/dist/\n")
    (tmp_path / "app.py").write_text("print('ready')\n")
    dist = tmp_path / "frontend" / "dist"
    dist.mkdir(parents=True)
    (dist / "index.html").write_text("<main>Preview</main>")
    return tmp_path


def scan(root: Path, *args: str) -> int:
    return secret_scan.main(["--root", str(root), *args])


def fake_token() -> str:
    return "SYNTHETIC_" + "x" * 40


def test_clean_untracked_repository_passes(repository: Path) -> None:
    assert scan(repository) == 0


def test_bundle_sentinel_is_rejected_without_echoing_value(
    repository: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    token = fake_token()
    (repository / "frontend/dist/app.js").write_bytes(b"\x00" + token.encode())

    assert scan(repository, "--sentinel", token) == 1
    captured = capsys.readouterr()
    report = captured.out + captured.err
    assert "SYNTHETIC_SENTINEL" in report
    assert token not in report


@pytest.mark.parametrize("staged", [False, True])
def test_source_and_index_secrets_are_both_rejected(
    repository: Path, capsys: pytest.CaptureFixture[str], staged: bool
) -> None:
    token = fake_token()
    source = repository / "app.py"
    source.write_text(f"TOMTOM_API_KEY = {token!r}\n")
    if staged:
        git(repository, "add", "--", "app.py")
        source.write_text("print('working tree is clean')\n")

    assert scan(repository) == 1
    report = capsys.readouterr().out
    assert "CREDENTIAL_LITERAL" in report
    assert token not in report


def test_ignored_env_is_not_read(
    repository: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    env = repository / ".env"
    env.write_text(f"TOMTOM_API_KEY={fake_token()}\n")
    original = Path.open

    def read(path: Path, *args: object, **kwargs: object):
        assert path != env, "The ignored environment file must not be read."
        return original(path, *args, **kwargs)

    monkeypatch.setattr(Path, "open", read)
    assert scan(repository) == 0


def test_tracked_env_is_rejected_without_reading_it(
    repository: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    env = repository / ".env"
    env.write_text("owner-configured environment\n")
    git(repository, "add", "--force", "--", ".env")
    original = Path.open

    def read(path: Path, *args: object, **kwargs: object):
        assert path != env, "Reject the filename without opening the environment file."
        return original(path, *args, **kwargs)

    monkeypatch.setattr(Path, "open", read)
    assert scan(repository) == 1


@pytest.mark.parametrize("artifact_state", ["missing", "empty"])
def test_missing_or_empty_build_fails_closed(
    tmp_path: Path, artifact_state: str
) -> None:
    git(tmp_path, "init", "--quiet")
    if artifact_state == "empty":
        (tmp_path / "frontend/dist").mkdir(parents=True)

    assert scan(tmp_path) == 1


@pytest.mark.parametrize("kind", ["github", "private_key", "provider_url"])
def test_credential_patterns_are_rejected_and_redacted(
    repository: Path, capsys: pytest.CaptureFixture[str], kind: str
) -> None:
    token = fake_token()
    content = {
        "github": "gh" + "p_" + "A" * 36,
        "private_key": "-----BEGIN " + "PRIVATE KEY-----",
        "provider_url": f"https://example.invalid/route?key={token}",
    }[kind]
    (repository / "frontend/dist/app.js").write_text(content)

    assert scan(repository) == 1
    report = capsys.readouterr().out
    assert content not in report
    assert token not in report


def test_only_exact_source_placeholders_are_permitted(repository: Path) -> None:
    (repository / ".env.example").write_text(
        "DJANGO_SECRET_KEY=replace-with-an-owner-supplied-secret\n"
    )
    assert scan(repository) == 0
    (repository / ".env.example").write_text(f"DJANGO_SECRET_KEY={fake_token()}\n")
    assert scan(repository) == 1


def test_artifact_directory_outside_repository_is_rejected(repository: Path) -> None:
    assert scan(repository, "--dist", str(repository.parent)) == 1


def test_missing_git_repository_fails_closed(tmp_path: Path) -> None:
    (tmp_path / "frontend/dist").mkdir(parents=True)
    (tmp_path / "frontend/dist/index.html").write_text("<main>Preview</main>")
    assert scan(tmp_path) == 1


def test_deleted_working_file_still_scans_index(repository: Path) -> None:
    source = repository / "app.py"
    source.write_text(f"TOMTOM_API_KEY = {fake_token()!r}\n")
    git(repository, "add", "--", "app.py")
    source.unlink()
    assert scan(repository) == 1


@pytest.mark.parametrize("newline", [b"\n", b"\r\n"])
def test_unquoted_credential_handles_both_line_endings(
    repository: Path, newline: bytes
) -> None:
    (repository / ".env.example").write_bytes(
        f"DJANGO_SECRET_KEY={fake_token()}".encode() + newline
    )
    assert scan(repository) == 1


def test_frontend_cannot_reference_private_provider_settings(repository: Path) -> None:
    path = repository / "frontend/src/api.ts"
    path.parent.mkdir()
    name = "VITE_" + "TOMTOM_API_KEY"
    path.write_text(f"export const key = import.meta.env.{name};\n")
    assert scan(repository) == 1


def test_test_signing_value_is_allowed_only_in_its_source_file(
    repository: Path,
) -> None:
    source = repository / "backend/config/settings_test.py"
    source.parent.mkdir(parents=True)
    value = "synthetic-test-signing-value-" + "never-use-in-production"
    assignment = f"SECRET_KEY = {value!r}\n"
    source.write_text(assignment)
    assert scan(repository) == 0
    (repository / "frontend/dist/app.js").write_text(assignment)
    assert scan(repository) == 1


def test_oversized_artifact_fails_closed(
    repository: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(secret_scan, "MAX_FILE_BYTES", 32)
    (repository / "frontend/dist/app.js").write_bytes(b"x" * 33)
    assert scan(repository) == 1


def test_io_error_diagnostics_do_not_echo_contents(
    repository: Path,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    token = fake_token()

    def failed_read(path: Path) -> bytes:
        raise OSError(f"Untrusted diagnostic: {token}")

    monkeypatch.setattr(secret_scan, "read_file", failed_read)
    assert scan(repository) == 1
    assert token not in capsys.readouterr().err


def test_cli_returns_nonzero_for_a_leak(repository: Path) -> None:
    token = fake_token()
    (repository / "frontend/dist/app.js").write_text(token)
    result = subprocess.run(
        [
            sys.executable,
            secret_scan.__file__,
            "--root",
            str(repository),
            "--sentinel",
            token,
        ],
        capture_output=True,
        text=True,
    )
    assert result.returncode == 1
    assert "SYNTHETIC_SENTINEL" in result.stdout
    assert token not in result.stdout + result.stderr
