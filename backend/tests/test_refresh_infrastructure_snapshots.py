"""Tests for the Infrastructure Guard refresh script's PURE validation/parsing logic.

Deliberately network-free and deterministic: every test feeds synthetic "already downloaded"
payloads directly into the parse_*/build_*/write_snapshot_atomically functions. None of these
tests make a real HTTP request, and none of them touch the real committed snapshot files in
app/services/infrastructure/data/ - all writes go to pytest's tmp_path.
"""

import json
import sys
import urllib.request
from pathlib import Path

import pytest

sys.path.append(str(Path(__file__).resolve().parents[1]))
sys.path.append(str(Path(__file__).resolve().parents[1] / "scripts"))

import refresh_infrastructure_snapshots as refresh_module

from refresh_infrastructure_snapshots import (
    SnapshotValidationError,
    _canonical_cidr_set,
    _coverage_by_family,
    refresh_one,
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
        build_cloudflare_snapshot("173.245.48.0/20\n", "2400:cb00::/32\n", existing=broken_existing)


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
    payload = {
        "prefixes": [{"ip_prefix": "3.10.17.128/25", "service": "CLOUDFRONT"}],
        "ipv6_prefixes": [{"ipv6_prefix": "2600:9000::/28", "service": "CLOUDFRONT"}],
    }

    snapshot = build_aws_cloudfront_snapshot(payload)

    assert snapshot["provider"] == "Amazon"
    assert snapshot["services"] == [{
        "service": "Amazon CloudFront",
        "infrastructure_type": "cdn",
        "cidrs": ["3.10.17.128/25", "2600:9000::/28"],
    }]
    assert "fetched_at" in snapshot


# --- Fastly ----------------------------------------------------------------------------------

def test_fastly_combines_v4_and_v6_addresses():
    cidrs = parse_fastly({"addresses": ["23.235.32.0/20"], "ipv6_addresses": ["2a04:4e40::/32"]})
    assert cidrs == ["23.235.32.0/20", "2a04:4e40::/32"]


def test_fastly_rejects_malformed_payload():
    with pytest.raises(SnapshotValidationError, match="missing addresses"):
        parse_fastly({"unexpected": "shape"})


def test_fastly_snapshot_shape():
    snapshot = build_fastly_snapshot({
        "addresses": ["23.235.32.0/20"],
        "ipv6_addresses": ["2a04:4e40::/32"],
    })
    assert snapshot["provider"] == "Fastly"
    assert snapshot["services"][0]["cidrs"] == ["23.235.32.0/20", "2a04:4e40::/32"]


# --- GitHub Pages ------------------------------------------------------------------------------

def test_github_pages_reads_the_pages_key():
    cidrs = parse_github_pages({
        "pages": ["192.30.252.153/32", "185.199.108.153/32", "2606:50c0::/32"],
        "hooks": ["ignored"],
    })
    assert cidrs == ["192.30.252.153/32", "185.199.108.153/32", "2606:50c0::/32"]


def test_github_pages_rejects_missing_pages_key():
    with pytest.raises(SnapshotValidationError, match="missing 'pages'"):
        parse_github_pages({"hooks": ["1.2.3.4/32"]})


def test_github_pages_snapshot_shape_is_single_service_not_the_multi_service_format():
    snapshot = build_github_pages_snapshot({
        "pages": ["192.30.252.153/32", "2606:50c0:8000::153/128"]
    })
    assert snapshot["provider"] == "GitHub"
    assert snapshot["cidrs"] == ["192.30.252.153/32", "2606:50c0:8000::153/128"]
    assert "services" not in snapshot


# --- Cross-cutting: an invalid CIDR anywhere is rejected, not silently dropped ----------------

@pytest.mark.parametrize("bad_value", ["", "999.999.999.999/32", "not-a-cidr", "10.0.0.0/99"])
def test_any_provider_rejects_an_individual_malformed_cidr_rather_than_dropping_it(bad_value):
    with pytest.raises(SnapshotValidationError, match="invalid CIDR"):
        parse_aws_cloudfront({
            "prefixes": [{"ip_prefix": bad_value, "service": "CLOUDFRONT"}],
            "ipv6_prefixes": [],
        })


@pytest.mark.parametrize("bad_cidr", ["0.0.0.0/0", "::/0", "10.0.0.0/8", "127.0.0.1/32", "224.0.0.0/4"])
def test_provider_refresh_rejects_default_private_loopback_or_multicast_ranges(bad_cidr):
    with pytest.raises(SnapshotValidationError):
        parse_cloudflare(bad_cidr + "\n", "2606:4700::/32")


def test_fastly_rejects_response_missing_ipv6_contract_data():
    with pytest.raises(SnapshotValidationError, match="missing IPv6"):
        parse_fastly({"addresses": ["23.235.32.0/20"], "ipv6_addresses": []})


def test_github_pages_rejects_response_missing_ipv6_contract_data():
    with pytest.raises(SnapshotValidationError, match="missing IPv6"):
        parse_github_pages({"pages": ["192.30.252.153/32"]})


def test_replacement_of_one_ipv4_block_is_detected_when_counts_match():
    existing = {"cidrs": ["10.0.0.0/16"]}
    candidate = {"cidrs": ["10.1.0.0/16"]}

    assert _canonical_cidr_set(existing) != _canonical_cidr_set(candidate)
    assert _coverage_by_family(existing) == _coverage_by_family(candidate)


def test_overlapping_ipv4_and_ipv6_coverage_is_not_double_counted():
    snapshot = {
        "cidrs": [
            "10.0.0.0/8",
            "10.1.0.0/16",
            "2001:db8::/32",
            "2001:db8:1::/48",
        ]
    }

    coverage = _coverage_by_family(snapshot)

    assert coverage[4] == 16777216
    assert coverage[6] == 79228162514264337593543950336


def test_cloudflare_dns_service_metadata_is_preserved_during_cdn_refresh():
    existing = {
        **EXISTING_CLOUDFLARE_SNAPSHOT,
        "services": [
            EXISTING_CLOUDFLARE_SNAPSHOT["services"][0],
            {
                **EXISTING_CLOUDFLARE_SNAPSHOT["services"][1],
                "verified_at": "2026-12-01T00:00:00Z",
            },
        ],
    }

    snapshot = build_cloudflare_snapshot(
        "173.245.48.0/20\n",
        "2400:cb00::/32\n",
        existing=existing,
    )

    assert snapshot["services"][1]["verified_at"] == "2026-12-01T00:00:00Z"


def test_unexpected_provider_exception_does_not_stop_remaining_providers(
    tmp_path, monkeypatch, capsys
):
    attempted = []
    github_output = tmp_path / "failed-providers-output.txt"

    def fake_refresh_one(name, *, dry_run):
        attempted.append(name)
        if name == "cloudflare":
            raise RuntimeError("unexpected provider failure")

    monkeypatch.setattr(refresh_module, "refresh_one", fake_refresh_one)
    monkeypatch.setenv("GITHUB_OUTPUT", str(github_output.resolve()))

    exit_code = refresh_module.main(["--provider", "cloudflare", "--provider", "fastly"])

    assert exit_code == 1
    assert attempted == ["cloudflare", "fastly"]
    assert "unexpected provider failure" in capsys.readouterr().out
    assert github_output.read_text(encoding="utf-8") == "failed_providers=cloudflare\n"


def test_github_meta_fetch_uses_token_only_for_official_api_without_redirects(monkeypatch):
    seen = {}

    class FakeResponse:
        status = 200

        def __enter__(self):
            return self

        def __exit__(self, *_args):
            return False

        def read(self):
            return b'{"pages":[]}'

    class FakeOpener:
        def open(self, request, *, timeout):
            seen["request"] = request
            seen["timeout"] = timeout
            return FakeResponse()

    def fake_build_opener(handler):
        seen["redirect_handler"] = handler
        return FakeOpener()

    monkeypatch.setattr(urllib.request, "build_opener", fake_build_opener)

    response = refresh_module._fetch(
        refresh_module.GITHUB_META_API_URL,
        github_api_token="ephemeral-test-token",
    )

    assert response == b'{"pages":[]}'
    request = seen["request"]
    assert request.full_url == refresh_module.GITHUB_META_API_URL
    assert request.get_header("Authorization") == "Bearer ephemeral-test-token"
    assert seen["timeout"] == refresh_module.REQUEST_TIMEOUT_SECONDS
    with pytest.raises(SnapshotValidationError, match="redirect refused"):
        seen["redirect_handler"].redirect_request(
            request, None, 302, "Found", {}, "https://untrusted.example/meta"
        )

    with pytest.raises(SnapshotValidationError, match="only be used"):
        refresh_module._fetch(
            "https://api.fastly.com/public-ip-list",
            github_api_token="ephemeral-test-token",
        )


def test_github_meta_fetch_without_token_stays_unauthenticated(monkeypatch):
    seen = {}

    class FakeResponse:
        status = 200

        def __enter__(self):
            return self

        def __exit__(self, *_args):
            return False

        def read(self):
            return b'{"pages":[]}'

    def fake_urlopen(request, *, timeout):
        seen["request"] = request
        seen["timeout"] = timeout
        return FakeResponse()

    monkeypatch.setattr(urllib.request, "urlopen", fake_urlopen)

    assert refresh_module._fetch(refresh_module.GITHUB_META_API_URL) == b'{"pages":[]}'
    assert seen["request"].get_header("Authorization") is None
    assert seen["timeout"] == refresh_module.REQUEST_TIMEOUT_SECONDS


def test_unchanged_fresh_cloudflare_data_does_not_write(tmp_path, monkeypatch, capsys):
    target = tmp_path / "cloudflare_ranges.json"
    target.write_text(json.dumps({
        **EXISTING_CLOUDFLARE_SNAPSHOT,
        "fetched_at": "2099-01-01T00:00:00Z",
    }), encoding="utf-8")
    original = target.read_text(encoding="utf-8")
    monkeypatch.setattr(refresh_module, "DATA_DIR", tmp_path)
    monkeypatch.setitem(
        refresh_module.AUTOMATED_PROVIDERS,
        "cloudflare",
        (
            "cloudflare_ranges.json",
            lambda existing: json.loads(json.dumps(existing)),
            True,
        ),
    )

    refresh_one("cloudflare", dry_run=False)

    assert target.read_text(encoding="utf-8") == original
    assert "unchanged data remains sufficiently fresh - no write" in capsys.readouterr().out


def test_dry_run_never_writes_or_advances_fetched_at(tmp_path, monkeypatch):
    target = tmp_path / "cloudflare_ranges.json"
    target.write_text(json.dumps(EXISTING_CLOUDFLARE_SNAPSHOT), encoding="utf-8")
    original = target.read_text(encoding="utf-8")
    monkeypatch.setattr(refresh_module, "DATA_DIR", tmp_path)
    monkeypatch.setitem(
        refresh_module.AUTOMATED_PROVIDERS,
        "cloudflare",
        (
            "cloudflare_ranges.json",
            lambda existing: json.loads(json.dumps(existing)),
            True,
        ),
    )

    refresh_one("cloudflare", dry_run=True)

    assert target.read_text(encoding="utf-8") == original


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
