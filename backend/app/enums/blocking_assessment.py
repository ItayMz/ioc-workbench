from enum import Enum


class BlockingAssessment(str, Enum):
    NOT_RECOMMENDED = "not_recommended"
    CAUTION = "caution"
    UNKNOWN = "unknown"
