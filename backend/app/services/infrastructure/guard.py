import ipaddress
import logging

from app.enums.blocking_assessment import BlockingAssessment
from app.enums.confidence import Confidence
from app.enums.indicator_type import IndicatorType
from app.enums.infrastructure_type import InfrastructureType
from app.models.infrastructure import InfrastructureAssessment
from app.models.ioc import ParsedIOC
from app.services.infrastructure.providers.base import ProviderRange
from app.services.infrastructure.providers.cloudflare import CloudflareProvider
from app.services.infrastructure.providers.cloudfront import AWSCloudFrontProvider
from app.services.infrastructure.providers.fastly import FastlyProvider
from app.services.infrastructure.providers.github import GitHubPagesProvider
from app.services.infrastructure.providers.google_public_dns import GooglePublicDnsProvider
from app.services.infrastructure.providers.microsoft import MicrosoftProvider
from app.services.infrastructure.providers.opendns import OpenDnsProvider
from app.services.infrastructure.providers.quad9 import Quad9Provider

logger = logging.getLogger(__name__)

_PROVIDERS = [
    GitHubPagesProvider(),
    CloudflareProvider(),
    FastlyProvider(),
    MicrosoftProvider(),
    AWSCloudFrontProvider(),
    GooglePublicDnsProvider(),
    Quad9Provider(),
    OpenDnsProvider(),
]

_SHARED_INFRASTRUCTURE_REASON = (
    "This address is part of {service} shared infrastructure. Blocking it at the "
    "IP level may affect unrelated tenants hosted on the same infrastructure. Investigate and "
    "block the associated hostname, URL, or more specific indicator instead."
)

_PUBLIC_DNS_REASON = (
    "This address is {service}, operated by {provider}. Blocking it at the IP level may disrupt "
    "legitimate DNS resolution for any client using this resolver, not just malicious traffic. "
    "Investigate and block the specific malicious domain, URL, or hostname instead."
)

_SHARED_SERVICE_REASON = (
    "This address is associated with a shared {provider} service endpoint ({service}). Blocking it "
    "at the IP level may impact legitimate {provider} traffic unrelated to this incident. Investigate "
    "and block the specific malicious domain, URL, or hostname instead."
)


def _load_all_ranges() -> list[ProviderRange]:
    ranges: list[ProviderRange] = []

    for provider in _PROVIDERS:
        try:
            ranges.extend(provider.load_ranges())
        except Exception:
            logger.warning(
                "Infrastructure Guard: failed to load ranges for provider %s",
                getattr(provider, "name", provider),
                exc_info=True,
            )

    return ranges


def _select_best_match(ip_obj: ipaddress.IPv4Address | ipaddress.IPv6Address, ranges: list[ProviderRange]) -> ProviderRange | None:
    best_match: ProviderRange | None = None
    best_prefixlen = -1

    for candidate in ranges:
        try:
            network = ipaddress.ip_network(candidate.network, strict=False)
        except ValueError:
            continue

        if ip_obj.version != network.version:
            continue

        if ip_obj not in network:
            continue

        if network.prefixlen > best_prefixlen:
            best_prefixlen = network.prefixlen
            best_match = candidate

    return best_match


def _build_matched_assessment(ip_value: str, match: ProviderRange) -> InfrastructureAssessment:
    if match.infrastructure_type is InfrastructureType.PUBLIC_DNS:
        reason = _PUBLIC_DNS_REASON.format(provider=match.provider, service=match.service)
    elif match.infrastructure_type is InfrastructureType.SHARED_SERVICE:
        reason = _SHARED_SERVICE_REASON.format(provider=match.provider, service=match.service)
    else:
        reason = _SHARED_INFRASTRUCTURE_REASON.format(provider=match.provider, service=match.service)

    return InfrastructureAssessment(
        ip=ip_value,
        provider=match.provider,
        service=match.service,
        infrastructure_type=match.infrastructure_type,
        confidence=Confidence.HIGH,
        blocking_assessment=BlockingAssessment.NOT_RECOMMENDED,
        reason=reason,
        source=match.source,
        source_reference=match.source_reference,
        matched_prefix=match.network,
        data_timestamp=match.data_timestamp,
    )


def _build_unknown_assessment(ip_value: str, data_timestamp: str | None) -> InfrastructureAssessment:
    return InfrastructureAssessment(
        ip=ip_value,
        provider=None,
        service=None,
        infrastructure_type=InfrastructureType.UNKNOWN,
        confidence=None,
        blocking_assessment=BlockingAssessment.UNKNOWN,
        reason=None,
        source=None,
        source_reference=None,
        matched_prefix=None,
        data_timestamp=data_timestamp,
    )


def assess_indicators(indicators: list[ParsedIOC]) -> dict[str, InfrastructureAssessment]:
    """Assess IP-blocking suitability for valid IP indicators.

    Never raises. IPs absent from the returned mapping mean the check was unavailable
    (e.g. provider data failed to load), which is distinct from an explicit "unknown" result.
    """

    try:
        ranges = _load_all_ranges()
    except Exception:
        logger.warning("Infrastructure Guard: enrichment stage failed to initialize", exc_info=True)
        return {}

    if not ranges:
        return {}

    snapshot_timestamp = ranges[0].data_timestamp
    results: dict[str, InfrastructureAssessment] = {}

    for indicator in indicators:
        if not indicator.valid or indicator.indicator_type is not IndicatorType.IP_ADDRESS:
            continue

        ip_value = indicator.refanged_value
        if not ip_value or ip_value in results:
            continue

        try:
            ip_obj = ipaddress.ip_address(ip_value)
        except ValueError:
            continue

        try:
            match = _select_best_match(ip_obj, ranges)
        except Exception:
            logger.warning("Infrastructure Guard: failed to assess %s", ip_value, exc_info=True)
            continue

        if match is not None:
            results[ip_value] = _build_matched_assessment(ip_value, match)
        else:
            results[ip_value] = _build_unknown_assessment(ip_value, snapshot_timestamp)

    return results
