"""Infrastructure Guard provider snapshot freshness checking.

This module is intentionally NOT imported by guard.py or main.py - it is a standalone,
opt-in tool (see scripts/check_snapshot_freshness.py and the "Infrastructure Guard
freshness" CI workflow) that never runs as part of ordinary application startup or a
/parse request, and never modifies provider data. It only reads and reports.
"""

from __future__ import annotations

import json
import os
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path

from app.services.infrastructure.snapshot_validation import (
    SnapshotValidationError,
    parse_iso_timestamp,
    validate_snapshot_payload,
)

DEFAULT_MAX_SNAPSHOT_AGE_DAYS = 90
DEFAULT_DYNAMIC_MAX_SNAPSHOT_AGE_DAYS = 14
FUTURE_TIMESTAMP_TOLERANCE_MINUTES = 5

EXPECTED_SNAPSHOTS = {
    "cloudflare_ranges.json": {"maintenance": "dynamic", "provider": "Cloudflare"},
    "cloudfront_ranges.json": {"maintenance": "dynamic", "provider": "Amazon"},
    "fastly_ranges.json": {"maintenance": "dynamic", "provider": "Fastly"},
    "github_pages_ranges.json": {"maintenance": "dynamic", "provider": "GitHub"},
    "google_public_dns_ranges.json": {"maintenance": "static", "provider": "Google"},
    "opendns_ranges.json": {"maintenance": "static", "provider": "OpenDNS"},
    "quad9_ranges.json": {"maintenance": "static", "provider": "Quad9"},
}

DATA_DIR = Path(__file__).resolve().parent / "data"


def get_max_snapshot_age_days() -> int:
    override = os.environ.get("INFRA_GUARD_MAX_SNAPSHOT_AGE_DAYS")
    if override is not None:
        try:
            value = int(override)
            if value <= 0:
                raise ValueError
            return value
        except ValueError:
            raise ValueError(
                "INFRA_GUARD_MAX_SNAPSHOT_AGE_DAYS must be a positive integer"
            )

    return DEFAULT_MAX_SNAPSHOT_AGE_DAYS


def get_dynamic_max_snapshot_age_days() -> int:
    override = os.environ.get("INFRA_GUARD_DYNAMIC_MAX_SNAPSHOT_AGE_DAYS")
    if override is not None:
        try:
            value = int(override)
            if value <= 0:
                raise ValueError
            return value
        except ValueError:
            raise ValueError(
                "INFRA_GUARD_DYNAMIC_MAX_SNAPSHOT_AGE_DAYS must be a positive integer"
            )
    return DEFAULT_DYNAMIC_MAX_SNAPSHOT_AGE_DAYS


@dataclass(frozen=True)
class ServiceFreshnessResult:
    service: str
    timestamp_raw: str | None
    timestamp_basis: str
    age_days: float | None
    is_valid: bool
    is_fresh: bool
    needs_manual_verification: bool
    error: str | None


@dataclass(frozen=True)
class SnapshotFreshnessResult:
    """One provider snapshot file's freshness/validity outcome.

    is_valid=False means the file itself is broken (unreadable, malformed JSON, missing or
    unparseable fetched_at) - a distinct, more severe failure mode than merely being stale.
    A result is only ever is_fresh=True when it is also is_valid=True.
    """

    filename: str
    provider: str | None
    fetched_at_raw: str | None
    age_days: float | None
    is_valid: bool
    is_fresh: bool
    error: str | None
    timestamp_basis: str | None = None
    service_results: tuple[ServiceFreshnessResult, ...] = ()


def _invalid(path: Path, provider: str | None, error: str) -> SnapshotFreshnessResult:
    return SnapshotFreshnessResult(
        filename=path.name,
        provider=provider,
        fetched_at_raw=None,
        age_days=None,
        is_valid=False,
        is_fresh=False,
        error=error,
    )


def _check_timestamp(
    raw: str,
    *,
    field_name: str,
    reference_now: datetime,
    threshold: int,
) -> tuple[datetime, float, bool, str | None]:
    try:
        timestamp = parse_iso_timestamp(raw, field_name)
    except SnapshotValidationError as error:
        raise ValueError(str(error)) from error

    age_days = (reference_now - timestamp).total_seconds() / 86400
    if age_days < -(FUTURE_TIMESTAMP_TOLERANCE_MINUTES / 1440):
        return timestamp, age_days, False, f"{field_name} is in the future"
    return timestamp, age_days, age_days <= threshold, None


def check_snapshot_file(
    path: Path,
    *,
    now: datetime | None = None,
    max_age_days: int | None = None,
) -> SnapshotFreshnessResult:
    reference_now = now or datetime.now(timezone.utc)
    if not path.exists():
        return _invalid(path, None, "snapshot file does not exist")

    try:
        text = path.read_text(encoding="utf-8")
    except UnicodeDecodeError as error:
        return _invalid(path, None, f"snapshot file is not valid UTF-8: {error}")
    except OSError as error:
        return _invalid(path, None, f"could not read snapshot: {error}")

    try:
        payload = json.loads(text)
    except json.JSONDecodeError as error:
        return _invalid(path, None, f"could not read/parse JSON: {error}")

    if isinstance(payload, dict) and "fetched_at" not in payload:
        provider = payload.get("provider")
        return SnapshotFreshnessResult(
            filename=path.name,
            provider=provider if isinstance(provider, str) else None,
            fetched_at_raw=None,
            age_days=None,
            is_valid=False,
            is_fresh=False,
            error="missing fetched_at field",
        )

    try:
        validate_snapshot_payload(payload, filename=path.name)
    except SnapshotValidationError as error:
        provider = payload.get("provider") if isinstance(payload, dict) else None
        return SnapshotFreshnessResult(
            filename=path.name,
            provider=provider if isinstance(provider, str) else None,
            fetched_at_raw=None,
            age_days=None,
            is_valid=False,
            is_fresh=False,
            error=str(error),
        )

    provider = payload["provider"]
    fetched_at_raw = payload["fetched_at"]
    policy = EXPECTED_SNAPSHOTS.get(path.name)
    maintenance = policy["maintenance"] if policy else "static"
    fallback_threshold = get_max_snapshot_age_days()
    threshold = (
        max_age_days
        if max_age_days is not None
        else get_dynamic_max_snapshot_age_days()
        if maintenance == "dynamic"
        else fallback_threshold
    )

    if threshold <= 0:
        return _invalid(path, provider, "freshness threshold must be a positive integer")

    try:
        _, age_days, top_is_fresh, timestamp_error = _check_timestamp(
            fetched_at_raw,
            field_name="fetched_at",
            reference_now=reference_now,
            threshold=threshold if maintenance == "dynamic" else threshold,
        )
    except ValueError as error:
        return SnapshotFreshnessResult(
            filename=path.name,
            provider=provider,
            fetched_at_raw=fetched_at_raw,
            age_days=None,
            is_valid=False,
            is_fresh=False,
            error=str(error),
        )

    if timestamp_error:
        return SnapshotFreshnessResult(
            filename=path.name,
            provider=provider,
            fetched_at_raw=fetched_at_raw,
            age_days=age_days,
            is_valid=False,
            is_fresh=False,
            error=timestamp_error,
        )

    service_results: list[ServiceFreshnessResult] = []
    all_fresh = top_is_fresh
    overall_error: str | None = None
    timestamp_basis = "fetched_at"

    if maintenance == "static":
        verified_at_raw = payload.get("verified_at")
        if verified_at_raw is not None:
            timestamp_basis = "verified_at"
            try:
                _, age_days, top_is_fresh, timestamp_error = _check_timestamp(
                    verified_at_raw,
                    field_name="verified_at",
                    reference_now=reference_now,
                    threshold=threshold,
                )
            except ValueError as error:
                return SnapshotFreshnessResult(
                    filename=path.name,
                    provider=provider,
                    fetched_at_raw=fetched_at_raw,
                    age_days=None,
                    is_valid=False,
                    is_fresh=False,
                    error=str(error),
                )
            if timestamp_error:
                return SnapshotFreshnessResult(
                    filename=path.name,
                    provider=provider,
                    fetched_at_raw=fetched_at_raw,
                    age_days=age_days,
                    is_valid=False,
                    is_fresh=False,
                    error=timestamp_error,
                )
        else:
            timestamp_basis = "fetched_at (legacy fallback)"
            try:
                _, age_days, top_is_fresh, timestamp_error = _check_timestamp(
                    fetched_at_raw,
                    field_name="fetched_at",
                    reference_now=reference_now,
                    threshold=threshold,
                )
            except ValueError as error:
                return _invalid(path, provider, str(error))
            if timestamp_error:
                return SnapshotFreshnessResult(
                    filename=path.name,
                    provider=provider,
                    fetched_at_raw=fetched_at_raw,
                    age_days=age_days,
                    is_valid=False,
                    is_fresh=False,
                    error=timestamp_error,
                )
        all_fresh = top_is_fresh

    if path.name == "cloudflare_ranges.json":
        dns_group = next(
            (
                group
                for group in payload.get("services", [])
                if group.get("service") == "1.1.1.1 Public DNS Resolver"
            ),
            None,
        )
        if dns_group is not None:
            verified_at_raw = dns_group.get("verified_at")
            if verified_at_raw is None:
                dns_result = ServiceFreshnessResult(
                    service="1.1.1.1 Public DNS Resolver",
                    timestamp_raw=None,
                    timestamp_basis="requires manual verification",
                    age_days=None,
                    is_valid=True,
                    is_fresh=False,
                    needs_manual_verification=True,
                    error="no verified_at: Cloudflare DNS requires manual verification",
                )
            else:
                try:
                    _, dns_age, dns_fresh, dns_error = _check_timestamp(
                        verified_at_raw,
                        field_name="services.verified_at",
                        reference_now=reference_now,
                        threshold=DEFAULT_MAX_SNAPSHOT_AGE_DAYS
                        if max_age_days is None
                        else max_age_days,
                    )
                except ValueError as error:
                    return _invalid(path, provider, str(error))
                dns_result = ServiceFreshnessResult(
                    service="1.1.1.1 Public DNS Resolver",
                    timestamp_raw=verified_at_raw,
                    timestamp_basis="verified_at",
                    age_days=dns_age,
                    is_valid=dns_error is None,
                    is_fresh=dns_fresh,
                    needs_manual_verification=False,
                    error=dns_error,
                )
            service_results.append(dns_result)
            all_fresh = all_fresh and dns_result.is_fresh
            if not dns_result.is_fresh:
                overall_error = dns_result.error

    if all_fresh:
        overall_error = None

    return SnapshotFreshnessResult(
        filename=path.name,
        provider=provider,
        fetched_at_raw=fetched_at_raw,
        age_days=age_days,
        is_valid=True,
        is_fresh=all_fresh,
        error=overall_error,
        timestamp_basis=timestamp_basis,
        service_results=tuple(service_results),
    )


def check_all_snapshots(
    data_dir: Path | None = None,
    *,
    now: datetime | None = None,
    max_age_days: int | None = None,
) -> list[SnapshotFreshnessResult]:
    directory = data_dir or DATA_DIR
    results: list[SnapshotFreshnessResult] = []

    if not directory.exists():
        return [
            _invalid(directory / filename, None, "snapshot directory does not exist")
            for filename in sorted(EXPECTED_SNAPSHOTS)
        ]

    found_names = {path.name for path in directory.glob("*.json") if path.is_file()}
    for filename in sorted(EXPECTED_SNAPSHOTS):
        path = directory / filename
        if filename not in found_names:
            results.append(_invalid(path, None, "expected snapshot file is missing"))
        else:
            results.append(
                check_snapshot_file(path, now=now, max_age_days=max_age_days)
            )

    for extra_path in sorted(directory.glob("*.json")):
        if extra_path.name not in EXPECTED_SNAPSHOTS:
            results.append(
                _invalid(extra_path, None, "unexpected snapshot file not in expected manifest")
            )

    return results
