#!/usr/bin/env python
"""Refreshes Infrastructure Guard provider snapshot files from their live, machine-readable
public sources.

Only 4 of the 8 providers have a genuine machine-readable public API as their
source_reference (verified manually): Cloudflare, AWS CloudFront, Fastly, GitHub Pages. The
other 3 (Google Public DNS, OpenDNS, Quad9) have only human-readable documentation
pages as their source_reference - there is no structured source to safely automate against,
and their data is a small number of fixed, well-known resolver/service addresses that rarely
change. Those three remain manual: update their JSON files by hand and bump fetched_at when the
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
import os
import sys
import tempfile
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.services.infrastructure.snapshot_validation import (
    SnapshotValidationError,
    validate_public_cidrs,
)
try:
    from app.services.infrastructure.freshness import get_dynamic_max_snapshot_age_days
except ImportError:
    get_dynamic_max_snapshot_age_days = lambda: 14

DATA_DIR = Path(__file__).resolve().parents[1] / "app" / "services" / "infrastructure" / "data"

REQUEST_TIMEOUT_SECONDS = 20
USER_AGENT = "ioc-workbench-infra-guard-refresh/1.0"
METADATA_RENEWAL_DAYS_BEFORE_EXPIRY = 7
GITHUB_META_API_URL = "https://api.github.com/meta"

MANUAL_PROVIDERS = {
    "google_public_dns": "google_public_dns_ranges.json",
    "opendns": "opendns_ranges.json",
    "quad9": "quad9_ranges.json",
}


class _RejectAuthenticatedRedirect(urllib.request.HTTPRedirectHandler):
    handler_order = 490

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise SnapshotValidationError(
            "redirect refused for authenticated GitHub Meta API request"
        )


def _fetch(url: str, *, github_api_token: str | None = None) -> bytes:
    headers = {"User-Agent": USER_AGENT}
    opener = None
    if github_api_token:
        if url != GITHUB_META_API_URL:
            raise SnapshotValidationError(
                "GitHub API token may only be used with the official GitHub Meta API"
            )
        headers.update({
            "Accept": "application/vnd.github+json",
            "Authorization": f"Bearer {github_api_token}",
            "X-GitHub-Api-Version": "2022-11-28",
        })
        opener = urllib.request.build_opener(_RejectAuthenticatedRedirect())

    request = urllib.request.Request(url, headers=headers)
    try:
        response_context = (
            opener.open(request, timeout=REQUEST_TIMEOUT_SECONDS)
            if opener is not None
            else urllib.request.urlopen(request, timeout=REQUEST_TIMEOUT_SECONDS)
        )
        with response_context as response:
            if response.status != 200:
                raise SnapshotValidationError(f"unexpected HTTP status {response.status} from {url}")
            return response.read()
    except TimeoutError as error:
        raise SnapshotValidationError(f"timed out fetching {url}: {error}") from error
    except urllib.error.HTTPError as error:
        raise SnapshotValidationError(
            f"HTTP {error.code} fetching {url}: {error.reason}"
        ) from error
    except urllib.error.URLError as error:
        raise SnapshotValidationError(f"failed to fetch {url}: {error}") from error


def _now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _validate_cidrs(cidrs: list[str], *, label: str) -> list[str]:
    if not isinstance(cidrs, list) or not cidrs:
        raise SnapshotValidationError(f"{label}: parsed zero CIDRs - refusing to write")

    validated = validate_public_cidrs(cidrs, label=label)

    return validated


def _require_address_families(cidrs: list[str], *, label: str, require_ipv4: bool = True, require_ipv6: bool = True) -> None:
    networks = [ipaddress.ip_network(cidr, strict=False) for cidr in cidrs]
    if require_ipv4 and not any(network.version == 4 for network in networks):
        raise SnapshotValidationError(f"{label}: incomplete response - missing IPv4 CIDRs")
    if require_ipv6 and not any(network.version == 6 for network in networks):
        raise SnapshotValidationError(f"{label}: incomplete response - missing IPv6 CIDRs")


# --- Cloudflare (source: cloudflare.com/ips-v4, cloudflare.com/ips-v6 - plain text) --------

def parse_cloudflare(ipv4_text: str, ipv6_text: str) -> list[str]:
    cidrs = [line.strip() for line in (ipv4_text + "\n" + ipv6_text).splitlines() if line.strip()]
    validated = _validate_cidrs(cidrs, label="Cloudflare")
    _require_address_families(validated, label="Cloudflare")
    return validated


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
    try:
        ipv4_text = _fetch("https://www.cloudflare.com/ips-v4").decode("utf-8")
        ipv6_text = _fetch("https://www.cloudflare.com/ips-v6").decode("utf-8")
    except UnicodeDecodeError as error:
        raise SnapshotValidationError(f"Cloudflare response is not valid UTF-8: {error}") from error
    return build_cloudflare_snapshot(ipv4_text, ipv6_text, existing=existing)


# --- AWS CloudFront (source: ip-ranges.amazonaws.com/ip-ranges.json, filtered) --------------

def parse_aws_cloudfront(payload: dict) -> list[str]:
    if not isinstance(payload, dict):
        raise SnapshotValidationError("AWS CloudFront: response must be a JSON object")
    prefixes = payload.get("prefixes")
    ipv6_prefixes = payload.get("ipv6_prefixes")
    if not isinstance(prefixes, list) or not isinstance(ipv6_prefixes, list):
        raise SnapshotValidationError("AWS CloudFront: response missing prefixes/ipv6_prefixes arrays")

    cidrs = [
        entry["ip_prefix"]
        for entry in prefixes
        if isinstance(entry, dict)
        and entry.get("service") == "CLOUDFRONT"
        and isinstance(entry.get("ip_prefix"), str)
    ]
    cidrs += [
        entry["ipv6_prefix"]
        for entry in ipv6_prefixes
        if isinstance(entry, dict)
        and entry.get("service") == "CLOUDFRONT"
        and isinstance(entry.get("ipv6_prefix"), str)
    ]
    validated = _validate_cidrs(cidrs, label="AWS CloudFront")
    _require_address_families(validated, label="AWS CloudFront")
    return validated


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
    try:
        payload = json.loads(_fetch("https://ip-ranges.amazonaws.com/ip-ranges.json").decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as error:
        raise SnapshotValidationError(f"AWS CloudFront: malformed response: {error}") from error
    return build_aws_cloudfront_snapshot(payload)


# --- Fastly (source: api.fastly.com/public-ip-list) -----------------------------------------

def parse_fastly(payload: dict) -> list[str]:
    if not isinstance(payload, dict):
        raise SnapshotValidationError("Fastly: response must be a JSON object")
    addresses = payload.get("addresses")
    ipv6_addresses = payload.get("ipv6_addresses")
    if not isinstance(addresses, list) or not isinstance(ipv6_addresses, list):
        raise SnapshotValidationError("Fastly: response missing addresses/ipv6_addresses arrays")

    validated = _validate_cidrs([*addresses, *ipv6_addresses], label="Fastly")
    _require_address_families(validated, label="Fastly")
    return validated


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
    try:
        payload = json.loads(_fetch("https://api.fastly.com/public-ip-list").decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as error:
        raise SnapshotValidationError(f"Fastly: malformed response: {error}") from error
    return build_fastly_snapshot(payload)


# --- GitHub Pages (source: api.github.com/meta, "pages" key) --------------------------------

def parse_github_pages(payload: dict) -> list[str]:
    if not isinstance(payload, dict):
        raise SnapshotValidationError("GitHub Pages: response must be a JSON object")
    cidrs = payload.get("pages")
    if not isinstance(cidrs, list):
        raise SnapshotValidationError("GitHub Pages: response missing 'pages' array")

    validated = _validate_cidrs(cidrs, label="GitHub Pages")
    _require_address_families(validated, label="GitHub Pages")
    return validated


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


def refresh_github_pages(*, github_api_token: str | None = None) -> dict:
    try:
        payload = json.loads(
            _fetch(GITHUB_META_API_URL, github_api_token=github_api_token).decode("utf-8")
        )
    except (UnicodeDecodeError, json.JSONDecodeError) as error:
        raise SnapshotValidationError(f"GitHub Pages: malformed response: {error}") from error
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


def _snapshot_cidrs(snapshot: dict) -> list[str]:
    if "cidrs" in snapshot:
        return list(snapshot["cidrs"])
    return [
        cidr
        for group in snapshot.get("services", [])
        for cidr in group.get("cidrs", [])
    ]


def _canonical_cidr_set(snapshot: dict) -> set[str]:
    canonical: set[str] = set()
    for cidr in _snapshot_cidrs(snapshot):
        try:
            canonical.add(str(ipaddress.ip_network(cidr, strict=False)))
        except ValueError:
            continue
    return canonical


def _coverage_by_family(snapshot: dict) -> dict[int, int]:
    coverage = {4: 0, 6: 0}
    by_family: dict[int, list] = {4: [], 6: []}
    for cidr in _snapshot_cidrs(snapshot):
        try:
            network = ipaddress.ip_network(cidr, strict=False)
            by_family[network.version].append(network)
        except ValueError:
            continue
    for version, networks in by_family.items():
        coverage[version] = sum(
            network.num_addresses
            for network in ipaddress.collapse_addresses(networks)
        )
    return coverage


def _coverage_cidr_count(snapshot: dict) -> int:
    cidrs = _snapshot_cidrs(snapshot)
    total = 0
    for cidr in cidrs:
        try:
            total += ipaddress.ip_network(cidr, strict=False).num_addresses
        except ValueError:
            continue
    return total


def refresh_one(name: str, *, dry_run: bool) -> None:
    filename, refresh_fn, needs_existing = AUTOMATED_PROVIDERS[name]
    path = DATA_DIR / filename
    try:
        existing = json.loads(path.read_text(encoding="utf-8"))
    except UnicodeDecodeError as error:
        raise SnapshotValidationError(f"{name}: existing snapshot is not valid UTF-8: {error}") from error
    except json.JSONDecodeError as error:
        raise SnapshotValidationError(f"{name}: existing snapshot is malformed JSON: {error}") from error
    except OSError as error:
        raise SnapshotValidationError(f"{name}: could not read existing snapshot: {error}") from error

    print(f"[{name}] fetching live data...")
    if name == "github_pages":
        snapshot = refresh_fn(
            github_api_token=os.environ.get("INFRA_GUARD_GITHUB_API_TOKEN")
        )
    else:
        snapshot = refresh_fn(existing) if needs_existing else refresh_fn()

    old_count = _count_cidrs(existing)
    new_count = _count_cidrs(snapshot)
    print(f"[{name}] validated OK - {old_count} -> {new_count} CIDRs")
    old_cidrs = _canonical_cidr_set(existing)
    new_cidrs = _canonical_cidr_set(snapshot)
    added_cidrs = sorted(new_cidrs - old_cidrs)
    removed_cidrs = sorted(old_cidrs - new_cidrs)
    old_coverage = _coverage_by_family(existing)
    new_coverage = _coverage_by_family(snapshot)
    if added_cidrs or removed_cidrs:
        print(
            f"[{name}] REVIEW: provider dataset change detected "
            f"(added={len(added_cidrs)}, removed={len(removed_cidrs)}, "
            f"IPv4 {old_coverage[4]} -> {new_coverage[4]}, "
            f"IPv6 {old_coverage[6]} -> {new_coverage[6]} addresses)"
        )
        if added_cidrs:
            print(f"[{name}] REVIEW added CIDRs: {', '.join(added_cidrs)}")
        if removed_cidrs:
            print(f"[{name}] REVIEW removed CIDRs: {', '.join(removed_cidrs)}")
    elif old_coverage != new_coverage:
        print(
            f"[{name}] REVIEW: overlapping CIDR normalization changed coverage "
            f"(IPv4 {old_coverage[4]} -> {new_coverage[4]}, "
            f"IPv6 {old_coverage[6]} -> {new_coverage[6]} addresses)"
        )

    if dry_run:
        print(f"[{name}] --dry-run: not writing")
        return

    cidr_changed = bool(added_cidrs or removed_cidrs)
    if not cidr_changed:
        try:
            existing_fetched_at = datetime.strptime(
                existing["fetched_at"], "%Y-%m-%dT%H:%M:%SZ"
            ).replace(tzinfo=timezone.utc)
            age_days = (
                datetime.now(timezone.utc) - existing_fetched_at
            ).total_seconds() / 86400
            dynamic_max_age = get_dynamic_max_snapshot_age_days()
            renewal_threshold = dynamic_max_age - METADATA_RENEWAL_DAYS_BEFORE_EXPIRY
            if age_days < renewal_threshold:
                print(f"[{name}] unchanged data remains sufficiently fresh - no write")
                return
        except (KeyError, ValueError, TypeError):
            pass
        print(f"[{name}] unchanged data reached renewal window - refreshing verified metadata")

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
        except Exception as error:
            print(f"[{name}] FAILED (existing snapshot left untouched): {error}")
            failures.append(name)

    github_output = os.environ.get("GITHUB_OUTPUT")
    if github_output:
        with open(github_output, "a", encoding="utf-8") as output:
            output.write(f"failed_providers={','.join(failures)}\n")

    print()
    if failures:
        print(f"{len(failures)} provider(s) failed to refresh: {', '.join(failures)}")
        return 1

    print("Dry run complete - no files were written." if args.dry_run else "All requested providers refreshed successfully.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
