from pathlib import Path
import sys
from io import BytesIO

from openpyxl import Workbook
import tldextract

sys.path.append(str(Path(__file__).resolve().parents[1]))

from app.enums.action import Action
from app.enums.category import Category
from app.enums.indicator_type import IndicatorType
import app.services.parser as parser_service
from app.services.parser import parse_bulk_text, parse_ioc, prepare_text_from_upload


def test_parse_ioc_returns_enum_indicator_for_url():
    parsed = parse_ioc("https://example.com")

    assert parsed.indicator_type is IndicatorType.URL
    assert parsed.valid is True


def test_parse_ioc_returns_enum_indicator_for_ip_and_domain():
    ip_ioc = parse_ioc("8.8.8.8")
    domain_ioc = parse_ioc("example.com")

    assert ip_ioc.indicator_type is IndicatorType.IP_ADDRESS
    assert domain_ioc.indicator_type is IndicatorType.DOMAIN_NAME


def test_parse_ioc_returns_enum_indicator_for_email_and_hashes():
    email_ioc = parse_ioc("user@example.com")
    md5_ioc = parse_ioc("0123456789abcdef0123456789abcdef")
    sha1_ioc = parse_ioc("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa")
    sha256_ioc = parse_ioc("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa")

    assert email_ioc.indicator_type is IndicatorType.SENDER_EMAIL_ADDRESS
    assert md5_ioc.indicator_type is IndicatorType.FILE_MD5
    assert sha1_ioc.indicator_type is IndicatorType.FILE_SHA1
    assert sha256_ioc.indicator_type is IndicatorType.FILE_SHA256


def test_parse_ioc_rejects_dotted_technical_identifiers_as_domains():
    namespace_ioc = parse_ioc("System.Management.Automation.AmsiUtils")
    executable_ioc = parse_ioc("powershell.exe")

    assert namespace_ioc.valid is False
    assert namespace_ioc.indicator_type is None
    assert namespace_ioc.reason == "unsupported_indicator"

    assert executable_ioc.valid is False
    assert executable_ioc.indicator_type is None
    assert executable_ioc.reason == "unsupported_indicator"


def test_parse_ioc_accepts_valid_public_domains():
    valid_domains = [
        "aisrael.org",
        "fine-work-team.com",
        "gravityzone.army",
        "example.co.uk",
        "subdomain.example.com",
    ]

    for domain in valid_domains:
        parsed = parse_ioc(domain)
        assert parsed.valid is True
        assert parsed.indicator_type is IndicatorType.DOMAIN_NAME


def test_domain_validation_uses_offline_public_suffix_snapshot_without_network_fetch(monkeypatch):
    extractor = parser_service._PUBLIC_SUFFIX_EXTRACTOR
    assert getattr(extractor, "suffix_list_urls", None) == ()
    assert getattr(extractor, "fallback_to_snapshot", None) is True

    def fail_if_network_lookup_attempted(*_args, **_kwargs):
        raise AssertionError("network suffix list fetch should not be attempted")

    monkeypatch.setattr(tldextract.suffix_list, "find_first_response", fail_if_network_lookup_attempted)

    assert parse_ioc("example.com").indicator_type is IndicatorType.DOMAIN_NAME
    assert parse_ioc("example.co.uk").indicator_type is IndicatorType.DOMAIN_NAME
    assert parse_ioc("System.Management.Automation.AmsiUtils").indicator_type is None
    assert parse_ioc("powershell.exe").indicator_type is None


def test_hash_indicators_get_block_and_remediate_action():
    md5_ioc = parse_ioc("0123456789abcdef0123456789abcdef")
    sha1_ioc = parse_ioc("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa")
    sha256_ioc = parse_ioc("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa")

    assert md5_ioc.action is Action.BLOCK_AND_REMEDIATE
    assert sha1_ioc.action is Action.BLOCK_AND_REMEDIATE
    assert sha256_ioc.action is Action.BLOCK_AND_REMEDIATE


def test_non_hash_indicators_get_block_action_and_invalid_have_none():
    url_ioc = parse_ioc("https://example.com")
    ip_ioc = parse_ioc("8.8.8.8")
    domain_ioc = parse_ioc("example.com")
    email_ioc = parse_ioc("user@example.com")
    invalid_ioc = parse_ioc("not-an-ioc")

    assert url_ioc.action is Action.BLOCK
    assert ip_ioc.action is Action.BLOCK
    assert domain_ioc.action is Action.BLOCK
    assert email_ioc.action is None
    assert invalid_ioc.action is None


def test_valid_indicators_get_malware_category_and_alerts():
    url_ioc = parse_ioc("https://example.com")
    hash_ioc = parse_ioc("0123456789abcdef0123456789abcdef")
    email_ioc = parse_ioc("user@example.com")

    assert url_ioc.category is Category.MALWARE
    assert url_ioc.generate_alert is True
    assert hash_ioc.category is Category.MALWARE
    assert hash_ioc.generate_alert is True
    assert email_ioc.category is None
    assert email_ioc.generate_alert is None


def test_invalid_indicators_have_no_category_or_alerts():
    invalid_ioc = parse_ioc("not-an-ioc")

    assert invalid_ioc.category is None
    assert invalid_ioc.generate_alert is None


def test_valid_indicators_get_severity_and_expiration_defaults():
    url_ioc = parse_ioc("https://example.com")
    hash_ioc = parse_ioc("0123456789abcdef0123456789abcdef")
    email_ioc = parse_ioc("user@example.com")

    assert url_ioc.severity == "High"
    assert url_ioc.expiration_time == "2099-12-31T23:59:59.0Z"
    assert hash_ioc.severity == "High"
    assert hash_ioc.expiration_time == "2099-12-31T23:59:59.0Z"
    assert email_ioc.severity is None
    assert email_ioc.expiration_time is None


def test_invalid_indicators_have_no_severity_or_expiration_defaults():
    invalid_ioc = parse_ioc("not-an-ioc")

    assert invalid_ioc.severity is None
    assert invalid_ioc.expiration_time is None


def test_parse_bulk_text_handles_empty_and_whitespace_input():
    assert parse_bulk_text("") == []
    assert parse_bulk_text("   \n\t  ") == []


def test_parse_bulk_text_trims_whitespace_and_ignores_blank_lines():
    indicators = parse_bulk_text("\n  https://example.com   \n\n  8.8.8.8  \n")

    assert [indicator.refanged_value for indicator in indicators] == ["https://example.com", "8.8.8.8"]
    assert [indicator.indicator_type for indicator in indicators] == [IndicatorType.URL, IndicatorType.IP_ADDRESS]


def test_parse_bulk_text_includes_email_addresses_as_valid_indicators():
    indicators = parse_bulk_text("user@test.com\n1.1.1.1\nevil.com")

    assert [indicator.refanged_value for indicator in indicators] == ["user@test.com", "1.1.1.1", "evil.com"]
    assert [indicator.indicator_type for indicator in indicators] == [
        IndicatorType.SENDER_EMAIL_ADDRESS,
        IndicatorType.IP_ADDRESS,
        IndicatorType.DOMAIN_NAME,
    ]


def test_parse_ioc_plain_email_is_unaffected():
    parsed = parse_ioc("example@gmail.com")

    assert parsed.refanged_value == "example@gmail.com"
    assert parsed.indicator_type is IndicatorType.SENDER_EMAIL_ADDRESS
    assert parsed.valid is True


def test_parse_ioc_angle_bracketed_email_normalizes_to_the_bracket_free_canonical_value():
    # "<" / ">" are delimiters, not part of the SenderEmailAddress IOC - the canonical value
    # (classification, dedup, display, exports) must never include them.
    parsed = parse_ioc("<example@gmail.com>")

    assert parsed.refanged_value == "example@gmail.com"
    assert parsed.indicator_type is IndicatorType.SENDER_EMAIL_ADDRESS
    assert parsed.valid is True


def test_parse_ioc_does_not_absorb_unrelated_angle_brackets():
    parsed = parse_ioc("<not an email>")

    assert parsed.valid is False
    assert parsed.indicator_type is None

    double_wrapped = parse_ioc("<a@b.com><c@d.com>")
    assert double_wrapped.indicator_type is None


def test_parse_bulk_text_deduplicates_bracketed_and_plain_email_to_one_indicator():
    indicators = parse_bulk_text("example@gmail.com\n<example@gmail.com>")

    assert len(indicators) == 1
    assert indicators[0].refanged_value == "example@gmail.com"
    assert indicators[0].indicator_type is IndicatorType.SENDER_EMAIL_ADDRESS


def test_parse_bulk_text_deduplicates_bracketed_email_first_to_the_same_canonical_value():
    indicators = parse_bulk_text("<example@gmail.com>\nexample@gmail.com")

    assert len(indicators) == 1
    assert indicators[0].refanged_value == "example@gmail.com"


def test_parse_bulk_text_rejects_dotted_technical_identifiers_and_keeps_urls_valid():
    indicators = parse_bulk_text(
        "\n".join([
            "System.Management.Automation.AmsiUtils",
            "powershell.exe",
            "hxxps://fine-work-team[.]com/6272",
            "example.co.uk",
        ])
    )

    by_value = {indicator.refanged_value: indicator for indicator in indicators}
    assert by_value["System.Management.Automation.AmsiUtils"].valid is False
    assert by_value["System.Management.Automation.AmsiUtils"].indicator_type is None
    assert by_value["powershell.exe"].valid is False
    assert by_value["powershell.exe"].indicator_type is None
    assert by_value["https://fine-work-team.com/6272"].indicator_type is IndicatorType.URL
    assert by_value["example.co.uk"].indicator_type is IndicatorType.DOMAIN_NAME


def test_parse_bulk_text_representative_sample_counts_and_false_positive_regression():
    raw_text = """
,
מצ"ב מזהים נוספים:

כתובות URL

hxxps://aisrael[.]org
hxxps://fine-work-team[.]com/6272
hxxps://gpurq.gravityzone[.]army/019f2a71-8c43-7b95-a6d2-3e8471f9c520
hxxps://i.ibb.co/Q7yqNJpr/init-block.jpg

מפתחות ומזהים טכניים

System.Management.Automation.AmsiUtils
amsiContext

RC4 Key
BWJFEesMEqRvjQbm

XOR Key
CG5doxgmBLh457ZH#7qJkmkIlR7EA^o%

Native APIs

VirtualAlloc
CreateThread
WaitForSingleObject
InternetOpenUrlA
InternetReadFile

פרטי הרצה

Hidden powershell.exe via StandardInput
RWX memory allocation
Reflective PE loading

ערכי SHA 256

3223177b69f173cb14a04079b0864f9fb91be6f1c05d872e48bedef912ee47b9
f394e1affdb73433e181f2e1891bb143456c5f01efa670b6bb7fb549c7411e0c
3b159b0827d00f20a3452c29138252c073d772438e44fae536c9dc9c9e0f7a63
6d5947019387f4410168d07d1a7895a411a146b013bfbef39b6af6f82c1e7a43
933904c10245ff7bfb9e2b9ea7875f6a73fbbc25267b5c5a8f311f3e38deb0aa
126705afa300efcdab8d016f0c176f60ca592f017cb05c264aa0790c23c4f7f1
936c5175046bd2a7dc0c368bafc7366105623a72b4a3578c7330782a7fee4bc0
"""

    indicators = parse_bulk_text(raw_text)
    valid_indicators = [indicator for indicator in indicators if indicator.valid]

    url_count = sum(1 for indicator in valid_indicators if indicator.indicator_type is IndicatorType.URL)
    sha256_count = sum(1 for indicator in valid_indicators if indicator.indicator_type is IndicatorType.FILE_SHA256)
    domain_count = sum(1 for indicator in valid_indicators if indicator.indicator_type is IndicatorType.DOMAIN_NAME)

    assert url_count == 4
    assert sha256_count == 7
    assert domain_count == 0
    assert all(indicator.refanged_value != "System.Management.Automation.AmsiUtils" for indicator in valid_indicators)
    assert all(indicator.refanged_value != "powershell.exe" for indicator in valid_indicators)


def test_prepare_text_csv_path_rejects_false_positive_domains_after_parsing():
    csv_content = "\n".join([
        "System.Management.Automation.AmsiUtils",
        "powershell.exe",
        "subdomain.example.com",
        "hxxps://fine-work-team[.]com/6272",
    ])

    prepared = prepare_text_from_upload(csv_content.encode("utf-8"), "sample.csv")
    indicators = parse_bulk_text(prepared)
    by_value = {indicator.refanged_value: indicator for indicator in indicators}

    assert by_value["System.Management.Automation.AmsiUtils"].indicator_type is None
    assert by_value["powershell.exe"].indicator_type is None
    assert by_value["subdomain.example.com"].indicator_type is IndicatorType.DOMAIN_NAME
    assert by_value["https://fine-work-team.com/6272"].indicator_type is IndicatorType.URL


def test_prepare_text_xlsx_path_rejects_false_positive_domains_after_parsing():
    workbook = Workbook()
    worksheet = workbook.active
    worksheet.append(["System.Management.Automation.AmsiUtils"])
    worksheet.append(["powershell.exe"])
    worksheet.append(["gravityzone.army"])
    worksheet.append(["hxxps://aisrael[.]org"])

    buffer = BytesIO()
    workbook.save(buffer)

    prepared = prepare_text_from_upload(buffer.getvalue(), "sample.xlsx")
    indicators = parse_bulk_text(prepared)
    by_value = {indicator.refanged_value: indicator for indicator in indicators}

    assert by_value["System.Management.Automation.AmsiUtils"].indicator_type is None
    assert by_value["powershell.exe"].indicator_type is None
    assert by_value["gravityzone.army"].indicator_type is IndicatorType.DOMAIN_NAME
    assert by_value["https://aisrael.org"].indicator_type is IndicatorType.URL


def test_parse_ioc_marks_private_and_loopback_ipv4_as_non_actionable():
    non_actionable_values = [
        "127.0.0.1",
        "10.0.0.5",
        "172.16.5.5",
        "192.168.1.1",
        "169.254.10.10",
    ]

    for value in non_actionable_values:
        parsed = parse_ioc(value)
        assert parsed.indicator_type is IndicatorType.IP_ADDRESS
        assert parsed.valid is False
        assert parsed.reason == "non_actionable_ip_address"


def test_parse_ioc_marks_private_and_loopback_ipv6_as_non_actionable():
    non_actionable_values = ["::1", "fe80::1", "fc00::1"]

    for value in non_actionable_values:
        parsed = parse_ioc(value)
        assert parsed.indicator_type is IndicatorType.IP_ADDRESS
        assert parsed.valid is False
        assert parsed.reason == "non_actionable_ip_address"


def test_parse_ioc_keeps_public_ips_actionable():
    for value in ["8.8.8.8", "1.1.1.1"]:
        parsed = parse_ioc(value)
        assert parsed.indicator_type is IndicatorType.IP_ADDRESS
        assert parsed.valid is True
        assert parsed.reason is None


def test_parse_ioc_does_not_affect_urls_containing_private_ips():
    parsed = parse_ioc("http://127.0.0.1/admin")

    assert parsed.indicator_type is IndicatorType.URL
    assert parsed.valid is True
    assert parsed.reason is None


def test_parse_bulk_text_excludes_non_actionable_ips_from_valid_output():
    indicators = parse_bulk_text("127.0.0.1\n8.8.8.8\n192.168.1.1\nfe80::1\n1.1.1.1")
    valid_values = [indicator.refanged_value for indicator in indicators if indicator.valid]

    assert valid_values == ["8.8.8.8", "1.1.1.1"]

    non_actionable = {indicator.refanged_value: indicator for indicator in indicators if not indicator.valid}
    assert non_actionable["127.0.0.1"].reason == "non_actionable_ip_address"
    assert non_actionable["192.168.1.1"].reason == "non_actionable_ip_address"
    assert non_actionable["fe80::1"].reason == "non_actionable_ip_address"


def test_extract_candidates_preserves_standalone_ipv6_addresses():
    assert parser_service._extract_candidates("::1") == ["::1"]
    assert parser_service._extract_candidates("[::1]") == ["::1"]
    assert parser_service._extract_candidates("fe80::1 fc00::1 2001:db8::1") == [
        "fe80::1",
        "fc00::1",
        "2001:db8::1",
    ]


def test_extract_candidates_still_strips_trailing_colon_from_prose():
    # Regression: trailing ":" used as a label/list separator in freeform prose (not part of
    # an IPv6 address) must still be stripped, e.g. "1.2.3.4: suspicious host".
    assert parser_service._extract_candidates("the address 1.2.3.4: suspicious") == [
        "the",
        "1.2.3.4",
        "suspicious",
    ]


def test_extract_candidates_still_strips_surrounding_punctuation_for_normal_iocs():
    candidates = parser_service._extract_candidates(
        "IP Address: 1.2.3.4\nIndicators: evil.com, 8.8.8.8; hxxps://bad.com/login"
    )

    assert candidates == ["1.2.3.4", "evil.com", "8.8.8.8", "hxxps://bad.com/login"]


def test_parse_bulk_text_standalone_ipv6_loopback_reaches_parse_ioc_intact():
    indicators = parse_bulk_text("::1")

    assert len(indicators) == 1
    assert indicators[0].refanged_value == "::1"
    assert indicators[0].indicator_type is IndicatorType.IP_ADDRESS
    assert indicators[0].valid is False
    assert indicators[0].reason == "non_actionable_ip_address"


def test_parse_bulk_text_excludes_standalone_ipv6_loopback_from_mixed_input():
    indicators = parse_bulk_text("8.8.8.8 ::1 1.1.1.1")
    valid_values = [indicator.refanged_value for indicator in indicators if indicator.valid]

    assert valid_values == ["8.8.8.8", "1.1.1.1"]

    loopback = next(indicator for indicator in indicators if indicator.refanged_value == "::1")
    assert loopback.indicator_type is IndicatorType.IP_ADDRESS
    assert loopback.valid is False
    assert loopback.reason == "non_actionable_ip_address"


def test_parse_ioc_rejects_extremely_long_input_without_crashing():
    parsed = parse_ioc("x" * 20000)

    assert parsed.valid is False
    assert parsed.reason == "line_too_long"


def test_prepare_text_from_upload_rejects_empty_files():
    try:
        prepare_text_from_upload(b"", "test.csv")
    except ValueError as exc:
        assert "empty" in str(exc).lower()
    else:
        raise AssertionError("Expected ValueError for empty upload")


def test_prepare_text_from_upload_rejects_unsupported_file_types():
    try:
        prepare_text_from_upload(b"https://example.com", "test.exe")
    except ValueError as exc:
        assert "unsupported" in str(exc).lower()
    else:
        raise AssertionError("Expected ValueError for unsupported file type")


def test_prepare_text_from_upload_rejects_invalid_utf8():
    try:
        prepare_text_from_upload(b"\xff\xfe\x00", "test.csv")
    except ValueError as exc:
        assert "utf-8" in str(exc).lower()
    else:
        raise AssertionError("Expected ValueError for invalid UTF-8")


def test_prepare_text_from_upload_rejects_malformed_csv():
    try:
        prepare_text_from_upload(b"https://example.com,8.8.8.8\nhttps://example.com", "test.csv")
    except ValueError as exc:
        assert "malformed csv" in str(exc).lower()
    else:
        raise AssertionError("Expected ValueError for malformed CSV")


def test_prepare_text_from_upload_accepts_xlsx_with_blank_rows_and_mixed_types():
    workbook = Workbook()
    worksheet = workbook.active
    worksheet.append(["8.8.8.8"])
    worksheet.append([None])
    worksheet.append([12345])
    worksheet.append(["evil.com"])

    buffer = BytesIO()
    workbook.save(buffer)

    prepared = prepare_text_from_upload(buffer.getvalue(), "sample.xlsx")
    assert prepared == "8.8.8.8\n12345\nevil.com"


def test_prepare_text_from_upload_rejects_corrupted_xlsx():
    try:
        prepare_text_from_upload(b"not-a-valid-workbook", "bad.xlsx")
    except ValueError as exc:
        assert "xlsx" in str(exc).lower() and "invalid" in str(exc).lower()
    else:
        raise AssertionError("Expected ValueError for corrupted XLSX")


def test_prepare_text_from_upload_reads_multiple_xlsx_sheets_and_ignores_blank_rows():
    workbook = Workbook()
    first = workbook.active
    first.title = "SheetA"
    first.append(["https://one.example"])
    first.append([None])

    second = workbook.create_sheet(title="SheetB")
    second.append(["8.8.8.8"])

    third = workbook.create_sheet(title="Blank")
    third.append([None])

    buffer = BytesIO()
    workbook.save(buffer)

    prepared = prepare_text_from_upload(buffer.getvalue(), "multi.xlsx")
    assert prepared == "https://one.example\n8.8.8.8"
