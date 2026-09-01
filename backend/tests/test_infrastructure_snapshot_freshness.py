from datetime import datetime, timedelta, timezone
from pathlib import Path
import sys

sys.path.append(str(Path(__file__).resolve().parents[1]))

from app.services.infrastructure.freshness import (
    DEFAULT_MAX_SNAPSHOT_AGE_DAYS,
    check_all_snapshots,
    check_snapshot_file,
)


def _write(tmp_path, name, content):
    path = tmp_path / name
    path.write_text(content, encoding="utf-8")
    return path


def _timestamp(days_ago):
    return (datetime.now(timezone.utc) - timedelta(days=days_ago)).strftime("%Y-%m-%dT%H:%M:%SZ")


def test_all_committed_snapshots_are_currently_fresh_and_valid():
    # Regression guard: if this ever fails, either a real snapshot has gone stale (refresh it)
    # or its fetched_at field is broken (fix it) - not a reason to weaken this test.
    results = check_all_snapshots()

    assert len(results) == 8
    for result in results:
        assert result.is_valid, f"{result.filename}: {result.error}"
        assert result.is_fresh, f"{result.filename} is stale: {result.age_days:.1f} days old"


def test_intentionally_stale_snapshot_is_flagged(tmp_path):
    path = _write(
        tmp_path,
        "stale_ranges.json",
        f'{{"provider": "Synthetic", "fetched_at": "{_timestamp(DEFAULT_MAX_SNAPSHOT_AGE_DAYS + 1)}"}}',
    )

    result = check_snapshot_file(path)

    assert result.is_valid is True
    assert result.is_fresh is False
    assert result.age_days > DEFAULT_MAX_SNAPSHOT_AGE_DAYS
    assert result.provider == "Synthetic"


def test_fresh_snapshot_just_under_the_default_threshold_is_not_flagged(tmp_path):
    path = _write(
        tmp_path,
        "fresh_ranges.json",
        f'{{"provider": "Synthetic", "fetched_at": "{_timestamp(DEFAULT_MAX_SNAPSHOT_AGE_DAYS - 1)}"}}',
    )

    result = check_snapshot_file(path)

    assert result.is_valid is True
    assert result.is_fresh is True


def test_malformed_json_is_flagged_invalid_not_merely_stale(tmp_path):
    path = _write(tmp_path, "malformed.json", "{not valid json")

    result = check_snapshot_file(path)

    assert result.is_valid is False
    assert result.is_fresh is False
    assert "could not read/parse JSON" in result.error


def test_missing_fetched_at_field_is_flagged_invalid(tmp_path):
    path = _write(tmp_path, "no_timestamp.json", '{"provider": "Synthetic", "services": []}')

    result = check_snapshot_file(path)

    assert result.is_valid is False
    assert result.error == "missing fetched_at field"


def test_unparseable_fetched_at_value_is_flagged_invalid(tmp_path):
    path = _write(tmp_path, "bad_timestamp.json", '{"provider": "Synthetic", "fetched_at": "not-a-date"}')

    result = check_snapshot_file(path)

    assert result.is_valid is False
    assert "unparseable fetched_at" in result.error


def test_custom_max_age_threshold_is_respected(tmp_path):
    path = _write(tmp_path, "ranges.json", f'{{"provider": "Synthetic", "fetched_at": "{_timestamp(10)}"}}')

    assert check_snapshot_file(path, max_age_days=5).is_fresh is False
    assert check_snapshot_file(path, max_age_days=30).is_fresh is True


def test_check_all_snapshots_reports_one_result_per_json_file_in_a_directory(tmp_path):
    _write(tmp_path, "a.json", f'{{"provider": "A", "fetched_at": "{_timestamp(1)}"}}')
    _write(tmp_path, "b.json", f'{{"provider": "B", "fetched_at": "{_timestamp(1)}"}}')
    _write(tmp_path, "not_json.txt", "ignored")

    results = check_all_snapshots(tmp_path)

    assert {result.filename for result in results} == {"a.json", "b.json"}


def test_a_deliberately_injected_stale_timestamp_on_a_copy_of_a_real_snapshot_is_caught(tmp_path):
    # Exercises the exact failure mode a real regression would look like: a genuine snapshot
    # file whose fetched_at simply wasn't updated for a long time.
    path = _write(
        tmp_path,
        "cloudflare_ranges.json",
        '{"provider": "Cloudflare", "source": "test", "source_reference": null, '
        f'"fetched_at": "{_timestamp(365)}", "services": []}}',
    )

    result = check_snapshot_file(path)

    assert result.is_valid is True
    assert result.is_fresh is False
