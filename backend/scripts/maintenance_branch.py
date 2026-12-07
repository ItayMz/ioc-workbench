from __future__ import annotations

import argparse
import json
import subprocess
import sys
from pathlib import Path


def classify_candidate(main: bytes, branch: bytes, candidate: bytes) -> str:
    """Classify a candidate snapshot without modifying files."""
    if candidate == branch:
        return "unchanged"
    if candidate == main:
        return "preserve_branch"
    if branch == main:
        return "update"
    if candidate == main:
        return "no_change"
    return "conflict"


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


def apply_candidates(
    repo: Path,
    *,
    candidate_dir: Path,
    branch_dir: Path,
    base_revision: str,
    data_relative_dir: str,
) -> dict[str, str]:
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

        action = classify_candidate(main, branch, candidate)
        actions[candidate_path.name] = action
        if action == "update":
            branch_path.write_bytes(candidate)

    return actions


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--candidate-dir", required=True)
    parser.add_argument("--branch-dir", required=True)
    parser.add_argument("--base-revision", default="origin/main")
    parser.add_argument("--data-relative-dir", default="backend/app/services/infrastructure/data")
    args = parser.parse_args(argv)

    repo = Path(__file__).resolve().parents[2]
    candidate_dir = Path(args.candidate_dir)
    branch_dir = Path(args.branch_dir)

    try:
        actions = apply_candidates(
            repo,
            candidate_dir=candidate_dir,
            branch_dir=branch_dir,
            base_revision=args.base_revision,
            data_relative_dir=args.data_relative_dir,
        )
    except Exception as error:
        print(f"FAILED: could not prepare maintenance branch: {error}", file=sys.stderr)
        return 2

    conflicts = [name for name, action in actions.items() if action == "conflict"]
    if conflicts:
        print(
            "Conflict between main, maintenance branch, and validated candidates: "
            + ", ".join(conflicts),
            file=sys.stderr,
        )
        return 2

    print(json.dumps(actions, sort_keys=True))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
