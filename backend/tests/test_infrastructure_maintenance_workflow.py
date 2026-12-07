from __future__ import annotations

import json
import os
import subprocess
import sys
from pathlib import Path

import pytest

sys.path.append(str(Path(__file__).resolve().parents[1] / "scripts"))

from maintenance_branch import (
    AUTOMATION_AUTHOR,
    AUTOMATION_COMMIT_SUBJECT,
    AUTOMATION_EMAIL,
    MaintenanceConflictError,
    apply_candidates,
)


WORKSPACE = Path(__file__).resolve().parents[2]
WORKFLOW_PATH = WORKSPACE / ".github" / "workflows" / "infrastructure-guard-freshness.yml"
DATA_RELATIVE_DIR = "backend/app/services/infrastructure/data"
SNAPSHOT_NAME = "cloudflare_ranges.json"
SNAPSHOT_PATH = f"{DATA_RELATIVE_DIR}/{SNAPSHOT_NAME}"
BRANCH_NAME = "infra-guard-snapshot-refresh"


def _git(repo: Path, *args: str, check: bool = True) -> subprocess.CompletedProcess:
    result = subprocess.run(
        ["git", "-C", str(repo), *args],
        capture_output=True,
        text=True,
        encoding="utf-8",
    )
    if check and result.returncode:
        raise AssertionError(result.stderr)
    return result


def _write_snapshot(repo: Path, contents: bytes) -> None:
    path = repo / SNAPSHOT_PATH
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(contents)


def _init_repo(tmp_path: Path) -> tuple[Path, bytes]:
    repo = tmp_path / "repo"
    repo.mkdir()
    _git(repo, "init", "-b", "main")
    _git(repo, "config", "user.name", "Test User")
    _git(repo, "config", "user.email", "test@example.invalid")
    _git(repo, "config", "core.autocrlf", "false")
    main_snapshot = b'{"provider":"Cloudflare","cidrs":["192.0.2.0/24"]}\n'
    _write_snapshot(repo, main_snapshot)
    _git(repo, "add", SNAPSHOT_PATH)
    _git(repo, "commit", "-m", "seed main snapshot")
    return repo, main_snapshot


def _create_automation_candidate(repo: Path, candidate: bytes) -> None:
    _git(repo, "switch", "-c", BRANCH_NAME)
    _git(repo, "config", "user.name", AUTOMATION_AUTHOR)
    _git(repo, "config", "user.email", AUTOMATION_EMAIL)
    _write_snapshot(repo, candidate)
    _git(repo, "add", SNAPSHOT_PATH)
    _git(repo, "commit", "-m", AUTOMATION_COMMIT_SUBJECT)
    _git(repo, "switch", "main")
    _git(repo, "config", "user.name", "Test User")
    _git(repo, "config", "user.email", "test@example.invalid")


def _candidate_dir(tmp_path: Path, snapshot: bytes) -> Path:
    candidate_dir = tmp_path / "candidates"
    candidate_dir.mkdir()
    (candidate_dir / SNAPSHOT_NAME).write_bytes(snapshot)
    return candidate_dir


def _add_maintenance_worktree(repo: Path, tmp_path: Path) -> Path:
    worktree = tmp_path / "maintenance"
    _git(repo, "worktree", "add", "--detach", str(worktree), BRANCH_NAME)
    return worktree


def test_real_git_worktree_preserves_dirty_candidates_and_updates_existing_branch(tmp_path):
    repo, main_snapshot = _init_repo(tmp_path)
    old_candidate = b'{"provider":"Cloudflare","cidrs":["198.51.100.0/24"]}\n'
    new_candidate = b'{"provider":"Cloudflare","cidrs":["203.0.113.0/24"]}\n'
    _create_automation_candidate(repo, old_candidate)

    _write_snapshot(repo, new_candidate)
    candidate_dir = _candidate_dir(tmp_path, new_candidate)

    original_switch = _git(repo, "switch", BRANCH_NAME, check=False)
    assert original_switch.returncode != 0
    assert "would be overwritten" in original_switch.stderr
    assert (repo / SNAPSHOT_PATH).read_bytes() == new_candidate

    worktree = _add_maintenance_worktree(repo, tmp_path)
    actions = apply_candidates(
        worktree,
        candidate_dir=candidate_dir,
        branch_dir=worktree / DATA_RELATIVE_DIR,
        base_revision="main",
        data_relative_dir=DATA_RELATIVE_DIR,
    )

    assert actions == {SNAPSHOT_NAME: "update"}
    assert (worktree / SNAPSHOT_PATH).read_bytes() == new_candidate
    assert (repo / SNAPSHOT_PATH).read_bytes() == new_candidate
    assert _git(repo, "branch", "--show-current").stdout.strip() == "main"
    assert _git(repo, "status", "--short").stdout.strip() == f"M {SNAPSHOT_PATH}"

    _git(worktree, "config", "user.name", AUTOMATION_AUTHOR)
    _git(worktree, "config", "user.email", AUTOMATION_EMAIL)
    _git(worktree, "add", SNAPSHOT_PATH)
    _git(worktree, "commit", "-m", AUTOMATION_COMMIT_SUBJECT)
    assert _git(worktree, "show", f"HEAD:{SNAPSHOT_PATH}").stdout.encode() == new_candidate
    _git(repo, "worktree", "remove", str(worktree))
    assert _git(repo, "show", f"main:{SNAPSHOT_PATH}").stdout.encode() == main_snapshot


def test_advanced_main_reconciles_obsolete_automation_candidate_to_main(tmp_path):
    repo, _ = _init_repo(tmp_path)
    old_candidate = b'{"provider":"Cloudflare","cidrs":["198.51.100.0/24"]}\n'
    advanced_main = b'{"provider":"Cloudflare","cidrs":["203.0.113.0/24"]}\n'
    _create_automation_candidate(repo, old_candidate)
    _write_snapshot(repo, advanced_main)
    _git(repo, "add", SNAPSHOT_PATH)
    _git(repo, "commit", "-m", "advance main snapshot")

    worktree = _add_maintenance_worktree(repo, tmp_path)
    actions = apply_candidates(
        worktree,
        candidate_dir=_candidate_dir(tmp_path, advanced_main),
        branch_dir=worktree / DATA_RELATIVE_DIR,
        base_revision="main",
        data_relative_dir=DATA_RELATIVE_DIR,
    )

    assert actions == {SNAPSHOT_NAME: "reconcile_to_main"}
    assert (worktree / SNAPSHOT_PATH).read_bytes() == advanced_main
    assert _git(worktree, "diff", "--quiet", "main", "--", SNAPSHOT_PATH).returncode == 0


def test_failed_provider_keeps_prior_candidate_only_if_main_snapshot_is_unchanged(tmp_path):
    repo, main_snapshot = _init_repo(tmp_path)
    previous_candidate = b'{"provider":"Cloudflare","cidrs":["198.51.100.0/24"]}\n'
    _create_automation_candidate(repo, previous_candidate)
    (repo / "README.txt").write_text("main advanced outside snapshot data\n", encoding="utf-8")
    _git(repo, "add", "README.txt")
    _git(repo, "commit", "-m", "unrelated main change")

    worktree = _add_maintenance_worktree(repo, tmp_path)
    actions = apply_candidates(
        worktree,
        candidate_dir=_candidate_dir(tmp_path, main_snapshot),
        branch_dir=worktree / DATA_RELATIVE_DIR,
        base_revision="main",
        data_relative_dir=DATA_RELATIVE_DIR,
        failed_providers={"cloudflare"},
    )

    assert actions == {SNAPSHOT_NAME: "preserve_failed_candidate"}
    assert (worktree / SNAPSHOT_PATH).read_bytes() == previous_candidate


def test_failed_provider_does_not_preserve_candidate_after_main_snapshot_advances(tmp_path):
    repo, _ = _init_repo(tmp_path)
    previous_candidate = b'{"provider":"Cloudflare","cidrs":["198.51.100.0/24"]}\n'
    advanced_main = b'{"provider":"Cloudflare","cidrs":["203.0.113.0/24"]}\n'
    _create_automation_candidate(repo, previous_candidate)
    _write_snapshot(repo, advanced_main)
    _git(repo, "add", SNAPSHOT_PATH)
    _git(repo, "commit", "-m", "advance main snapshot")

    worktree = _add_maintenance_worktree(repo, tmp_path)
    actions = apply_candidates(
        worktree,
        candidate_dir=_candidate_dir(tmp_path, advanced_main),
        branch_dir=worktree / DATA_RELATIVE_DIR,
        base_revision="main",
        data_relative_dir=DATA_RELATIVE_DIR,
        failed_providers={"cloudflare"},
    )

    assert actions == {SNAPSHOT_NAME: "reconcile_to_main"}
    assert (worktree / SNAPSHOT_PATH).read_bytes() == advanced_main


def test_divergent_candidates_after_main_snapshot_change_are_reported_as_conflicts(tmp_path):
    repo, _ = _init_repo(tmp_path)
    branch_candidate = b'{"provider":"Cloudflare","cidrs":["198.51.100.0/24"]}\n'
    advanced_main = b'{"provider":"Cloudflare","cidrs":["203.0.113.0/24"]}\n'
    new_candidate = b'{"provider":"Cloudflare","cidrs":["192.0.2.128/25"]}\n'
    _create_automation_candidate(repo, branch_candidate)
    _write_snapshot(repo, advanced_main)
    _git(repo, "add", SNAPSHOT_PATH)
    _git(repo, "commit", "-m", "advance main snapshot")

    worktree = _add_maintenance_worktree(repo, tmp_path)
    original_branch_data = (worktree / SNAPSHOT_PATH).read_bytes()
    actions = apply_candidates(
        worktree,
        candidate_dir=_candidate_dir(tmp_path, new_candidate),
        branch_dir=worktree / DATA_RELATIVE_DIR,
        base_revision="main",
        data_relative_dir=DATA_RELATIVE_DIR,
    )

    assert actions == {SNAPSHOT_NAME: "conflict"}
    assert (worktree / SNAPSHOT_PATH).read_bytes() == original_branch_data


def test_human_changes_on_maintenance_branch_are_never_overwritten(tmp_path):
    repo, _ = _init_repo(tmp_path)
    _git(repo, "switch", "-c", BRANCH_NAME)
    (repo / "README.txt").write_text("human change\n", encoding="utf-8")
    _git(repo, "add", "README.txt")
    _git(repo, "commit", "-m", "human branch change")
    _git(repo, "switch", "main")

    worktree = _add_maintenance_worktree(repo, tmp_path)
    original_snapshot = (worktree / SNAPSHOT_PATH).read_bytes()
    original_readme = (worktree / "README.txt").read_bytes()
    with pytest.raises(MaintenanceConflictError, match="unrelated changes"):
        apply_candidates(
            worktree,
            candidate_dir=_candidate_dir(
                tmp_path, b'{"provider":"Cloudflare","cidrs":["203.0.113.0/24"]}\n'
            ),
            branch_dir=worktree / DATA_RELATIVE_DIR,
            base_revision="main",
            data_relative_dir=DATA_RELATIVE_DIR,
        )

    assert (worktree / SNAPSHOT_PATH).read_bytes() == original_snapshot
    assert (worktree / "README.txt").read_bytes() == original_readme


def test_workflow_uses_separate_worktree_and_closes_obsolete_prs_safely():
    workflow = WORKFLOW_PATH.read_text(encoding="utf-8")
    preparation = workflow.split("- name: Prepare refresh branch and pull request", 1)[1].split(
        "- name: Report maintenance status", 1
    )[0]

    assert "git worktree add" in preparation
    assert "git switch" not in preparation
    assert "gh pr close" in preparation
    assert "origin/main" in preparation
    assert '--failed-providers "$FAILED_PROVIDERS"' in preparation
    assert 'PYTHONPATH="$GITHUB_WORKSPACE/backend"' in preparation
    assert 'python "$GITHUB_WORKSPACE/backend/scripts/maintenance_branch.py"' in preparation
    assert (
        '--branch-dir "$maintenance_worktree/backend/app/services/infrastructure/data"'
        in preparation
    )
    assert 'git -C "$maintenance_worktree" push origin "HEAD:$branch"' in preparation
    assert "--force" not in preparation


def test_workflow_uses_trusted_script_when_existing_branch_has_legacy_script(tmp_path):
    repo, _ = _init_repo(tmp_path)
    legacy_script = repo / "backend" / "scripts" / "maintenance_branch.py"
    legacy_script.parent.mkdir(parents=True)
    legacy_script.write_text(
        "import argparse\n"
        "parser = argparse.ArgumentParser()\n"
        "parser.add_argument('--candidate-dir', required=True)\n"
        "parser.add_argument('--branch-dir', required=True)\n"
        "parser.add_argument('--base-revision')\n"
        "parser.add_argument('--data-relative-dir')\n"
        "parser.parse_args()\n",
        encoding="utf-8",
    )
    legacy_script_bytes = legacy_script.read_bytes()
    _git(repo, "add", "backend/scripts/maintenance_branch.py")
    _git(repo, "commit", "-m", "add legacy maintenance script")

    old_candidate = b'{"provider":"Cloudflare","cidrs":["198.51.100.0/24"]}\n'
    new_candidate = b'{"provider":"Cloudflare","cidrs":["203.0.113.0/24"]}\n'
    _create_automation_candidate(repo, old_candidate)

    trusted_script = repo / "backend" / "scripts" / "maintenance_branch.py"
    trusted_script.write_bytes(
        (WORKSPACE / "backend" / "scripts" / "maintenance_branch.py").read_bytes()
    )
    _git(repo, "add", "backend/scripts/maintenance_branch.py")
    _git(repo, "commit", "-m", "update trusted maintenance implementation")

    worktree = _add_maintenance_worktree(repo, tmp_path)
    branch_script = worktree / "backend" / "scripts" / "maintenance_branch.py"
    assert branch_script.read_bytes() == legacy_script_bytes
    assert "--failed-providers" not in branch_script.read_text(encoding="utf-8")

    candidate_dir = _candidate_dir(tmp_path, new_candidate)
    arguments = [
        "--candidate-dir",
        str(candidate_dir),
        "--branch-dir",
        str(worktree / DATA_RELATIVE_DIR),
        "--base-revision",
        "main",
        "--data-relative-dir",
        DATA_RELATIVE_DIR,
        "--failed-providers",
        "",
    ]
    legacy_run = subprocess.run(
        [sys.executable, str(branch_script), *arguments],
        cwd=repo,
        capture_output=True,
        text=True,
        encoding="utf-8",
    )
    assert legacy_run.returncode != 0
    assert "unrecognized arguments: --failed-providers" in legacy_run.stderr

    env = os.environ.copy()
    env["PYTHONPATH"] = str(repo / "backend")
    trusted_run = subprocess.run(
        [sys.executable, str(trusted_script), *arguments],
        cwd=repo,
        env=env,
        capture_output=True,
        text=True,
        encoding="utf-8",
    )
    assert trusted_run.returncode == 0, trusted_run.stderr
    assert json.loads(trusted_run.stdout) == {SNAPSHOT_NAME: "update"}
    assert (worktree / SNAPSHOT_PATH).read_bytes() == new_candidate
    assert branch_script.read_bytes() == legacy_script_bytes


def test_workflow_reports_refresh_failures_after_candidate_processing():
    workflow = WORKFLOW_PATH.read_text(encoding="utf-8")
    refresh_step = workflow.split("- name: Check dynamic sources weekly", 1)[1].split(
        "- name: Check candidate snapshot freshness", 1
    )[0]

    assert "FAILED_PROVIDERS: ${{ steps.refresh.outputs.failed_providers }}" in workflow
    assert "partial provider failure" in workflow
    assert "REFRESH_OUTCOME" in workflow
    assert "if [ \"$REFRESH_OUTCOME\" = \"failure\" ]" in workflow
    assert "continue-on-error: true" in refresh_step
