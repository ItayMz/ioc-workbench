import functools
import json
from pathlib import Path

from app.enums.infrastructure_type import InfrastructureType
from app.services.infrastructure.providers.base import Provider, ProviderRange

_DATA_PATH = Path(__file__).resolve().parent.parent / "data" / "github_pages_ranges.json"


@functools.lru_cache(maxsize=None)
def _load_github_pages_snapshot(data_path: Path) -> list[ProviderRange]:
    # Cached by data_path: this file is static for the life of the process, so it is only
    # read/parsed once instead of on every /parse request. A failed parse is never cached -
    # functools.lru_cache does not cache raised exceptions - so retries re-attempt from disk.
    with open(data_path, "r", encoding="utf-8") as handle:
        payload = json.load(handle)

    provider = payload["provider"]
    service = payload["service"]
    infrastructure_type = InfrastructureType(payload["infrastructure_type"])
    source = payload["source"]
    source_reference = payload.get("source_reference")
    data_timestamp = payload.get("fetched_at")
    cidrs = payload["cidrs"]

    return [
        ProviderRange(
            network=cidr,
            provider=provider,
            service=service,
            infrastructure_type=infrastructure_type,
            source=source,
            source_reference=source_reference,
            data_timestamp=data_timestamp,
        )
        for cidr in cidrs
    ]


class GitHubPagesProvider(Provider):
    """Loads the bundled, committed snapshot of GitHub's official GitHub Pages ranges."""

    name = "github_pages"

    def load_ranges(self) -> list[ProviderRange]:
        return _load_github_pages_snapshot(_DATA_PATH)
