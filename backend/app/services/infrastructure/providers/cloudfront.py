from pathlib import Path

from app.services.infrastructure.providers.base import Provider, ProviderRange
from app.services.infrastructure.providers.snapshot_loader import load_ranges_from_multi_service_snapshot

_DATA_PATH = Path(__file__).resolve().parent.parent / "data" / "cloudfront_ranges.json"


class AWSCloudFrontProvider(Provider):
    """Loads AWS's official IP ranges filtered to service=CLOUDFRONT only.

    Deliberately does not include EC2, generic AMAZON, or any other AWS service range:
    CloudFront is shared CDN/edge infrastructure, which is the only reason it qualifies
    for Infrastructure Guard. Owning the address space (AWS) is not itself sufficient.
    """

    name = "aws_cloudfront"

    def load_ranges(self) -> list[ProviderRange]:
        return load_ranges_from_multi_service_snapshot(_DATA_PATH)
