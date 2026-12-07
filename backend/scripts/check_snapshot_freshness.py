#!/usr/bin/env python
"""Reports Infrastructure Guard provider snapshot freshness and exits non-zero if any
snapshot is stale or invalid.

Read-only: never modifies provider snapshot data. Safe to run in CI or locally at any time.

Usage:
    python scripts/check_snapshot_freshness.py
    INFRA_GUARD_MAX_SNAPSHOT_AGE_DAYS=30 python scripts/check_snapshot_freshness.py
"""

from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.services.infrastructure.freshness import check_all_snapshots, get_max_snapshot_age_days


def main() -> int:
    try:
        threshold = get_max_snapshot_age_days()
    except ValueError as error:
        print(f"[INVALID] freshness configuration: {error}")
        return 1
    results = check_all_snapshots()

    print(f"Infrastructure Guard snapshot freshness (max age: {threshold} days)\n")

    exit_code = 0
    for result in results:
        if not result.is_valid:
            print(f"[INVALID] {result.filename}: {result.error}")
            exit_code = 1
            continue

        if result.is_fresh:
            print(f"[OK]    {result.filename} (provider={result.provider}): fetched_at={result.fetched_at_raw}, age={result.age_days:.1f}d")
        else:
            if result.error:
                print(f"[STALE] {result.filename} (provider={result.provider}): {result.error}")
            else:
                print(f"[STALE] {result.filename} (provider={result.provider}): fetched_at={result.fetched_at_raw}, age={result.age_days:.1f}d")
            exit_code = 1

        for service in result.service_results:
            if service.needs_manual_verification:
                print(f"  [VERIFY] {service.service}: {service.error}")
            elif not service.is_fresh:
                print(f"  [STALE]  {service.service}: {service.error or 'stale service dataset'}")

    print()
    if exit_code:
        print("One or more snapshots are stale or invalid. See docs/README for how to refresh.")
    else:
        print("All snapshots are fresh and valid.")

    return exit_code


if __name__ == "__main__":
    raise SystemExit(main())
