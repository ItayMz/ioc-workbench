from pydantic import BaseModel, ConfigDict

from app.enums.blocking_assessment import BlockingAssessment
from app.enums.confidence import Confidence
from app.enums.infrastructure_type import InfrastructureType


class InfrastructureAssessment(BaseModel):
    """Blocking-suitability context for a single IP indicator, kept separate from ParsedIOC."""

    model_config = ConfigDict(use_enum_values=False)

    ip: str
    provider: str | None = None
    service: str | None = None
    infrastructure_type: InfrastructureType
    confidence: Confidence | None = None
    blocking_assessment: BlockingAssessment
    reason: str | None = None
    source: str | None = None
    source_reference: str | None = None
    matched_prefix: str | None = None
    data_timestamp: str | None = None
