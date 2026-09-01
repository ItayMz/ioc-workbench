"""Tests for the Infrastructure Guard refresh script's PURE validation/parsing logic.

Deliberately network-free and deterministic: every test feeds synthetic "already downloaded"
payloads directly into the parse_*/build_*/write_snapshot_atomically functions. None of these
tests make a real HTTP request, and none of them touch the real committed snapshot files in
app/services/infrastructure/data/ - all writes go to pytest's tmp_path.
"""

import json
import sys
from pathlib import Path

import pytest

sys.path.append(str(Path(__file__).resolve().parents[1]))
sys.path.append(str(Path(__file__).resolve().parents[1] / "scripts"))

from refresh_infrastructure_snapshots import (
    SnapshotValidationError,
    build_aws_cloudfront_snapshot,
    build_cloudflare_snapshot,
    build_fastly_snapshot,
    build_github_pages_snapshot,
    parse_aws_cloudfront,
    parse_cloudflare,
    parse_fastly,
    parse_github_pages,
    write_snapshot_atomically,
)

EXISTING_CLOUDFLARE_SNAPSHOT = {
    "provider": "Cloudflare",
    "source": "old",
    "source_reference": "https://www.cloudflare.com/ips-v4",
    "fetched_at": "2020-01-01T00:00:00Z",
    "services": [
        {"service": "Cloudflare Proxy / CDN", "infrastructure_type": "cdn", "cidrs": ["1.2.3.0/24"]},
        {"service": "1.1.1.1 Public DNS Resolver", "infrastructure_type": "public_dns", "cidrs": ["1.1.1.1/32", "1.0.0.1/32"]},
    ],
}


# --- Cloudflare --------------------------------------------------------------------------

def test_cloudflare_parses_and_merges_ipv4_and_ipv6_text():
    cidrs = parse_cloudflare("173.245.48.0/20\n103.21.244.0/22\n", "2400:cb00::/32\n")
    assert cidrs == ["173.245.48.0/20", "103.21.244.0/22", "2400:cb00::/32"]


def test_cloudflare_rejects_empty_response():
    with pytest.raises(SnapshotValidationError, match="zero CIDRs"):
        parse_cloudflare("", "")


def test_cloudflare_rejects_invalid_cidr():
    with pytest.raises(SnapshotValidationError, match="invalid CIDR"):
        parse_cloudflare("not-a-cidr\n", "")


def test_cloudflare_snapshot_preserves_the_public_dns_service_group_unchanged():
    snapshot = build_cloudflare_snapshot("173.245.48.0/20\n", "2400:cb00::/32\n", existing=EXISTING_CLOUDFLARE_SNAPSHOT)

    assert snapshot["provider"] == "Cloudflare"
    assert len(snapshot["services"]) == 2
    assert snapshot["services"][0]["service"] == "Cloudflare Proxy / CDN"
    assert snapshot["services"][0]["cidrs"] == ["173.245.48.0/20", "2400:cb00::/32"]
    # The DNS resolver group is byte-for-byte the same object/content as the existing snapshot -
    # never regenerated from a fetch, since there is no live source for it.
    assert snapshot["services"][1] == EXISTING_CLOUDFLARE_SNAPSHOT["services"][1]


def test_cloudflare_refuses_to_write_if_existing_snapshot_is_missing_the_dns_group():
    broken_existing = {"services": [{"service": "Cloudflare Proxy / CDN", "cidrs": ["1.2.3.0/24"]}]}

    with pytest.raises(SnapshotValidationError, match="1.1.1.1 Public DNS Resolver"):
        build_cloudflare_snapshot("173.245.48.0/20\n", "", existing=broken_existing)


# --- AWS CloudFront ------------------------------------------------------------------------

def test_aws_cloudfront_filters_to_cloudfront_service_only():
    payload = {
        "prefixes": [
            {"ip_prefix": "3.10.17.128/25", "service": "CLOUDFRONT"},
            {"ip_prefix": "10.0.0.0/8", "service": "EC2"},
        ],
        "ipv6_prefixes": [
            {"ipv6_prefix": "2600:9000::/28", "service": "CLOUDFRONT"},
            {"ipv6_prefix": "2600:1f00::/24", "service": "S3"},
        ],
    }

    cidrs = parse_aws_cloudfront(payload)

    assert cidrs == ["3.10.17.128/25", "2600:9000::/28"]


def test_aws_cloudfront_rejects_missing_prefixes_key():
    with pytest.raises(SnapshotValidationError, match="missing prefixes"):
        parse_aws_cloudfront({"ipv6_prefixes": []})


def test_aws_cloudfront_rejects_payload_with_zero_cloudfront_entries():
    payload = {"prefixes": [{"ip_prefix": "10.0.0.0/8", "service": "EC2"}], "ipv6_prefixes": []}

    with pytest.raises(SnapshotValidationError, match="zero CIDRs"):
        parse_aws_cloudfront(payload)


def test_aws_cloudfront_snapshot_shape():
    payload = {"prefixes": [{"ip_prefix": "3.10.17.128/25", "service": "CLOUDFRONT"}], "ipv6_prefixes": []}

    snapshot = build_aws_cloudfront_snapshot(payload)

    assert snapshot["provider"] == "Amazon"
    assert snapshot["services"] == [{"service": "Amazon CloudFront", "infrastructure_type": "cdn", "cidrs": ["3.10.17.128/25"]}]
    assert "fetched_at" in snapshot


# --- Fastly ----------------------------------------------------------------------------------

def test_fastly_combines_v4_and_v6_addresses():
    cidrs = parse_fastly({"addresses": ["23.235.32.0/20"], "ipv6_addresses": ["2a04:4e40::/32"]})
    assert cidrs == ["23.235.32.0/20", "2a04:4e40::/32"]


def test_fastly_rejects_malformed_payload():
    with pytest.raises(SnapshotValidationError, match="missing addresses"):
        parse_fastly({"unexpected": "shape"})


def test_fastly_snapshot_shape():
    snapshot = build_fastly_snapshot({"addresses": ["23.235.32.0/20"], "ipv6_addresses": []})
    assert snapshot["provider"] == "Fastly"
    assert snapshot["services"][0]["cidrs"] == ["23.235.32.0/20"]


# --- GitHub Pages ------------------------------------------------------------------------------

def test_github_pages_reads_the_pages_key():
    cidrs = parse_github_pages({"pages": ["192.30.252.153/32", "185.199.108.153/32"], "hooks": ["ignored"]})
    assert cidrs == ["192.30.252.153/32", "185.199.108.153/32"]


def test_github_pages_rejects_missing_pages_key():
    with pytest.raises(SnapshotValidationError, match="missing 'pages'"):
        parse_github_pages({"hooks": ["1.2.3.4/32"]})


def test_github_pages_snapshot_shape_is_single_service_not_the_multi_service_format():
    snapshot = build_github_pages_snapshot({"pages": ["192.30.252.153/32"]})
    assert snapshot["provider"] == "GitHub"
    assert snapshot["cidrs"] == ["192.30.252.153/32"]
    assert "services" not in snapshot


# --- Cross-cutting: an invalid CIDR anywhere is rejected, not silently dropped ----------------

@pytest.mark.parametrize("bad_value", ["", "999.999.999.999/32", "not-a-cidr", "10.0.0.0/99"])
def test_any_provider_rejects_an_individual_malformed_cidr_rather_than_dropping_it(bad_value):
    with pytest.raises(SnapshotValidationError, match="invalid CIDR"):
        parse_aws_cloudfront({
            "prefixes": [{"ip_prefix": bad_value, "service": "CLOUDFRONT"}],
            "ipv6_prefixes": [],
        })


# --- Atomic write behavior -----------------------------------------------------------------

def test_write_snapshot_atomically_writes_valid_json_matching_the_input(tmp_path):
    target = tmp_path / "example_ranges.json"
    snapshot = {"provider": "Example", "cidrs": ["1.2.3.0/24"]}

    write_snapshot_atomically(target, snapshot)

    assert json.loads(target.read_text(encoding="utf-8")) == snapshot


def test_write_snapshot_atomically_leaves_no_stray_temp_file_on_success(tmp_path):
    target = tmp_path / "example_ranges.json"
    write_snapshot_atomically(target, {"provider": "Example", "cidrs": ["1.2.3.0/24"]})

    remaining = list(tmp_path.iterdir())
    assert remaining == [target]


def test_write_snapshot_atomically_never_partially_overwrites_an_existing_file_on_failure(tmp_path, monkeypatch):
    target = tmp_path / "example_ranges.json"
    original_content = '{"provider": "Original", "cidrs": ["9.9.9.0/24"]}'
    target.write_text(original_content, encoding="utf-8")

    def _boom(*_args, **_kwargs):
        raise RuntimeError("simulated failure mid-write")

    monkeypatch.setattr(json, "dump", _boom)

    with pytest.raises(RuntimeError):
        write_snapshot_atomically(target, {"provider": "New", "cidrs": ["1.2.3.0/24"]})

    # The original committed-file content must be completely untouched, and no leftover .tmp
    # file should remain in the directory.
    assert target.read_text(encoding="utf-8") == original_content
    assert list(tmp_path.iterdir()) == [target]
