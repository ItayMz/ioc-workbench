from pathlib import Path

from app.services.infrastructure.providers.base import Provider, ProviderRange
from app.services.infrastructure.providers.snapshot_loader import load_ranges_from_multi_service_snapshot

_DATA_PATH = Path(__file__).resolve().parent.parent / "data" / "cloudflare_ranges.json"


class CloudflareProvider(Provider):
    """Loads Cloudflare's official proxy/CDN ranges plus the 1.1.1.1 public DNS resolver."""

    name = "cloudflare"

    def load_ranges(self) -> list[ProviderRange]:
        return load_ranges_from_multi_service_snapshot(_DATA_PATH)
