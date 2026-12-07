from __future__ import annotations

import ipaddress
from datetime import datetime, timezone
from typing import Any

from app.enums.infrastructure_type import InfrastructureType


class SnapshotValidationError(Exception):
    """Raised when a provider snapshot is structurally or operationally invalid."""


EXPECTED_SNAPSHOTS = {
    "cloudflare_ranges.json": {
        "provider": "Cloudflare",
        "services": {
            "Cloudflare Proxy / CDN": "cdn",
            "1.1.1.1 Public DNS Resolver": "public_dns",
        },
    },
    "cloudfront_ranges.json": {
        "provider": "Amazon",
        "services": {"Amazon CloudFront": "cdn"},
    },
    "fastly_ranges.json": {
        "provider": "Fastly",
        "services": {"Fastly CDN / Edge": "cdn"},
    },
    "github_pages_ranges.json": {
        "provider": "GitHub",
        "services": {"GitHub Pages": "shared_hosting"},
    },
    "google_public_dns_ranges.json": {
        "provider": "Google",
        "services": {"Google Public DNS": "public_dns"},
    },
    "opendns_ranges.json": {
        "provider": "OpenDNS",
        "services": {"OpenDNS Public DNS": "public_dns"},
    },
    "quad9_ranges.json": {
        "provider": "Quad9",
        "services": {"Quad9 Public DNS": "public_dns"},
    },
}


def parse_iso_timestamp(raw: Any, field_name: str = "timestamp") -> datetime:
    if not isinstance(raw, str) or not raw.strip():
        raise SnapshotValidationError(f"{field_name} must be a non-empty ISO-8601 string")

    value = raw.strip()
    if value.endswith("Z"):
        value = value[:-1] + "+00:00"

    try:
        parsed = datetime.fromisoformat(value)
    except ValueError as error:
        raise SnapshotValidationError(f"unparseable {field_name}: {error}") from error

    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)

    return parsed.astimezone(timezone.utc)


def validate_public_cidrs(cidrs: Any, *, label: str) -> list[str]:
    if not isinstance(cidrs, list) or not cidrs:
        raise SnapshotValidationError(f"{label}: snapshot contains no CIDRs")

    validated: list[str] = []
    for cidr in cidrs:
        if not isinstance(cidr, str):
            raise SnapshotValidationError(f"{label}: CIDR must be a string, got {type(cidr).__name__}")
        try:
            network = ipaddress.ip_network(cidr, strict=False)
        except ValueError as error:
            raise SnapshotValidationError(f"{label}: invalid CIDR {cidr!r}: {error}") from error

        if network.prefixlen == 0:
            raise SnapshotValidationError(f"{label}: default route is not permitted: {cidr}")
        if (
            network.is_private
            or network.is_loopback
            or network.is_link_local
            or network.is_multicast
            or network.is_reserved
        ):
            raise SnapshotValidationError(
                f"{label}: inappropriate non-public CIDR {cidr}"
            )
        validated.append(str(network))

    return validated


def validate_snapshot_payload(payload: Any, *, filename: str) -> dict:
    if not isinstance(payload, dict):
        raise SnapshotValidationError(f"{filename}: top-level JSON value must be an object")

    for field in ("fetched_at", "provider", "source"):
        if field not in payload or not isinstance(payload[field], str) or not payload[field].strip():
            raise SnapshotValidationError(f"{filename}: missing required string field '{field}'")

    parse_iso_timestamp(payload["fetched_at"], "fetched_at")
    if "verified_at" in payload:
        parse_iso_timestamp(payload["verified_at"], "verified_at")

    expected = EXPECTED_SNAPSHOTS.get(filename)
    if expected is not None:
        if payload["provider"] != expected["provider"]:
            raise SnapshotValidationError(
                f"{filename}: unexpected provider identity {payload['provider']!r}; "
                f"expected {expected['provider']!r}"
            )

    if "cidrs" in payload:
        validate_public_cidrs(payload["cidrs"], label=f"{filename} cidrs")
        if filename == "github_pages_ranges.json":
            if payload.get("service") != "GitHub Pages":
                raise SnapshotValidationError(
                    "github_pages_ranges.json: unexpected or missing service 'GitHub Pages'"
                )
            if payload.get("infrastructure_type") != "shared_hosting":
                raise SnapshotValidationError(
                    "github_pages_ranges.json: expected infrastructure_type 'shared_hosting'"
                )
            networks = [
                ipaddress.ip_network(cidr, strict=False)
                for cidr in payload["cidrs"]
            ]
            if not any(network.version == 4 for network in networks):
                raise SnapshotValidationError("github_pages_ranges.json: incomplete IPv4 dataset")
            if not any(network.version == 6 for network in networks):
                raise SnapshotValidationError("github_pages_ranges.json: incomplete IPv6 dataset")
    elif "services" in payload:
        services = payload["services"]
        if not isinstance(services, list) or not services:
            raise SnapshotValidationError(f"{filename}: missing or empty 'services' array")
        service_by_name: dict[str, dict] = {}
        for index, service_group in enumerate(services):
            label = f"{filename} services[{index}]"
            if not isinstance(service_group, dict):
                raise SnapshotValidationError(f"{label}: service group must be an object")
            for field in ("service", "infrastructure_type", "cidrs"):
                if field not in service_group:
                    raise SnapshotValidationError(f"{label}: missing required field '{field}'")
            if not isinstance(service_group["service"], str) or not service_group["service"].strip():
                raise SnapshotValidationError(f"{label}: 'service' must be a non-empty string")
            if not isinstance(service_group["infrastructure_type"], str) or not service_group["infrastructure_type"].strip():
                raise SnapshotValidationError(f"{label}: 'infrastructure_type' must be a non-empty string")
            try:
                InfrastructureType(service_group["infrastructure_type"])
            except ValueError as error:
                raise SnapshotValidationError(
                    f"{label}: invalid InfrastructureType {service_group['infrastructure_type']!r}"
                ) from error
            validate_public_cidrs(service_group["cidrs"], label=label)
            if "verified_at" in service_group:
                parse_iso_timestamp(service_group["verified_at"], f"{label}.verified_at")
            service_by_name[service_group["service"]] = service_group

        if expected is not None:
            for service_name, infrastructure_type in expected["services"].items():
                service_group = service_by_name.get(service_name)
                if service_group is None:
                    raise SnapshotValidationError(
                        f"{filename}: missing required service group '{service_name}'"
                    )
                if service_group["infrastructure_type"] != infrastructure_type:
                    raise SnapshotValidationError(
                        f"{filename}: service '{service_name}' has infrastructure_type "
                        f"{service_group['infrastructure_type']!r}; expected {infrastructure_type!r}"
                    )

        if filename == "cloudflare_ranges.json" and "1.1.1.1 Public DNS Resolver" not in service_by_name:
            raise SnapshotValidationError(
                "cloudflare_ranges.json: missing required 1.1.1.1 Public DNS Resolver service group"
            )

        address_family_requirements = {
            "cloudflare_ranges.json": (True, True),
            "cloudfront_ranges.json": (True, True),
            "fastly_ranges.json": (True, True),
        }
        if filename in address_family_requirements:
            require_ipv4, require_ipv6 = address_family_requirements[filename]
            all_networks = [
                ipaddress.ip_network(cidr, strict=False)
                for group in services
                for cidr in group["cidrs"]
            ]
            if require_ipv4 and not any(network.version == 4 for network in all_networks):
                raise SnapshotValidationError(f"{filename}: incomplete IPv4 dataset")
            if require_ipv6 and not any(network.version == 6 for network in all_networks):
                raise SnapshotValidationError(f"{filename}: incomplete IPv6 dataset")
    else:
        raise SnapshotValidationError(
            f"{filename}: expected a top-level 'cidrs' array or a 'services' array"
        )

    return payload
