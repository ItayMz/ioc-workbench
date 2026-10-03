import csv
import io
import re
from io import BytesIO
from ipaddress import ip_address
from typing import Final
from zipfile import BadZipFile

import idna
from openpyxl import load_workbook
from openpyxl.utils.exceptions import InvalidFileException
import tldextract

from app.enums.action import Action
from app.enums.category import Category
from app.enums.indicator_type import IndicatorType
from app.models.ioc import ParsedIOC
from app.services.refang import refang


LABELS = {
    "url",
    "domain",
    "ip",
    "ipaddress",
    "address",
    "ioc",
    "indicators",
    "indicator",
}

SEPARATORS = {",", ";", ":", "|", "(", ")", "[", "]", "{", "}"}
# ":" is excluded from the leading side so standalone IPv6 tokens (e.g. "::1", "[::1]")
# survive extraction intact; trailing ":" is still stripped (e.g. "1.2.3.4:" from prose).
_TOKEN_LEADING_STRIP_CHARS = "()[]{};,'\""
_TOKEN_TRAILING_STRIP_CHARS = "()[]{}:;,'\""
MAX_LINE_LENGTH = 8192
MAX_UPLOAD_FILE_SIZE_BYTES = 5 * 1024 * 1024
MAX_RAW_TEXT_SIZE_BYTES = 5 * 1024 * 1024
MAX_DOMAIN_LENGTH: Final[int] = 253

_DOMAIN_LABEL_PATTERN = re.compile(r"[a-z0-9-]+")
_PUBLIC_SUFFIX_EXTRACTOR = tldextract.TLDExtract(
    suffix_list_urls=(),
    fallback_to_snapshot=True,
)
_EMAIL_PATTERN = re.compile(r"[^@\s]+@[^@\s]+\.[^@\s]+")


def _unwrap_angle_bracketed_email(value: str) -> str | None:
    """Return the inner email if `value` is a genuine `<email>`-wrapped address, else None.

    Only strips brackets that wrap a single valid email address end-to-end, so unrelated
    `<`/`>` characters elsewhere in a token are never absorbed.
    """
    if len(value) < 3 or not (value.startswith("<") and value.endswith(">")):
        return None

    inner = value[1:-1]
    if "<" in inner or ">" in inner:
        return None

    return inner if _EMAIL_PATTERN.fullmatch(inner) else None


def is_valid_domain_candidate(value: str) -> bool:
    candidate = str(value or "").strip()
    if not candidate:
        return False

    if "." not in candidate:
        return False

    if any(char.isspace() for char in candidate):
        return False

    if any(delimiter in candidate for delimiter in ("://", "/", "\\", "?", "#", "@", ":")):
        return False

    labels = candidate.split(".")
    if len(labels) < 2:
        return False

    normalized_labels: list[str] = []
    for label in labels:
        if not label:
            return False

        try:
            ascii_label = idna.encode(label, uts46=True).decode("ascii").lower()
        except idna.IDNAError:
            return False

        if len(ascii_label) > 63:
            return False

        if ascii_label.startswith("-") or ascii_label.endswith("-"):
            return False

        if _DOMAIN_LABEL_PATTERN.fullmatch(ascii_label) is None:
            return False

        normalized_labels.append(ascii_label)

    normalized_candidate = ".".join(normalized_labels)
    if len(normalized_candidate) > MAX_DOMAIN_LENGTH:
        return False

    extracted = _PUBLIC_SUFFIX_EXTRACTOR(normalized_candidate)
    return bool(extracted.domain and extracted.suffix)


def validate_raw_text_size(raw_text: str | None) -> None:
    if raw_text is None:
        return

    if len(str(raw_text).encode("utf-8")) > MAX_RAW_TEXT_SIZE_BYTES:
        raise ValueError("Pasted text exceeds the 5 MB limit.")


def _extract_candidates(raw_text: str) -> list[str]:
    if raw_text is None:
        return []

    if not isinstance(raw_text, str):
        raw_text = str(raw_text)

    candidate_tokens: list[str] = []
    for raw_line in raw_text.splitlines():
        line = raw_line.strip()
        if not line:
            continue

        cleaned = re.sub(r"(?i)\b(?:url|domain|ip|address|ioc|indicators?|indicator)\b\s*[-:]+\s*", "", line)
        cleaned = re.sub(r"(?i)\b(?:url|domain|ip|address|ioc|indicators?|indicator)\b", "", cleaned)

        for token in re.split(r"[\s,;|]+", cleaned):
            normalized_token = token.lstrip(_TOKEN_LEADING_STRIP_CHARS).rstrip(_TOKEN_TRAILING_STRIP_CHARS)
            if not normalized_token:
                continue

            if normalized_token.lower() in LABELS:
                continue

            if any(char in normalized_token for char in SEPARATORS):
                if normalized_token in SEPARATORS:
                    continue

            candidate_tokens.append(normalized_token)

    return candidate_tokens


def _deduplicate_indicators(indicators: list[ParsedIOC]) -> list[ParsedIOC]:
    seen: set[tuple[IndicatorType | None, str]] = set()
    deduplicated: list[ParsedIOC] = []

    for indicator in indicators:
        key = (indicator.indicator_type, indicator.refanged_value.lower())
        if key in seen:
            continue

        seen.add(key)
        deduplicated.append(indicator)

    return deduplicated


def parse_iocs(values: list[str]) -> list[ParsedIOC]:
    indicators = []
    for value in values:
        if not isinstance(value, str) or not value.strip():
            continue

        parsed = parse_ioc(value)
        indicators.append(parsed)

    return _deduplicate_indicators(indicators)


def parse_bulk_text(raw_text: str) -> list[ParsedIOC]:
    values = _extract_candidates(raw_text)
    return parse_iocs(values)


def prepare_text_from_upload(file_bytes: bytes, filename: str) -> str:
    if not file_bytes:
        raise ValueError("The uploaded file is empty.")

    if len(file_bytes) > MAX_UPLOAD_FILE_SIZE_BYTES:
        raise ValueError("The uploaded file exceeds the 5 MB limit.")

    if not filename or not filename.lower().endswith((".csv", ".txt", ".xlsx")):
        raise ValueError("Unsupported file type. Please upload a .csv, .txt, or .xlsx file.")

    if filename.lower().endswith(".xlsx"):
        return _prepare_text_from_xlsx_upload(file_bytes)

    try:
        text = file_bytes.decode("utf-8")
    except UnicodeDecodeError as exc:
        raise ValueError("The uploaded file could not be decoded as UTF-8.") from exc

    if not text.strip():
        raise ValueError("The uploaded file is empty.")

    rows: list[list[str]] = []
    try:
        for row in csv.reader(io.StringIO(text), skipinitialspace=True):
            if not row:
                continue
            if len(row) != 1:
                raise ValueError("Malformed CSV file. Please provide one IOC per line.")
            rows.append([row[0].strip()])
    except csv.Error as exc:
        raise ValueError("Malformed CSV file. Please provide one IOC per line.") from exc

    if not rows:
        raise ValueError("The uploaded file is empty.")

    normalized_lines = []
    for row in rows:
        value = row[0].strip()
        if value:
            normalized_lines.append(value)

    return "\n".join(normalized_lines)


def _prepare_text_from_xlsx_upload(file_bytes: bytes) -> str:
    try:
        workbook = load_workbook(filename=BytesIO(file_bytes), read_only=True, data_only=True)
    except (BadZipFile, InvalidFileException, OSError, ValueError) as exc:
        raise ValueError("The uploaded XLSX file is corrupted or invalid.") from exc

    normalized_lines: list[str] = []

    for worksheet in workbook.worksheets:
        for row in worksheet.iter_rows(values_only=True):
            if not row:
                continue

            populated_cells = [str(cell).strip() for cell in row if cell is not None and str(cell).strip()]
            if not populated_cells:
                continue

            if len(populated_cells) != 1:
                raise ValueError("Malformed XLSX file. Please provide one IOC per row.")

            normalized_lines.append(populated_cells[0])

    if not normalized_lines:
        raise ValueError("The uploaded file is empty.")

    return "\n".join(normalized_lines)


def _is_non_actionable_ip(ip_obj) -> bool:
    """True for private, loopback, or link-local addresses (IPv4 and IPv6 alike).

    These are syntactically valid IPs but never point at real, internet-routable
    attacker infrastructure, so they should not be treated as actionable IOCs.
    """
    return ip_obj.is_private or ip_obj.is_loopback or ip_obj.is_link_local


def parse_ioc(value: str) -> ParsedIOC:
    if value is None:
        value = ""

    cleaned_value = str(value).strip()
    refanged_value = refang(cleaned_value)

    if not cleaned_value:
        return ParsedIOC(
            original_value=value,
            refanged_value=refanged_value,
            valid=False,
            reason="empty_value",
        )

    if len(cleaned_value) > MAX_LINE_LENGTH:
        return ParsedIOC(
            original_value=value,
            refanged_value=refanged_value,
            valid=False,
            reason="line_too_long",
        )

    non_actionable_ip = False

    if re.fullmatch(r"[0-9a-fA-F]{32}", refanged_value):
        indicator_type = IndicatorType.FILE_MD5
    elif re.fullmatch(r"[0-9a-fA-F]{40}", refanged_value):
        indicator_type = IndicatorType.FILE_SHA1
    elif re.fullmatch(r"[0-9a-fA-F]{64}", refanged_value):
        indicator_type = IndicatorType.FILE_SHA256
    else:
        try:
            parsed_ip = ip_address(refanged_value)
            indicator_type = IndicatorType.IP_ADDRESS
            non_actionable_ip = _is_non_actionable_ip(parsed_ip)
        except ValueError:
            unwrapped_email = _unwrap_angle_bracketed_email(refanged_value)
            if re.fullmatch(r"https?://.+", refanged_value):
                indicator_type = IndicatorType.URL
            elif unwrapped_email is not None:
                # Angle-bracket check runs before the plain email check since `[^@\s]+` would
                # otherwise also swallow the brackets as part of a single "plain" match. The
                # brackets are pure delimiters - refanged_value always stays the bracket-free
                # canonical IOC used for classification, dedup, display, and exports.
                indicator_type = IndicatorType.SENDER_EMAIL_ADDRESS
                refanged_value = unwrapped_email
            elif _EMAIL_PATTERN.fullmatch(refanged_value):
                indicator_type = IndicatorType.SENDER_EMAIL_ADDRESS
            elif is_valid_domain_candidate(refanged_value):
                indicator_type = IndicatorType.DOMAIN_NAME
            else:
                indicator_type = None

    if non_actionable_ip:
        valid = False
        reason = "non_actionable_ip_address"
    else:
        valid = indicator_type is not None
        reason = None if valid else "unsupported_indicator"

    action = None
    category = None
    generate_alert = None
    severity = None
    expiration_time = None
    if valid:
        if indicator_type in {IndicatorType.FILE_MD5, IndicatorType.FILE_SHA1, IndicatorType.FILE_SHA256}:
            action = Action.BLOCK_AND_REMEDIATE
        elif indicator_type is not IndicatorType.SENDER_EMAIL_ADDRESS:
            action = Action.BLOCK

        if indicator_type is not IndicatorType.SENDER_EMAIL_ADDRESS:
            category = Category.MALWARE
            generate_alert = True
            severity = "High"
            expiration_time = "2099-12-31T23:59:59.0Z"

    return ParsedIOC(
        original_value=value,
        refanged_value=refanged_value,
        indicator_type=indicator_type,
        action=action,
        category=category,
        generate_alert=generate_alert,
        severity=severity,
        expiration_time=expiration_time,
        valid=valid,
        reason=reason,
    )
