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

# CDN/cloud/network provider IP ranges do change, but not rapidly - a snapshot that is a few
# months old is still overwhelmingly likely to be accurate. 90 days balances catching real
# staleness against flagging snapshots that are still perfectly usable. Centrally defined here
# (not scattered as magic numbers) and overridable via INFRA_GUARD_MAX_SNAPSHOT_AGE_DAYS for
# local experimentation without editing code.
DEFAULT_MAX_SNAPSHOT_AGE_DAYS = 90

DATA_DIR = Path(__file__).resolve().parent / "data"


def get_max_snapshot_age_days() -> int:
    override = os.environ.get("INFRA_GUARD_MAX_SNAPSHOT_AGE_DAYS")
    if override:
        try:
            return int(override)
        except ValueError:
            pass

    return DEFAULT_MAX_SNAPSHOT_AGE_DAYS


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


def _parse_fetched_at(raw: str) -> datetime:
    # fetched_at is always written as a UTC ISO-8601 timestamp ending in "Z"
    # (e.g. "2026-08-25T00:00:00Z") - datetime.fromisoformat doesn't accept a bare "Z" suffix,
    # so normalize it to an explicit UTC offset first.
    value = raw.strip()
    if value.endswith("Z"):
        value = value[:-1] + "+00:00"

    parsed = datetime.fromisoformat(value)
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)

    return parsed.astimezone(timezone.utc)


def check_snapshot_file(
    path: Path,
    *,
    now: datetime | None = None,
    max_age_days: int | None = None,
) -> SnapshotFreshnessResult:
    reference_now = now or datetime.now(timezone.utc)
    threshold = max_age_days if max_age_days is not None else get_max_snapshot_age_days()

    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as error:
        return SnapshotFreshnessResult(
            filename=path.name,
            provider=None,
            fetched_at_raw=None,
            age_days=None,
            is_valid=False,
            is_fresh=False,
            error=f"could not read/parse JSON: {error}",
        )

    provider = payload.get("provider") if isinstance(payload, dict) else None
    fetched_at_raw = payload.get("fetched_at") if isinstance(payload, dict) else None

    if not fetched_at_raw:
        return SnapshotFreshnessResult(
            filename=path.name,
            provider=provider,
            fetched_at_raw=None,
            age_days=None,
            is_valid=False,
            is_fresh=False,
            error="missing fetched_at field",
        )

    try:
        fetched_at = _parse_fetched_at(fetched_at_raw)
    except ValueError as error:
        return SnapshotFreshnessResult(
            filename=path.name,
            provider=provider,
            fetched_at_raw=fetched_at_raw,
            age_days=None,
            is_valid=False,
            is_fresh=False,
            error=f"unparseable fetched_at: {error}",
        )

    age_days = (reference_now - fetched_at).total_seconds() / 86400

    return SnapshotFreshnessResult(
        filename=path.name,
        provider=provider,
        fetched_at_raw=fetched_at_raw,
        age_days=age_days,
        is_valid=True,
        is_fresh=age_days <= threshold,
        error=None,
    )


def check_all_snapshots(
    data_dir: Path | None = None,
    *,
    now: datetime | None = None,
    max_age_days: int | None = None,
) -> list[SnapshotFreshnessResult]:
    directory = data_dir or DATA_DIR
    return [
        check_snapshot_file(path, now=now, max_age_days=max_age_days)
        for path in sorted(directory.glob("*.json"))
    ]
