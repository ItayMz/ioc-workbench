from pathlib import Path

from app.services.infrastructure.providers.base import Provider, ProviderRange
from app.services.infrastructure.providers.snapshot_loader import load_ranges_from_multi_service_snapshot

_DATA_PATH = Path(__file__).resolve().parent.parent / "data" / "microsoft_ranges.json"


class MicrosoftProvider(Provider):
    """Loads narrow, documented-service Microsoft addresses only (e.g. Bing).

    Deliberately does not include broad Azure/Microsoft-owned ranges: only specific
    addresses backed by authoritative evidence of a named shared service are included.
    """

    name = "microsoft"

    def load_ranges(self) -> list[ProviderRange]:
        return load_ranges_from_multi_service_snapshot(_DATA_PATH)
