from pathlib import Path
import ipaddress
import json
import sys

import pytest

sys.path.append(str(Path(__file__).resolve().parents[1]))

from app.enums.blocking_assessment import BlockingAssessment
from app.enums.indicator_type import IndicatorType
from app.enums.infrastructure_type import InfrastructureType
from app.models.ioc import ParsedIOC
from app.routes.parse import ParseRequest, parse_bulk_iocs
from app.services.infrastructure import guard
from app.services.infrastructure.providers.base import ProviderRange
from app.services.infrastructure.providers.cloudflare import CloudflareProvider
from app.services.infrastructure.providers.cloudfront import AWSCloudFrontProvider
from app.services.infrastructure.providers.fastly import FastlyProvider
from app.services.infrastructure.providers.github import GitHubPagesProvider
from app.services.infrastructure.providers.google_public_dns import GooglePublicDnsProvider
from app.services.infrastructure.providers.microsoft import MicrosoftProvider
from app.services.infrastructure.providers.opendns import OpenDnsProvider
from app.services.infrastructure.providers.quad9 import Quad9Provider


def _ip(value: str) -> ParsedIOC:
    return ParsedIOC(
        original_value=value,
        refanged_value=value,
        indicator_type=IndicatorType.IP_ADDRESS,
        valid=True,
    )


def _domain(value: str) -> ParsedIOC:
    return ParsedIOC(
        original_value=value,
        refanged_value=value,
        indicator_type=IndicatorType.DOMAIN_NAME,
        valid=True,
    )


GITHUB_PAGES_IPV4 = "185.199.108.153"
GITHUB_PAGES_IPV6 = "2606:50c0:8000::153"


def test_github_pages_ipv4_matches_acceptance_case():
    result = guard.assess_indicators([_ip(GITHUB_PAGES_IPV4)])

    assessment = result[GITHUB_PAGES_IPV4]
    assert assessment.provider == "GitHub"
    assert assessment.service == "GitHub Pages"
    assert assessment.infrastructure_type is InfrastructureType.SHARED_HOSTING
    assert assessment.confidence.value == "high"
    assert assessment.blocking_assessment is BlockingAssessment.NOT_RECOMMENDED
    assert assessment.matched_prefix == f"{GITHUB_PAGES_IPV4}/32"
    assert "GitHub" in assessment.source
    assert "shared" in assessment.reason.lower()


def test_github_pages_ipv6_matches_when_present_in_official_snapshot():
    result = guard.assess_indicators([_ip(GITHUB_PAGES_IPV6)])

    assessment = result[GITHUB_PAGES_IPV6]
    assert assessment.provider == "GitHub"
    assert assessment.blocking_assessment is BlockingAssessment.NOT_RECOMMENDED
    assert assessment.matched_prefix == f"{GITHUB_PAGES_IPV6}/128"


def test_all_documented_github_pages_ipv4_addresses_match():
    addresses = [
        "192.30.252.153",
        "192.30.252.154",
        "185.199.108.153",
        "185.199.109.153",
        "185.199.110.153",
        "185.199.111.153",
    ]

    result = guard.assess_indicators([_ip(address) for address in addresses])

    for address in addresses:
        assert result[address].blocking_assessment is BlockingAssessment.NOT_RECOMMENDED


def test_address_immediately_outside_range_does_not_match():
    result = guard.assess_indicators([_ip("185.199.108.154")])

    assessment = result["185.199.108.154"]
    assert assessment.blocking_assessment is BlockingAssessment.UNKNOWN
    assert assessment.infrastructure_type is InfrastructureType.UNKNOWN
    assert assessment.provider is None
    assert assessment.confidence is None


def test_unknown_ip_has_null_confidence_and_unknown_assessment():
    result = guard.assess_indicators([_ip("203.0.113.77")])

    assessment = result["203.0.113.77"]
    assert assessment.confidence is None
    assert assessment.blocking_assessment is BlockingAssessment.UNKNOWN
    assert assessment.infrastructure_type is InfrastructureType.UNKNOWN
    assert assessment.provider is None
    assert assessment.service is None
    assert assessment.reason is None


def test_non_ip_ioc_is_unaffected_and_receives_no_entry():
    result = guard.assess_indicators([_domain("example.com")])

    assert result == {}


def test_malformed_provider_data_does_not_escape_the_enrichment_boundary(tmp_path, monkeypatch):
    malformed_path = tmp_path / "malformed.json"
    malformed_path.write_text("{not valid json", encoding="utf-8")
    monkeypatch.setattr("app.services.infrastructure.providers.github._DATA_PATH", malformed_path)
    monkeypatch.setattr("app.services.infrastructure.providers.cloudflare._DATA_PATH", malformed_path)
    monkeypatch.setattr("app.services.infrastructure.providers.fastly._DATA_PATH", malformed_path)
    monkeypatch.setattr("app.services.infrastructure.providers.microsoft._DATA_PATH", malformed_path)
    monkeypatch.setattr("app.services.infrastructure.providers.cloudfront._DATA_PATH", malformed_path)
    monkeypatch.setattr("app.services.infrastructure.providers.google_public_dns._DATA_PATH", malformed_path)
    monkeypatch.setattr("app.services.infrastructure.providers.quad9._DATA_PATH", malformed_path)
    monkeypatch.setattr("app.services.infrastructure.providers.opendns._DATA_PATH", malformed_path)

    result = guard.assess_indicators([_ip(GITHUB_PAGES_IPV4)])

    assert result == {}


def test_one_provider_failing_does_not_blind_the_others(monkeypatch):
    def _raise_missing(*_args, **_kwargs):
        raise FileNotFoundError("github snapshot missing")

    monkeypatch.setattr(GitHubPagesProvider, "load_ranges", _raise_missing)

    result = guard.assess_indicators([_ip(GITHUB_PAGES_IPV4), _ip("104.16.123.96")])

    # GitHub's own data is unavailable, so its IP can no longer be confirmed as GitHub Pages,
    # but Cloudflare's provider still loaded and correctly classifies the other address.
    assert result[GITHUB_PAGES_IPV4].blocking_assessment is BlockingAssessment.UNKNOWN
    assert result["104.16.123.96"].provider == "Cloudflare"


def test_missing_provider_data_does_not_break_parse(monkeypatch):
    def _raise_missing(*_args, **_kwargs):
        raise FileNotFoundError("snapshot missing")

    monkeypatch.setattr(GitHubPagesProvider, "load_ranges", _raise_missing)
    monkeypatch.setattr(CloudflareProvider, "load_ranges", _raise_missing)
    monkeypatch.setattr(FastlyProvider, "load_ranges", _raise_missing)
    monkeypatch.setattr(MicrosoftProvider, "load_ranges", _raise_missing)
    monkeypatch.setattr(AWSCloudFrontProvider, "load_ranges", _raise_missing)
    monkeypatch.setattr(GooglePublicDnsProvider, "load_ranges", _raise_missing)
    monkeypatch.setattr(Quad9Provider, "load_ranges", _raise_missing)
    monkeypatch.setattr(OpenDnsProvider, "load_ranges", _raise_missing)

    response = parse_bulk_iocs(ParseRequest(raw_text=GITHUB_PAGES_IPV4))

    assert response.total_count == 1
    assert response.valid_count == 1
    assert response.infrastructure == {}


def test_parse_still_succeeds_if_enrichment_raises_unexpectedly(monkeypatch):
    def _raise(_indicators):
        raise RuntimeError("boom")

    monkeypatch.setattr("app.routes.parse.assess_indicators", _raise)

    response = parse_bulk_iocs(ParseRequest(raw_text="https://example.com 8.8.8.8"))

    assert response.total_count == 2
    assert response.valid_count == 2
    assert response.infrastructure == {}
    assert response.indicators[0].indicator_type is not None


def test_parsed_ip_receives_infrastructure_context_via_parse_endpoint():
    response = parse_bulk_iocs(ParseRequest(raw_text=GITHUB_PAGES_IPV4))

    assert GITHUB_PAGES_IPV4 in response.infrastructure
    assert response.infrastructure[GITHUB_PAGES_IPV4].blocking_assessment is BlockingAssessment.NOT_RECOMMENDED


def test_synthetic_overlapping_ranges_use_longest_prefix_match():
    broad = ProviderRange(
        network="10.0.0.0/8",
        provider="Broad",
        service="Broad Range",
        infrastructure_type=InfrastructureType.CLOUD_COMPUTE,
        source="synthetic",
        source_reference=None,
        data_timestamp="2026-01-01T00:00:00Z",
    )
    specific = ProviderRange(
        network="10.0.0.0/24",
        provider="Specific",
        service="Specific Range",
        infrastructure_type=InfrastructureType.SHARED_HOSTING,
        source="synthetic",
        source_reference=None,
        data_timestamp="2026-01-01T00:00:00Z",
    )

    import ipaddress

    match = guard._select_best_match(ipaddress.ip_address("10.0.0.5"), [broad, specific])

    assert match is specific


def test_github_pages_snapshot_shape_matches_provider_expectations():
    snapshot_path = (
        Path(__file__).resolve().parents[1]
        / "app"
        / "services"
        / "infrastructure"
        / "data"
        / "github_pages_ranges.json"
    )

    payload = json.loads(snapshot_path.read_text(encoding="utf-8"))

    assert payload["provider"] == "GitHub"
    assert payload["service"] == "GitHub Pages"
    assert "api.github.com/meta" in payload["source_reference"]
    assert isinstance(payload["cidrs"], list)
    assert GITHUB_PAGES_IPV4 + "/32" in payload["cidrs"]


CLOUDFLARE_PROXY_IPS = ["104.16.123.96", "172.67.182.19", "104.21.48.201"]
CLOUDFLARE_PUBLIC_DNS_IP = "1.1.1.1"
FASTLY_IP = "151.101.1.194"


@pytest.mark.parametrize("ip_value", CLOUDFLARE_PROXY_IPS)
def test_cloudflare_shared_proxy_ips_are_flagged(ip_value):
    result = guard.assess_indicators([_ip(ip_value)])

    assessment = result[ip_value]
    assert assessment.provider == "Cloudflare"
    assert assessment.service == "Cloudflare Proxy / CDN"
    assert assessment.infrastructure_type is InfrastructureType.CDN
    assert assessment.confidence.value == "high"
    assert assessment.blocking_assessment is BlockingAssessment.NOT_RECOMMENDED
    assert "shared" in assessment.reason.lower()


def test_address_outside_cloudflare_ranges_does_not_false_match():
    result = guard.assess_indicators([_ip("203.0.113.44")])

    assessment = result["203.0.113.44"]
    assert assessment.provider is None
    assert assessment.blocking_assessment is BlockingAssessment.UNKNOWN


def test_cloudflare_public_dns_resolver_is_classified_separately_from_cdn():
    result = guard.assess_indicators([_ip(CLOUDFLARE_PUBLIC_DNS_IP)])

    assessment = result[CLOUDFLARE_PUBLIC_DNS_IP]
    assert assessment.provider == "Cloudflare"
    assert assessment.service == "1.1.1.1 Public DNS Resolver"
    assert assessment.infrastructure_type is InfrastructureType.PUBLIC_DNS
    assert assessment.infrastructure_type is not InfrastructureType.CDN
    assert assessment.confidence.value == "high"
    assert assessment.blocking_assessment is BlockingAssessment.NOT_RECOMMENDED
    assert "dns" in assessment.reason.lower()


def test_fastly_shared_edge_ip_is_flagged():
    result = guard.assess_indicators([_ip(FASTLY_IP)])

    assessment = result[FASTLY_IP]
    assert assessment.provider == "Fastly"
    assert assessment.service == "Fastly CDN / Edge"
    assert assessment.infrastructure_type is InfrastructureType.CDN
    assert assessment.blocking_assessment is BlockingAssessment.NOT_RECOMMENDED


GITHUB_PAGES_ALL_IPV4 = [
    "192.30.252.153",
    "192.30.252.154",
    "185.199.108.153",
    "185.199.109.153",
    "185.199.110.153",
    "185.199.111.153",
]


def test_all_github_pages_addresses_still_resolve_to_github_with_other_providers_loaded():
    result = guard.assess_indicators([_ip(address) for address in GITHUB_PAGES_ALL_IPV4])

    for address in GITHUB_PAGES_ALL_IPV4:
        assert result[address].provider == "GitHub"
        assert result[address].service == "GitHub Pages"


def test_github_pages_wins_over_a_broader_overlapping_synthetic_provider():
    import ipaddress

    github_ranges = GitHubPagesProvider().load_ranges()
    synthetic_broad_range = ProviderRange(
        network="185.199.108.0/22",
        provider="SyntheticBroadProvider",
        service="Synthetic Broad CDN",
        infrastructure_type=InfrastructureType.CDN,
        source="synthetic",
        source_reference=None,
        data_timestamp="2026-01-01T00:00:00Z",
    )

    match = guard._select_best_match(
        ipaddress.ip_address(GITHUB_PAGES_IPV4),
        [synthetic_broad_range, *github_ranges],
    )

    assert match.provider == "GitHub"
    assert match.network == f"{GITHUB_PAGES_IPV4}/32"


def test_provider_precedence_is_deterministic_regardless_of_range_order():
    import ipaddress

    github_ranges = GitHubPagesProvider().load_ranges()
    synthetic_broad_range = ProviderRange(
        network="185.199.108.0/22",
        provider="SyntheticBroadProvider",
        service="Synthetic Broad CDN",
        infrastructure_type=InfrastructureType.CDN,
        source="synthetic",
        source_reference=None,
        data_timestamp="2026-01-01T00:00:00Z",
    )

    forward = guard._select_best_match(ipaddress.ip_address(GITHUB_PAGES_IPV4), [synthetic_broad_range, *github_ranges])
    reversed_order = guard._select_best_match(ipaddress.ip_address(GITHUB_PAGES_IPV4), [*github_ranges, synthetic_broad_range])

    assert forward.provider == reversed_order.provider == "GitHub"


def test_cloudflare_and_fastly_snapshot_shapes_are_valid():
    for filename, expected_provider in (
        ("cloudflare_ranges.json", "Cloudflare"),
        ("fastly_ranges.json", "Fastly"),
    ):
        snapshot_path = (
            Path(__file__).resolve().parents[1]
            / "app"
            / "services"
            / "infrastructure"
            / "data"
            / filename
        )
        payload = json.loads(snapshot_path.read_text(encoding="utf-8"))

        assert payload["provider"] == expected_provider
        assert isinstance(payload["services"], list)
        assert len(payload["services"]) >= 1
        for service_group in payload["services"]:
            assert service_group["service"]
            assert service_group["infrastructure_type"]
            assert isinstance(service_group["cidrs"], list)
            assert len(service_group["cidrs"]) > 0


MICROSOFT_BING_IP = "13.107.21.200"


def test_microsoft_bing_ip_is_classified_from_documented_service_evidence():
    # 13.107.21.200 is documented (Microsoft Q&A support answer) as serving bing.com/
    # www.bing.com traffic. See final report for the exact source and its limits.
    result = guard.assess_indicators([_ip(MICROSOFT_BING_IP)])

    assessment = result[MICROSOFT_BING_IP]
    assert assessment.provider == "Microsoft"
    assert assessment.service == "Bing (www.bing.com)"
    assert assessment.infrastructure_type is InfrastructureType.SHARED_SERVICE
    assert assessment.confidence.value == "high"
    assert assessment.blocking_assessment is BlockingAssessment.NOT_RECOMMENDED
    assert assessment.matched_prefix == f"{MICROSOFT_BING_IP}/32"


def test_microsoft_bing_reason_cites_the_service_and_avoids_safety_claims():
    result = guard.assess_indicators([_ip(MICROSOFT_BING_IP)])

    reason = result[MICROSOFT_BING_IP].reason.lower()
    assert "bing" in reason
    assert "benign" not in reason
    assert "safe" not in reason


def test_microsoft_classification_does_not_rely_on_generic_ownership():
    # A neighboring Microsoft-owned address with no documented service mapping of its own
    # must remain unknown: only the specific documented /32 is classified, not the /24.
    result = guard.assess_indicators([_ip("13.107.21.199")])

    assessment = result["13.107.21.199"]
    assert assessment.provider is None
    assert assessment.blocking_assessment is BlockingAssessment.UNKNOWN
    assert assessment.confidence is None


def test_unrelated_azure_ip_is_not_automatically_flagged():
    # A real Microsoft/Azure AD login range from the Office 365 endpoints document
    # (id 56) must not be swept in as "shared infrastructure" by generic ownership.
    result = guard.assess_indicators([_ip("20.190.128.5")])

    assessment = result["20.190.128.5"]
    assert assessment.provider is None
    assert assessment.blocking_assessment is BlockingAssessment.UNKNOWN


def test_microsoft_snapshot_is_a_narrow_documented_host_not_a_broad_range():
    snapshot_path = (
        Path(__file__).resolve().parents[1]
        / "app"
        / "services"
        / "infrastructure"
        / "data"
        / "microsoft_ranges.json"
    )
    payload = json.loads(snapshot_path.read_text(encoding="utf-8"))

    assert payload["provider"] == "Microsoft"
    assert "learn.microsoft.com" in payload["source_reference"]
    all_cidrs = [cidr for service_group in payload["services"] for cidr in service_group["cidrs"]]
    assert all_cidrs == [f"{MICROSOFT_BING_IP}/32"]


# --- Public DNS resolvers (Google, Quad9, OpenDNS) -------------------------------------


@pytest.mark.parametrize("ip_value", ["8.8.8.8", "8.8.4.4"])
def test_google_public_dns_is_flagged_as_public_dns_not_generic_google(ip_value):
    result = guard.assess_indicators([_ip(ip_value)])

    assessment = result[ip_value]
    assert assessment.provider == "Google"
    assert assessment.service == "Google Public DNS"
    assert assessment.infrastructure_type is InfrastructureType.PUBLIC_DNS
    assert assessment.confidence.value == "high"
    assert assessment.blocking_assessment is BlockingAssessment.NOT_RECOMMENDED
    assert "dns" in assessment.reason.lower()


@pytest.mark.parametrize("ip_value", ["9.9.9.9", "149.112.112.112"])
def test_quad9_is_flagged_as_public_dns(ip_value):
    result = guard.assess_indicators([_ip(ip_value)])

    assessment = result[ip_value]
    assert assessment.provider == "Quad9"
    assert assessment.service == "Quad9 Public DNS"
    assert assessment.infrastructure_type is InfrastructureType.PUBLIC_DNS
    assert assessment.blocking_assessment is BlockingAssessment.NOT_RECOMMENDED
    assert "dns" in assessment.reason.lower()


@pytest.mark.parametrize("ip_value", ["208.67.222.222", "208.67.220.220"])
def test_opendns_is_flagged_as_public_dns(ip_value):
    result = guard.assess_indicators([_ip(ip_value)])

    assessment = result[ip_value]
    assert assessment.provider == "OpenDNS"
    assert assessment.service == "OpenDNS Public DNS"
    assert assessment.infrastructure_type is InfrastructureType.PUBLIC_DNS
    assert assessment.blocking_assessment is BlockingAssessment.NOT_RECOMMENDED
    assert "dns" in assessment.reason.lower()


def test_public_dns_snapshots_contain_only_the_documented_resolver_addresses():
    for filename, expected_provider, expected_cidrs in (
        ("google_public_dns_ranges.json", "Google", {"8.8.8.8/32", "8.8.4.4/32"}),
        ("quad9_ranges.json", "Quad9", {"9.9.9.9/32", "149.112.112.112/32"}),
        ("opendns_ranges.json", "OpenDNS", {"208.67.222.222/32", "208.67.220.220/32"}),
    ):
        snapshot_path = (
            Path(__file__).resolve().parents[1]
            / "app"
            / "services"
            / "infrastructure"
            / "data"
            / filename
        )
        payload = json.loads(snapshot_path.read_text(encoding="utf-8"))

        assert payload["provider"] == expected_provider
        all_cidrs = {cidr for service_group in payload["services"] for cidr in service_group["cidrs"]}
        assert all_cidrs == expected_cidrs


# --- AWS CloudFront (shared CDN, not generic AWS) ---------------------------------------


def test_cloudfront_edge_ip_is_flagged_as_cdn_not_generic_aws():
    result = guard.assess_indicators([_ip("13.224.0.1")])

    assessment = result["13.224.0.1"]
    assert assessment.provider == "Amazon"
    assert assessment.service == "Amazon CloudFront"
    assert assessment.infrastructure_type is InfrastructureType.CDN
    assert assessment.confidence.value == "high"
    assert assessment.blocking_assessment is BlockingAssessment.NOT_RECOMMENDED
    assert "shared" in assessment.reason.lower()


def test_cloudfront_snapshot_is_filtered_to_the_cloudfront_service_only():
    snapshot_path = (
        Path(__file__).resolve().parents[1]
        / "app"
        / "services"
        / "infrastructure"
        / "data"
        / "cloudfront_ranges.json"
    )
    payload = json.loads(snapshot_path.read_text(encoding="utf-8"))

    assert payload["provider"] == "Amazon"
    assert len(payload["services"]) == 1
    assert payload["services"][0]["service"] == "Amazon CloudFront"
    assert payload["services"][0]["infrastructure_type"] == "cdn"
    assert "CLOUDFRONT" in payload["source"]

    all_cidrs = payload["services"][0]["cidrs"]
    assert any(
        ipaddress.ip_address("13.224.0.1") in ipaddress.ip_network(cidr)
        for cidr in all_cidrs
        if ipaddress.ip_network(cidr).version == 4
    )

    # A real AWS EC2 (non-CloudFront) address must not be covered by this snapshot -
    # proves the snapshot was filtered to service=CLOUDFRONT, not a generic AWS dump.
    ec2_only_ip = ipaddress.ip_address("3.5.140.1")
    assert not any(
        ec2_only_ip in ipaddress.ip_network(cidr, strict=False)
        for cidr in all_cidrs
        if ipaddress.ip_network(cidr, strict=False).version == 4
    )


def test_generic_aws_ec2_ip_outside_cloudfront_is_not_flagged():
    # A real AWS-owned (EC2 service) address that is not part of any published
    # CloudFront prefix must not be swept in merely because Amazon owns it.
    result = guard.assess_indicators([_ip("3.5.140.1")])

    assessment = result["3.5.140.1"]
    assert assessment.provider is None
    assert assessment.blocking_assessment is BlockingAssessment.UNKNOWN


# --- Generic cloud ownership must never be sufficient on its own -----------------------


@pytest.mark.parametrize(
    "ip_value",
    [
        "34.120.0.1",  # generic Google Cloud address given in the audit
        "35.184.0.1",  # a second, representative generic Google Cloud address
        "13.107.219.1",  # generic Microsoft-owned address with no documented shared service
        "3.5.140.1",  # generic AWS/EC2 address outside CloudFront
        "20.190.128.5",  # existing generic Azure regression fixture
    ],
)
def test_generic_cloud_provider_ownership_alone_never_triggers_infrastructure_guard(ip_value):
    result = guard.assess_indicators([_ip(ip_value)])

    assessment = result[ip_value]
    assert assessment.provider is None
    assert assessment.infrastructure_type is InfrastructureType.UNKNOWN
    assert assessment.blocking_assessment is BlockingAssessment.UNKNOWN
    assert assessment.confidence is None
    assert assessment.reason is None


def test_all_new_and_existing_providers_coexist_without_interference():
    # A mixed batch spanning every provider must classify each address independently and
    # correctly, proving the new public-DNS/CloudFront providers don't shadow or break
    # the pre-existing Cloudflare/Fastly/GitHub Pages/Microsoft classifications.
    addresses = [
        "104.16.123.96",  # Cloudflare CDN
        "151.101.1.194",  # Fastly CDN
        "1.1.1.1",  # Cloudflare Public DNS
        GITHUB_PAGES_IPV4,  # GitHub Pages
        MICROSOFT_BING_IP,  # Microsoft (narrow, documented)
        "8.8.8.8",  # Google Public DNS
        "9.9.9.9",  # Quad9
        "208.67.222.222",  # OpenDNS
        "13.224.0.1",  # AWS CloudFront
        "34.120.0.1",  # generic Google Cloud - must stay unknown
        "13.107.219.1",  # generic Microsoft - must stay unknown
    ]

    result = guard.assess_indicators([_ip(address) for address in addresses])

    flagged = {
        "104.16.123.96",
        "151.101.1.194",
        "1.1.1.1",
        GITHUB_PAGES_IPV4,
        MICROSOFT_BING_IP,
        "8.8.8.8",
        "9.9.9.9",
        "208.67.222.222",
        "13.224.0.1",
    }
    unflagged = {"34.120.0.1", "13.107.219.1"}

    for address in flagged:
        assert result[address].blocking_assessment is BlockingAssessment.NOT_RECOMMENDED, address

    for address in unflagged:
        assert result[address].blocking_assessment is BlockingAssessment.UNKNOWN, address
