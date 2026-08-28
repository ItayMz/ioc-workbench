from pathlib import Path

from app.services.infrastructure.providers.base import Provider, ProviderRange
from app.services.infrastructure.providers.snapshot_loader import load_ranges_from_multi_service_snapshot

_DATA_PATH = Path(__file__).resolve().parent.parent / "data" / "google_public_dns_ranges.json"


class GooglePublicDnsProvider(Provider):
    """Loads Google's documented public DNS resolver addresses (8.8.8.8 / 8.8.4.4) only.

    Deliberately does not include any other Google-owned address space: this exists
    solely because these two addresses are a well-known shared public DNS service.
    """

    name = "google_public_dns"

    def load_ranges(self) -> list[ProviderRange]:
        return load_ranges_from_multi_service_snapshot(_DATA_PATH)
