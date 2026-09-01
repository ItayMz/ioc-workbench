#!/usr/bin/env python
"""Refreshes Infrastructure Guard provider snapshot files from their live, machine-readable
public sources.

Only 4 of the 8 providers have a genuine machine-readable public API as their
source_reference (verified manually): Cloudflare, AWS CloudFront, Fastly, GitHub Pages. The
other 4 (Google Public DNS, Microsoft, OpenDNS, Quad9) have only human-readable documentation
pages as their source_reference - there is no structured source to safely automate against,
and their data is a small number of fixed, well-known resolver/service addresses that rarely
change. Those four remain manual: update their JSON files by hand and bump fetched_at when the
documented addresses actually change.

Never trusts an HTTP 200 alone: every downloaded payload is structurally validated (expected
keys present, at least one CIDR present, every CIDR actually parses) before anything is
written. On any validation failure, the existing committed file is left untouched. Writes are
atomic (temp file in the same directory, then os.replace).

Usage:
    python scripts/refresh_infrastructure_snapshots.py                  # refresh all 4
    python scripts/refresh_infrastructure_snapshots.py --provider fastly
    python scripts/refresh_infrastructure_snapshots.py --dry-run        # fetch + validate only
"""

from __future__ import annotations

import argparse
import ipaddress
import json
import sys
import tempfile
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

DATA_DIR = Path(__file__).resolve().parents[1] / "app" / "services" / "infrastructure" / "data"

REQUEST_TIMEOUT_SECONDS = 20
USER_AGENT = "ioc-workbench-infra-guard-refresh/1.0"

MANUAL_PROVIDERS = {
    "google_public_dns": "google_public_dns_ranges.json",
    "microsoft": "microsoft_ranges.json",
    "opendns": "opendns_ranges.json",
    "quad9": "quad9_ranges.json",
}


class SnapshotValidationError(Exception):
    """Raised when downloaded provider data fails structural validation - never written."""


def _fetch(url: str) -> bytes:
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    try:
        with urllib.request.urlopen(request, timeout=REQUEST_TIMEOUT_SECONDS) as response:
            if response.status != 200:
                raise SnapshotValidationError(f"unexpected HTTP status {response.status} from {url}")
            return response.read()
    except urllib.error.URLError as error:
        raise SnapshotValidationError(f"failed to fetch {url}: {error}") from error


def _now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _validate_cidrs(cidrs: list[str], *, label: str) -> list[str]:
    if not cidrs:
        raise SnapshotValidationError(f"{label}: parsed zero CIDRs - refusing to write")

    for cidr in cidrs:
        try:
            ipaddress.ip_network(cidr, strict=False)
        except ValueError as error:
            raise SnapshotValidationError(f"{label}: invalid CIDR {cidr!r}: {error}") from error

    return cidrs


# --- Cloudflare (source: cloudflare.com/ips-v4, cloudflare.com/ips-v6 - plain text) --------

def parse_cloudflare(ipv4_text: str, ipv6_text: str) -> list[str]:
    cidrs = [line.strip() for line in (ipv4_text + "\n" + ipv6_text).splitlines() if line.strip()]
    return _validate_cidrs(cidrs, label="Cloudflare")


def build_cloudflare_snapshot(ipv4_text: str, ipv6_text: str, *, existing: dict) -> dict:
    proxy_cidrs = parse_cloudflare(ipv4_text, ipv6_text)

    # The "1.1.1.1 Public DNS Resolver" service group is fixed, well-known Cloudflare resolver
    # data - it is not part of the ips-v4/ips-v6 CDN range feed, so there is no live source to
    # refresh it from. Preserve it unchanged rather than inventing a second fetch source.
    dns_service_group = next(
        (group for group in existing.get("services", []) if group.get("service") == "1.1.1.1 Public DNS Resolver"),
        None,
    )
    if dns_service_group is None:
        raise SnapshotValidationError(
            "Cloudflare: existing snapshot is missing the '1.1.1.1 Public DNS Resolver' "
            "service group to preserve - refusing to write an incomplete snapshot"
        )

    return {
        "provider": "Cloudflare",
        "source": "Cloudflare official IP ranges (cloudflare.com/ips-v4, cloudflare.com/ips-v6)",
        "source_reference": "https://www.cloudflare.com/ips-v4",
        "fetched_at": _now_iso(),
        "services": [
            {
                "service": "Cloudflare Proxy / CDN",
                "infrastructure_type": "cdn",
                "cidrs": proxy_cidrs,
            },
            dns_service_group,
        ],
    }


def refresh_cloudflare(existing: dict) -> dict:
    ipv4_text = _fetch("https://www.cloudflare.com/ips-v4").decode("utf-8")
    ipv6_text = _fetch("https://www.cloudflare.com/ips-v6").decode("utf-8")
    return build_cloudflare_snapshot(ipv4_text, ipv6_text, existing=existing)


# --- AWS CloudFront (source: ip-ranges.amazonaws.com/ip-ranges.json, filtered) --------------

def parse_aws_cloudfront(payload: dict) -> list[str]:
    prefixes = payload.get("prefixes")
    ipv6_prefixes = payload.get("ipv6_prefixes")
    if not isinstance(prefixes, list) or not isinstance(ipv6_prefixes, list):
        raise SnapshotValidationError("AWS CloudFront: response missing prefixes/ipv6_prefixes arrays")

    cidrs = [entry["ip_prefix"] for entry in prefixes if entry.get("service") == "CLOUDFRONT" and "ip_prefix" in entry]
    cidrs += [entry["ipv6_prefix"] for entry in ipv6_prefixes if entry.get("service") == "CLOUDFRONT" and "ipv6_prefix" in entry]
    return _validate_cidrs(cidrs, label="AWS CloudFront")


def build_aws_cloudfront_snapshot(payload: dict) -> dict:
    cidrs = parse_aws_cloudfront(payload)
    return {
        "provider": "Amazon",
        "source": "AWS published IP address ranges (ip-ranges.amazonaws.com/ip-ranges.json), filtered to service=CLOUDFRONT",
        "source_reference": "https://ip-ranges.amazonaws.com/ip-ranges.json",
        "fetched_at": _now_iso(),
        "services": [
            {
                "service": "Amazon CloudFront",
                "infrastructure_type": "cdn",
                "cidrs": cidrs,
            }
        ],
    }


def refresh_aws_cloudfront() -> dict:
    payload = json.loads(_fetch("https://ip-ranges.amazonaws.com/ip-ranges.json"))
    return build_aws_cloudfront_snapshot(payload)


# --- Fastly (source: api.fastly.com/public-ip-list) -----------------------------------------

def parse_fastly(payload: dict) -> list[str]:
    addresses = payload.get("addresses")
    ipv6_addresses = payload.get("ipv6_addresses")
    if not isinstance(addresses, list) or not isinstance(ipv6_addresses, list):
        raise SnapshotValidationError("Fastly: response missing addresses/ipv6_addresses arrays")

    return _validate_cidrs([*addresses, *ipv6_addresses], label="Fastly")


def build_fastly_snapshot(payload: dict) -> dict:
    cidrs = parse_fastly(payload)
    return {
        "provider": "Fastly",
        "source": "Fastly public IP list (api.fastly.com/public-ip-list)",
        "source_reference": "https://api.fastly.com/public-ip-list",
        "fetched_at": _now_iso(),
        "services": [
            {
                "service": "Fastly CDN / Edge",
                "infrastructure_type": "cdn",
                "cidrs": cidrs,
            }
        ],
    }


def refresh_fastly() -> dict:
    payload = json.loads(_fetch("https://api.fastly.com/public-ip-list"))
    return build_fastly_snapshot(payload)


# --- GitHub Pages (source: api.github.com/meta, "pages" key) --------------------------------

def parse_github_pages(payload: dict) -> list[str]:
    cidrs = payload.get("pages")
    if not isinstance(cidrs, list):
        raise SnapshotValidationError("GitHub Pages: response missing 'pages' array")

    return _validate_cidrs(cidrs, label="GitHub Pages")


def build_github_pages_snapshot(payload: dict) -> dict:
    cidrs = parse_github_pages(payload)
    return {
        "provider": "GitHub",
        "service": "GitHub Pages",
        "infrastructure_type": "shared_hosting",
        "source": 'GitHub Meta API ("pages" key)',
        "source_reference": "https://api.github.com/meta",
        "fetched_at": _now_iso(),
        "cidrs": cidrs,
    }


def refresh_github_pages() -> dict:
    payload = json.loads(_fetch("https://api.github.com/meta"))
    return build_github_pages_snapshot(payload)


# --- Orchestration ---------------------------------------------------------------------------

# name -> (data filename, refresh function, needs the existing snapshot passed in)
AUTOMATED_PROVIDERS = {
    "cloudflare": ("cloudflare_ranges.json", refresh_cloudflare, True),
    "cloudfront": ("cloudfront_ranges.json", refresh_aws_cloudfront, False),
    "fastly": ("fastly_ranges.json", refresh_fastly, False),
    "github_pages": ("github_pages_ranges.json", refresh_github_pages, False),
}


def write_snapshot_atomically(path: Path, snapshot: dict) -> None:
    directory = path.parent
    fd, tmp_path_str = tempfile.mkstemp(dir=directory, prefix=f".{path.name}.", suffix=".tmp")
    tmp_path = Path(tmp_path_str)
    try:
        with open(fd, "w", encoding="utf-8") as handle:
            json.dump(snapshot, handle, indent=2)
            handle.write("\n")
        tmp_path.replace(path)
    except BaseException:
        tmp_path.unlink(missing_ok=True)
        raise


def _count_cidrs(snapshot: dict) -> int:
    if "cidrs" in snapshot:
        return len(snapshot["cidrs"])
    return sum(len(group.get("cidrs", [])) for group in snapshot.get("services", []))


def refresh_one(name: str, *, dry_run: bool) -> None:
    filename, refresh_fn, needs_existing = AUTOMATED_PROVIDERS[name]
    path = DATA_DIR / filename
    existing = json.loads(path.read_text(encoding="utf-8"))

    print(f"[{name}] fetching live data...")
    snapshot = refresh_fn(existing) if needs_existing else refresh_fn()

    old_count = _count_cidrs(existing)
    new_count = _count_cidrs(snapshot)
    print(f"[{name}] validated OK - {old_count} -> {new_count} CIDRs")

    if dry_run:
        print(f"[{name}] --dry-run: not writing")
        return

    write_snapshot_atomically(path, snapshot)
    print(f"[{name}] wrote {path}")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument(
        "--provider",
        action="append",
        choices=sorted(AUTOMATED_PROVIDERS),
        help="Refresh only this provider (repeatable). Default: all automated providers.",
    )
    parser.add_argument("--dry-run", action="store_true", help="Fetch and validate but do not write.")
    args = parser.parse_args(argv)

    providers = args.provider or sorted(AUTOMATED_PROVIDERS)
    print(f"Manual-only providers (not touched by this script): {', '.join(sorted(MANUAL_PROVIDERS))}\n")

    failures = []
    for name in providers:
        try:
            refresh_one(name, dry_run=args.dry_run)
        except SnapshotValidationError as error:
            print(f"[{name}] FAILED (existing snapshot left untouched): {error}")
            failures.append(name)

    print()
    if failures:
        print(f"{len(failures)} provider(s) failed to refresh: {', '.join(failures)}")
        return 1

    print("Dry run complete - no files were written." if args.dry_run else "All requested providers refreshed successfully.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
