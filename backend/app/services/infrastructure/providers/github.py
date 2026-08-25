import json
from pathlib import Path

from app.enums.infrastructure_type import InfrastructureType
from app.services.infrastructure.providers.base import Provider, ProviderRange

_DATA_PATH = Path(__file__).resolve().parent.parent / "data" / "github_pages_ranges.json"


class GitHubPagesProvider(Provider):
    """Loads the bundled, committed snapshot of GitHub's official GitHub Pages ranges."""

    name = "github_pages"

    def load_ranges(self) -> list[ProviderRange]:
        with open(_DATA_PATH, "r", encoding="utf-8") as handle:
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
