from abc import ABC, abstractmethod
from dataclasses import dataclass

from app.enums.infrastructure_type import InfrastructureType


@dataclass(frozen=True)
class ProviderRange:
    """A single normalized, authoritative CIDR record exposed by a provider adapter."""

    network: str
    provider: str
    service: str
    infrastructure_type: InfrastructureType
    source: str
    source_reference: str | None
    data_timestamp: str | None


class Provider(ABC):
    """Providers expose normalized range records; matching itself is shared, not per-provider."""

    name: str

    @abstractmethod
    def load_ranges(self) -> list[ProviderRange]:
        raise NotImplementedError
