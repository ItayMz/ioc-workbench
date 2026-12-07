from datetime import datetime, timedelta, timezone
from pathlib import Path
import json
import sys

import pytest

sys.path.append(str(Path(__file__).resolve().parents[1]))

from app.services.infrastructure.freshness import (
    DEFAULT_MAX_SNAPSHOT_AGE_DAYS,
    DEFAULT_DYNAMIC_MAX_SNAPSHOT_AGE_DAYS,
    check_all_snapshots,
    check_snapshot_file,
    get_dynamic_max_snapshot_age_days,
    get_max_snapshot_age_days,
)


def _write(tmp_path, name, content):
    path = tmp_path / name
    path.write_text(content, encoding="utf-8")
    return path


def _timestamp(days_ago):
    return (datetime.now(timezone.utc) - timedelta(days=days_ago)).strftime("%Y-%m-%dT%H:%M:%SZ")


def test_committed_snapshot_manifest_is_complete_and_schema_valid():
    results = check_all_snapshots()

    assert len(results) == 7
    for result in results:
        assert result.is_valid, f"{result.filename}: {result.error}"

    by_name = {result.filename: result for result in results}
    assert by_name["google_public_dns_ranges.json"].is_fresh
    assert by_name["quad9_ranges.json"].is_fresh
    assert by_name["opendns_ranges.json"].is_fresh is True

    cloudflare = by_name["cloudflare_ranges.json"]
    assert cloudflare.is_fresh is True
    assert cloudflare.service_results
    assert cloudflare.service_results[0].needs_manual_verification is False
    assert cloudflare.service_results[0].is_fresh is True


def test_intentionally_stale_snapshot_is_flagged(tmp_path):
    path = _write(
        tmp_path,
        "stale_ranges.json",
        f'{{"provider": "Synthetic", "source": "test", "fetched_at": "{_timestamp(DEFAULT_MAX_SNAPSHOT_AGE_DAYS + 1)}", "cidrs": ["8.8.8.8/32"]}}',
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
        f'{{"provider": "Synthetic", "source": "test", "fetched_at": "{_timestamp(DEFAULT_MAX_SNAPSHOT_AGE_DAYS - 1)}", "cidrs": ["8.8.8.8/32"]}}',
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
    path = _write(
        tmp_path,
        "bad_timestamp.json",
        '{"provider": "Synthetic", "source": "test", "fetched_at": "not-a-date", "cidrs": ["8.8.8.8/32"]}',
    )

    result = check_snapshot_file(path)

    assert result.is_valid is False
    assert "unparseable fetched_at" in result.error


def test_custom_max_age_threshold_is_respected(tmp_path):
    path = _write(tmp_path, "ranges.json", f'{{"provider": "Synthetic", "source": "test", "fetched_at": "{_timestamp(10)}", "cidrs": ["8.8.8.8/32"]}}')

    assert check_snapshot_file(path, max_age_days=5).is_fresh is False
    assert check_snapshot_file(path, max_age_days=30).is_fresh is True


def test_check_all_snapshots_reports_one_result_per_json_file_in_a_directory(tmp_path):
    _write(tmp_path, "a.json", f'{{"provider": "A", "fetched_at": "{_timestamp(1)}"}}')
    _write(tmp_path, "b.json", f'{{"provider": "B", "fetched_at": "{_timestamp(1)}"}}')
    _write(tmp_path, "not_json.txt", "ignored")

    results = check_all_snapshots(tmp_path)

    names = {result.filename for result in results}
    assert "a.json" in names
    assert "b.json" in names
    assert "not_json.txt" not in names
    assert len(results) == 9


def test_a_deliberately_injected_stale_timestamp_on_a_copy_of_a_real_snapshot_is_caught(tmp_path):
    # Exercises the exact failure mode a real regression would look like: a genuine snapshot
    # file whose fetched_at simply wasn't updated for a long time.
    path = _write(
        tmp_path,
        "cloudflare_ranges.json",
        '{"provider": "Cloudflare", "source": "test", "source_reference": null, '
        f'"fetched_at": "{_timestamp(365)}", "services": ['
        '{"service": "Cloudflare Proxy / CDN", "infrastructure_type": "cdn", "cidrs": ["104.16.0.0/13", "2400:cb00::/32"]},'
        '{"service": "1.1.1.1 Public DNS Resolver", "infrastructure_type": "public_dns", "cidrs": ["1.1.1.1/32", "2606:4700:4700::1111/128"]}'
        "]}",
    )

    result = check_snapshot_file(path)

    assert result.is_valid is True
    assert result.is_fresh is False


def test_non_string_fetched_at_is_invalid(tmp_path):
    path = _write(
        tmp_path,
        "bad_type.json",
        '{"provider": "Synthetic", "source": "test", "fetched_at": 123, "cidrs": ["8.8.8.8/32"]}',
    )

    result = check_snapshot_file(path)

    assert result.is_valid is False
    assert "fetched_at" in result.error


def test_future_timestamp_is_invalid(tmp_path):
    future = datetime.now(timezone.utc) + timedelta(days=2)
    raw = future.strftime("%Y-%m-%dT%H:%M:%SZ")
    path = _write(
        tmp_path,
        "future.json",
        f'{{"provider": "Synthetic", "source": "test", "fetched_at": "{raw}", "cidrs": ["8.8.8.8/32"]}}',
    )

    result = check_snapshot_file(path)

    assert result.is_valid is False
    assert "future" in result.error


def test_timezone_naive_timestamp_is_interpreted_as_utc_for_backward_compatibility(tmp_path):
    path = _write(
        tmp_path,
        "naive.json",
        '{"provider": "Synthetic", "source": "test", "fetched_at": "2026-12-01T00:00:00", "cidrs": ["8.8.8.8/32"]}',
    )

    result = check_snapshot_file(
        path,
        now=datetime(2026, 12, 7, tzinfo=timezone.utc),
        max_age_days=90,
    )

    assert result.is_valid is True
    assert result.is_fresh is True


def test_missing_snapshot_directory_is_reported_for_every_manifest_entry(tmp_path):
    missing = tmp_path / "missing"

    results = check_all_snapshots(missing)

    assert len(results) == 7
    assert all(result.is_valid is False for result in results)
    assert all("does not exist" in result.error for result in results)


def test_empty_snapshot_directory_reports_missing_manifest_entries(tmp_path):
    results = check_all_snapshots(tmp_path)

    assert len(results) == 7
    assert all(result.is_valid is False for result in results)
    assert all("missing" in result.error for result in results)


def test_unexpected_json_file_is_reported(tmp_path):
    _write(
        tmp_path,
        "unexpected.json",
        '{"provider": "Unexpected", "source": "test", "fetched_at": "2026-12-01T00:00:00Z", "cidrs": ["8.8.8.8/32"]}',
    )

    results = check_all_snapshots(tmp_path)

    assert any("unexpected snapshot" in (result.error or "") for result in results)


def test_invalid_utf8_is_reported(tmp_path):
    path = tmp_path / "encoding.json"
    path.write_bytes(b"\xff\xfe")

    result = check_snapshot_file(path)

    assert result.is_valid is False
    assert "UTF-8" in result.error


def test_missing_service_groups_are_invalid(tmp_path):
    path = _write(
        tmp_path,
        "missing_services.json",
        '{"provider": "Synthetic", "source": "test", "fetched_at": "2026-12-01T00:00:00Z", "services": []}',
    )

    result = check_snapshot_file(path)

    assert result.is_valid is False
    assert "empty 'services'" in result.error


def test_invalid_cidr_in_snapshot_is_invalid(tmp_path):
    path = _write(
        tmp_path,
        "bad_cidr.json",
        '{"provider": "Synthetic", "source": "test", "fetched_at": "2026-12-01T00:00:00Z", "cidrs": ["not-a-cidr"]}',
    )

    result = check_snapshot_file(path)

    assert result.is_valid is False
    assert "invalid CIDR" in result.error


def test_default_route_is_invalid(tmp_path):
    path = _write(
        tmp_path,
        "default_route.json",
        '{"provider": "Synthetic", "source": "test", "fetched_at": "2026-12-01T00:00:00Z", "cidrs": ["0.0.0.0/0"]}',
    )

    result = check_snapshot_file(path)

    assert result.is_valid is False
    assert "default route" in result.error


@pytest.mark.parametrize("override", ["0", "-1", "not-an-integer"])
def test_invalid_environment_threshold_is_rejected(monkeypatch, override):
    monkeypatch.setenv("INFRA_GUARD_MAX_SNAPSHOT_AGE_DAYS", override)

    try:
        get_max_snapshot_age_days()
    except ValueError as error:
        assert "positive integer" in str(error)
    else:
        raise AssertionError("invalid threshold override was accepted")


@pytest.mark.parametrize("override", ["0", "-1", "not-an-integer"])
def test_invalid_dynamic_environment_threshold_is_rejected(monkeypatch, override):
    monkeypatch.setenv("INFRA_GUARD_DYNAMIC_MAX_SNAPSHOT_AGE_DAYS", override)

    try:
        get_dynamic_max_snapshot_age_days()
    except ValueError as error:
        assert "positive integer" in str(error)
    else:
        raise AssertionError("invalid dynamic threshold override was accepted")


def test_dynamic_threshold_defaults_to_fourteen_days(monkeypatch):
    monkeypatch.delenv("INFRA_GUARD_DYNAMIC_MAX_SNAPSHOT_AGE_DAYS", raising=False)
    assert get_dynamic_max_snapshot_age_days() == 14
    assert DEFAULT_DYNAMIC_MAX_SNAPSHOT_AGE_DAYS == 14


def test_dynamic_environment_override_is_used(monkeypatch):
    monkeypatch.setenv("INFRA_GUARD_DYNAMIC_MAX_SNAPSHOT_AGE_DAYS", "21")
    assert get_dynamic_max_snapshot_age_days() == 21


def test_static_environment_override_does_not_change_dynamic_policy(monkeypatch):
    monkeypatch.setenv("INFRA_GUARD_MAX_SNAPSHOT_AGE_DAYS", "30")
    monkeypatch.delenv("INFRA_GUARD_DYNAMIC_MAX_SNAPSHOT_AGE_DAYS", raising=False)
    assert get_dynamic_max_snapshot_age_days() == 14


def test_opendns_exact_existing_addresses_are_verified(tmp_path):
    result = check_snapshot_file(
        Path(__file__).resolve().parents[1]
        / "app"
        / "services"
        / "infrastructure"
        / "data"
        / "opendns_ranges.json",
        now=datetime(2026, 12, 7, tzinfo=timezone.utc),
    )

    assert result.is_valid is True
    assert result.timestamp_basis == "verified_at"
    assert result.is_fresh is True


def test_incorrect_provider_identity_is_invalid(tmp_path):
    path = _write(
        tmp_path,
        "cloudflare_ranges.json",
        '{"provider": "Wrong", "source": "test", "fetched_at": "2026-12-01T00:00:00Z", '
        '"services": ['
        '{"service": "Cloudflare Proxy / CDN", "infrastructure_type": "cdn", "cidrs": ["104.16.0.0/13"]},'
        '{"service": "1.1.1.1 Public DNS Resolver", "infrastructure_type": "public_dns", "verified_at": "2026-12-01T00:00:00Z", "cidrs": ["1.1.1.1/32"]}'
        "]}",
    )

    result = check_snapshot_file(path)

    assert result.is_valid is False
    assert "unexpected provider identity" in result.error


def test_missing_cloudflare_dns_service_group_is_invalid(tmp_path):
    path = _write(
        tmp_path,
        "cloudflare_ranges.json",
        '{"provider": "Cloudflare", "source": "test", "fetched_at": "2026-12-01T00:00:00Z", '
        '"services": ['
        '{"service": "Cloudflare Proxy / CDN", "infrastructure_type": "cdn", "cidrs": ["104.16.0.0/13"]}'
        "]}",
    )

    result = check_snapshot_file(path)

    assert result.is_valid is False
    assert "missing required service group" in result.error


def test_incorrect_cloudflare_dns_classification_is_invalid(tmp_path):
    path = _write(
        tmp_path,
        "cloudflare_ranges.json",
        '{"provider": "Cloudflare", "source": "test", "fetched_at": "2026-12-01T00:00:00Z", '
        '"services": ['
        '{"service": "Cloudflare Proxy / CDN", "infrastructure_type": "cdn", "cidrs": ["104.16.0.0/13"]},'
        '{"service": "1.1.1.1 Public DNS Resolver", "infrastructure_type": "cdn", "verified_at": "2026-12-01T00:00:00Z", "cidrs": ["1.1.1.1/32"]}'
        "]}",
    )

    result = check_snapshot_file(path)

    assert result.is_valid is False
    assert "infrastructure_type" in result.error


def test_invalid_infrastructure_type_is_invalid(tmp_path):
    path = _write(
        tmp_path,
        "google_public_dns_ranges.json",
        '{"provider": "Google", "source": "test", "fetched_at": "2026-12-01T00:00:00Z", '
        '"services": [{"service": "Google Public DNS", "infrastructure_type": "malformed", "cidrs": ["8.8.8.8/32"]}]}',
    )

    result = check_snapshot_file(path)

    assert result.is_valid is False
    assert "invalid InfrastructureType" in result.error


@pytest.mark.parametrize("bad_verified", [123, "not-a-date", "2099-01-01T00:00:00Z"])
def test_invalid_verified_at_is_invalid(tmp_path, bad_verified):
    raw = json.dumps(bad_verified)
    path = _write(
        tmp_path,
        "google_public_dns_ranges.json",
        '{"provider": "Google", "source": "test", "fetched_at": "2026-12-01T00:00:00Z", '
        f'"verified_at": {raw}, '
        '"services": [{"service": "Google Public DNS", "infrastructure_type": "public_dns", "cidrs": ["8.8.8.8/32"]}]}',
    )

    result = check_snapshot_file(
        path,
        now=datetime(2026, 12, 7, tzinfo=timezone.utc),
    )

    assert result.is_valid is False
