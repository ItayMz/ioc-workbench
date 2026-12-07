from __future__ import annotations

import argparse
import json
import subprocess
import sys
from pathlib import Path


AUTOMATION_AUTHOR = "github-actions[bot]"
AUTOMATION_EMAIL = "github-actions[bot]@users.noreply.github.com"
AUTOMATION_COMMIT_SUBJECT = "chore: refresh Infrastructure Guard provider snapshots"
AUTOMATED_PROVIDERS = {"cloudflare", "cloudfront", "fastly", "github_pages"}


class MaintenanceConflictError(RuntimeError):
    pass


def _git(repo: Path, *args: str) -> str:
    result = subprocess.run(
        ["git", "-C", str(repo), *args],
        check=False,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        encoding="utf-8",
    )
    if result.returncode:
        raise RuntimeError(result.stderr.strip() or f"git {' '.join(args)} failed")
    return result.stdout.strip()


def _git_show(repo: Path, revision: str, path: str) -> bytes:
    result = subprocess.run(
        ["git", "-C", str(repo), "show", f"{revision}:{path}"],
        check=False,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
    )
    if result.returncode != 0:
        raise FileNotFoundError(path)
    return result.stdout


def _is_snapshot_path(path: str, data_relative_dir: str) -> bool:
    prefix = f"{data_relative_dir.rstrip('/')}/"
    return path.startswith(prefix) and path.endswith(".json")


def _validate_branch_ownership(
    repo: Path,
    *,
    base_revision: str,
    data_relative_dir: str,
) -> str:
    merge_base = _git(repo, "merge-base", base_revision, "HEAD")
    changed_paths = _git(
        repo, "diff", "--name-only", f"{merge_base}...HEAD", "--"
    ).splitlines()
    unrelated_paths = [
        path for path in changed_paths if not _is_snapshot_path(path, data_relative_dir)
    ]
    if unrelated_paths:
        raise MaintenanceConflictError(
            "maintenance branch contains unrelated changes: "
            + ", ".join(unrelated_paths)
        )

    commits = _git(
        repo, "rev-list", "--reverse", f"{merge_base}..HEAD"
    ).splitlines()
    for commit in commits:
        metadata = _git(
            repo, "show", "-s", "--format=%an%x00%ae%x00%s", commit
        ).split("\x00")
        if (
            len(metadata) != 3
            or metadata[0] != AUTOMATION_AUTHOR
            or metadata[1] != AUTOMATION_EMAIL
            or metadata[2] != AUTOMATION_COMMIT_SUBJECT
        ):
            raise MaintenanceConflictError(
                f"maintenance branch contains non-automated commit {commit}"
            )

        commit_paths = _git(
            repo, "diff-tree", "--no-commit-id", "--name-only", "-r", commit, "--"
        ).splitlines()
        unrelated_paths = [
            path
            for path in commit_paths
            if not _is_snapshot_path(path, data_relative_dir)
        ]
        if unrelated_paths:
            raise MaintenanceConflictError(
                f"automated maintenance commit {commit} changes unrelated files: "
                + ", ".join(unrelated_paths)
            )

    return merge_base


def classify_candidate(
    main: bytes,
    branch: bytes,
    candidate: bytes,
    *,
    failed_provider: bool = False,
    main_unchanged_since_branch_base: bool = True,
) -> str:
    if branch == main:
        return "unchanged" if candidate == main else "update"

    if candidate == main:
        if failed_provider and main_unchanged_since_branch_base:
            return "preserve_failed_candidate"
        return "reconcile_to_main"

    if not main_unchanged_since_branch_base:
        return "conflict"

    return "unchanged" if candidate == branch else "update"


def apply_candidates(
    repo: Path,
    *,
    candidate_dir: Path,
    branch_dir: Path,
    base_revision: str,
    data_relative_dir: str,
    failed_providers: set[str] | frozenset[str] = frozenset(),
) -> dict[str, str]:
    unknown_providers = failed_providers - AUTOMATED_PROVIDERS
    if unknown_providers:
        raise ValueError(
            "unknown failed providers: " + ", ".join(sorted(unknown_providers))
        )

    merge_base = _validate_branch_ownership(
        repo,
        base_revision=base_revision,
        data_relative_dir=data_relative_dir,
    )
    actions: dict[str, str] = {}
    for candidate_path in sorted(candidate_dir.glob("*.json")):
        relative = f"{data_relative_dir}/{candidate_path.name}"
        candidate = candidate_path.read_bytes()
        branch_path = branch_dir / candidate_path.name
        branch = branch_path.read_bytes() if branch_path.exists() else b""
        try:
            main = _git_show(repo, base_revision, relative)
        except FileNotFoundError:
            main = b""
        try:
            main_at_branch_base = _git_show(repo, merge_base, relative)
        except FileNotFoundError:
            main_at_branch_base = b""

        provider = candidate_path.name.removesuffix("_ranges.json")
        action = classify_candidate(
            main,
            branch,
            candidate,
            failed_provider=provider in failed_providers,
            main_unchanged_since_branch_base=main == main_at_branch_base,
        )
        actions[candidate_path.name] = action
        if action == "update":
            branch_path.write_bytes(candidate)
        elif action == "reconcile_to_main":
            if main:
                branch_path.write_bytes(main)
            elif branch_path.exists():
                branch_path.unlink()

    return actions


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--candidate-dir", required=True)
    parser.add_argument("--branch-dir", required=True)
    parser.add_argument("--base-revision", default="origin/main")
    parser.add_argument(
        "--data-relative-dir",
        default="backend/app/services/infrastructure/data",
    )
    parser.add_argument("--failed-providers", default="")
    args = parser.parse_args(argv)

    repo = Path(__file__).resolve().parents[2]
    candidate_dir = Path(args.candidate_dir)
    branch_dir = Path(args.branch_dir)
    failed_providers = {
        provider for provider in args.failed_providers.split(",") if provider
    }

    try:
        actions = apply_candidates(
            repo,
            candidate_dir=candidate_dir,
            branch_dir=branch_dir,
            base_revision=args.base_revision,
            data_relative_dir=args.data_relative_dir,
            failed_providers=failed_providers,
        )
    except MaintenanceConflictError as error:
        print(f"CONFLICT: {error}", file=sys.stderr)
        return 2
    except Exception as error:
        print(f"FAILED: could not prepare maintenance branch: {error}", file=sys.stderr)
        return 2

    conflicts = [name for name, action in actions.items() if action == "conflict"]
    if conflicts:
        print(
            "CONFLICT: main, maintenance branch, and validated candidates diverged for "
            + ", ".join(conflicts),
            file=sys.stderr,
        )
        return 2

    print(json.dumps(actions, sort_keys=True))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
