from pathlib import Path
import sys

sys.path.append(str(Path(__file__).resolve().parents[1] / "scripts"))

from maintenance_branch import classify_candidate


WORKFLOW_PATH = (
    Path(__file__).resolve().parents[2]
    / ".github"
    / "workflows"
    / "infrastructure-guard-freshness.yml"
)


def test_maintenance_workflow_uses_stable_branch_and_no_force_push():
    workflow = WORKFLOW_PATH.read_text(encoding="utf-8")

    assert "branch=\"infra-guard-snapshot-refresh\"" in workflow
    assert "--force" not in workflow
    assert "cancel-in-progress: false" in workflow
    assert "actions/checkout@v7" in workflow
    assert "actions/setup-python@v7" in workflow


def test_maintenance_workflow_checks_sources_even_when_committed_data_is_fresh():
    workflow = WORKFLOW_PATH.read_text(encoding="utf-8")

    refresh_section = workflow.split("- name: Check dynamic sources weekly", 1)[1].split(
        "- name: Check candidate snapshot freshness", 1
    )[0]

    assert "continue-on-error: true" in refresh_section
    assert "if:" not in refresh_section


def test_maintenance_workflow_preserves_committed_and_candidate_state_reporting():
    workflow = WORKFLOW_PATH.read_text(encoding="utf-8")

    assert "Committed snapshots on main" in workflow
    assert "Candidate snapshots after refresh" in workflow
    assert "pending refresh PR" in workflow
    assert "A refresh PR does not mean committed snapshots" in workflow


def test_repeated_identical_candidate_is_no_op():
    snapshot = b'{"provider":"Cloudflare"}'
    assert classify_candidate(snapshot, snapshot, snapshot) == "unchanged"


def test_new_candidate_updates_branch_from_unchanged_main():
    main = b'{"cidrs":["old"]}'
    branch = main
    candidate = b'{"cidrs":["new"]}'
    assert classify_candidate(main, branch, candidate) == "update"


def test_failed_provider_preserves_existing_branch_candidate():
    main = b'{"cidrs":["old"]}'
    branch = b'{"cidrs":["existing-candidate"]}'
    candidate = main
    assert classify_candidate(main, branch, candidate) == "preserve_branch"


def test_merged_pr_retained_branch_is_no_op():
    main = b'{"cidrs":["candidate"]}'
    branch = main
    candidate = main
    assert classify_candidate(main, branch, candidate) == "unchanged"


def test_main_advancing_to_candidate_needs_no_update():
    main = b'{"cidrs":["new"]}'
    branch = b'{"cidrs":["old"]}'
    candidate = main
    assert classify_candidate(main, branch, candidate) == "preserve_branch"


def test_main_and_branch_diverge_from_new_candidate_is_conflict():
    main = b'{"cidrs":["main"]}'
    branch = b'{"cidrs":["human"]}'
    candidate = b'{"cidrs":["provider"]}'
    assert classify_candidate(main, branch, candidate) == "conflict"
