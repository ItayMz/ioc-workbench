from pathlib import Path

from app.services.infrastructure.providers.base import Provider, ProviderRange
from app.services.infrastructure.providers.snapshot_loader import load_ranges_from_multi_service_snapshot

_DATA_PATH = Path(__file__).resolve().parent.parent / "data" / "quad9_ranges.json"


class Quad9Provider(Provider):
    """Loads Quad9's documented public DNS resolver addresses only."""

    name = "quad9"

    def load_ranges(self) -> list[ProviderRange]:
        return load_ranges_from_multi_service_snapshot(_DATA_PATH)
