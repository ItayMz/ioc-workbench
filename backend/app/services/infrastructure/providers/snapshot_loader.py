import functools
import json
from pathlib import Path

from app.enums.infrastructure_type import InfrastructureType
from app.services.infrastructure.providers.base import ProviderRange


@functools.lru_cache(maxsize=None)
def load_ranges_from_multi_service_snapshot(data_path: Path) -> list[ProviderRange]:
    """Load a snapshot file that groups CIDRs under one or more named services.

    Lets a single provider (e.g. Cloudflare) expose multiple distinct services
    (e.g. shared CDN proxy vs. a specific public DNS resolver) without requiring
    a separate provider adapter or matching algorithm per service.

    Cached by data_path: these files are static for the life of the process, so
    every provider that uses this loader only reads/parses its file once, instead
    of on every /parse request. A failed parse (e.g. malformed JSON) is never
    cached - functools.lru_cache does not cache raised exceptions - so retries
    always re-attempt from disk.
    """

    with open(data_path, "r", encoding="utf-8") as handle:
        payload = json.load(handle)

    provider = payload["provider"]
    source = payload["source"]
    source_reference = payload.get("source_reference")
    data_timestamp = payload.get("fetched_at")

    ranges: list[ProviderRange] = []
    for service_group in payload["services"]:
        service = service_group["service"]
        infrastructure_type = InfrastructureType(service_group["infrastructure_type"])

        for cidr in service_group["cidrs"]:
            ranges.append(
                ProviderRange(
                    network=cidr,
                    provider=provider,
                    service=service,
                    infrastructure_type=infrastructure_type,
                    source=source,
                    source_reference=source_reference,
                    data_timestamp=data_timestamp,
                )
            )

    return ranges
