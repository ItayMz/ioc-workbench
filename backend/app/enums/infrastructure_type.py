from enum import Enum


class InfrastructureType(str, Enum):
    SHARED_HOSTING = "shared_hosting"
    CDN = "cdn"
    SHARED_EDGE = "shared_edge"
    CLOUD_COMPUTE = "cloud_compute"
    SAAS = "saas"
    PUBLIC_DNS = "public_dns"
    RESIDENTIAL_ISP = "residential_isp"
    DEDICATED_HOSTING = "dedicated_hosting"
    SHARED_SERVICE = "shared_service"
    UNKNOWN = "unknown"
