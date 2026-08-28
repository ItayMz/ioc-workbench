from pathlib import Path

from app.services.infrastructure.providers.base import Provider, ProviderRange
from app.services.infrastructure.providers.snapshot_loader import load_ranges_from_multi_service_snapshot

_DATA_PATH = Path(__file__).resolve().parent.parent / "data" / "opendns_ranges.json"


class OpenDnsProvider(Provider):
    """Loads Cisco OpenDNS's documented public DNS resolver addresses only."""

    name = "opendns"

    def load_ranges(self) -> list[ProviderRange]:
        return load_ranges_from_multi_service_snapshot(_DATA_PATH)
