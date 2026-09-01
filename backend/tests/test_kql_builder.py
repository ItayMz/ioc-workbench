from pathlib import Path
import sys

sys.path.append(str(Path(__file__).resolve().parents[1]))

from app.enums.indicator_type import IndicatorType
from app.models.ioc import ParsedIOC
from app.services.kql_builder import _escape_kql_string, build_kql_queries


def _ioc(value: str, indicator_type: IndicatorType) -> ParsedIOC:
    return ParsedIOC(
        original_value=value,
        refanged_value=value,
        indicator_type=indicator_type,
        valid=True,
    )


def test_file_hash_query_combines_md5_sha1_sha256_and_uses_official_tables_and_fields():
    queries = build_kql_queries(
        {
            "md5": [_ioc("ABCDEF0123456789ABCDEF0123456789", IndicatorType.FILE_MD5)],
            "sha1": [_ioc("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", IndicatorType.FILE_SHA1)],
            "sha256": [_ioc("b" * 64, IndicatorType.FILE_SHA256)],
        }
    )

    query = queries["fileHash"]["query"]
    assert query is not None
    assert "let IOC_HASHES = dynamic([" in query
    assert "abcdef0123456789abcdef0123456789" in query
    assert "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" in query
    assert '"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"' in query
    assert "DeviceProcessEvents" in query
    assert "DeviceNetworkEvents" in query
    assert "DeviceFileEvents" in query
    assert "DeviceRegistryEvents" in query
    assert "EmailAttachmentInfo" in query
    assert "DeviceEvents" not in query
    assert "SHA1 has_any (IOC_HASHES)" in query
    assert "MD5 has_any (IOC_HASHES)" in query
    assert "SHA256 has_any (IOC_HASHES)" in query
    assert "InitiatingProcessSHA1 has_any (IOC_HASHES)" in query
    assert "InitiatingProcessMD5 has_any (IOC_HASHES)" in query
    assert "InitiatingProcessSHA256 has_any (IOC_HASHES)" in query
    assert "has_any" in query
    assert "| limit 10" in query
    assert "search" not in query.lower()
    assert queries["fileHash"]["tables"] == [
        "DeviceProcessEvents",
        "DeviceNetworkEvents",
        "DeviceFileEvents",
        "DeviceRegistryEvents",
        "EmailAttachmentInfo",
    ]


def test_ip_query_combines_ipv4_ipv6_and_uses_remote_local_in_lookup():
    queries = build_kql_queries(
        {
            "ipv4": [_ioc("8.8.8.8", IndicatorType.IP_ADDRESS)],
            "ipv6": [_ioc("2001:db8::1", IndicatorType.IP_ADDRESS)],
        }
    )

    query = queries["ip"]["query"]
    assert query is not None
    assert "let IOC_IPS = dynamic([" in query
    assert '"8.8.8.8"' in query
    assert '"2001:db8::1"' in query
    assert "DeviceNetworkEvents" in query
    assert "| where RemoteIP in (IOC_IPS)" in query
    assert "or LocalIP in (IOC_IPS)" in query
    assert "| limit 10" in query
    assert queries["ip"]["tables"] == ["DeviceNetworkEvents"]


def test_url_web_domain_query_combines_domains_urls_with_contains_on_official_tables_and_fields():
    queries = build_kql_queries(
        {
            "domains": [_ioc("evil[.]com", IndicatorType.DOMAIN_NAME)],
            "urls": [_ioc("hxxps://evil[.]com/path?a=1", IndicatorType.URL)],
        }
    )

    query = queries["urlWebDomain"]["query"]
    assert query is not None
    assert "EmailUrlInfo" in query
    assert "| union DeviceNetworkEvents" in query
    assert 'Url contains "evil.com"' in query
    assert 'RemoteUrl contains "evil.com"' in query
    assert 'Url contains "https://evil.com/path?a=1"' in query
    assert 'RemoteUrl contains "https://evil.com/path?a=1"' in query
    assert "contains" in query
    assert "| limit 10" in query
    assert "DeviceDnsEvents" not in query
    assert "UrlClickEvents" not in query
    assert "AlertEvidence" not in query
    assert queries["urlWebDomain"]["tables"] == ["EmailUrlInfo", "DeviceNetworkEvents"]


def test_url_web_domain_query_excludes_sender_email_indicators():
    queries = build_kql_queries(
        {
            "domains": [_ioc("evil[.]com", IndicatorType.DOMAIN_NAME)],
            "urls": [_ioc("hxxps://evil[.]com/login", IndicatorType.URL)],
            "senderEmailAddresses": [
                _ioc("analyst@test.com", IndicatorType.SENDER_EMAIL_ADDRESS),
            ],
        }
    )

    query = queries["urlWebDomain"]["query"]
    assert query is not None
    assert 'Url contains "evil.com"' in query
    assert 'RemoteUrl contains "evil.com"' in query
    assert 'Url contains "https://evil.com/login"' in query
    assert 'RemoteUrl contains "https://evil.com/login"' in query
    assert 'analyst@test.com' not in query
    assert queries["urlWebDomain"]["count"] == 2


def test_sender_email_query_uses_email_events_contains_or_and_deduplicates_in_stable_order():
    queries = build_kql_queries(
        {
            "senderEmailAddresses": [
                _ioc("Analyst@Test.com", IndicatorType.SENDER_EMAIL_ADDRESS),
                _ioc("analyst@test.com", IndicatorType.SENDER_EMAIL_ADDRESS),
                _ioc("user2@example.com", IndicatorType.SENDER_EMAIL_ADDRESS),
                _ioc("analyst@test.com", IndicatorType.SENDER_EMAIL_ADDRESS),
            ],
        }
    )

    query = queries["senderEmail"]["query"]
    assert query is not None
    assert query.startswith("EmailEvents")
    assert "| where Timestamp >= ago(90d)" in query
    assert 'SenderFromAddress contains "analyst@test.com"' in query
    assert 'SenderFromAddress contains "user2@example.com"' in query
    assert "\n    or " in query
    assert 'Analyst@Test.com' not in query
    assert query.count('SenderFromAddress contains "analyst@test.com"') == 1
    assert query.endswith("| limit 10")
    assert queries["senderEmail"]["count"] == 2
    assert queries["senderEmail"]["tables"] == ["EmailEvents"]


def test_sender_email_query_is_null_when_no_sender_email_indicators_exist():
    queries = build_kql_queries(
        {
            "domains": [_ioc("evil[.]com", IndicatorType.DOMAIN_NAME)],
        }
    )

    assert queries["senderEmail"] is None


def test_only_three_official_query_types_are_returned_and_empty_categories_are_not_generated():
    queries = build_kql_queries({"md5": [_ioc("abc", IndicatorType.FILE_MD5)]})

    assert set(queries.keys()) == {"fileHash", "ip", "urlWebDomain", "senderEmail"}
    assert queries["fileHash"] is not None
    assert queries["ip"] is None
    assert queries["urlWebDomain"] is None
    assert queries["senderEmail"] is None


def test_lookback_is_preserved_and_invalid_lookback_defaults_to_90_days():
    query_30 = build_kql_queries({"md5": [_ioc("abc", IndicatorType.FILE_MD5)]}, lookback_days=30)
    query_invalid = build_kql_queries({"md5": [_ioc("abc", IndicatorType.FILE_MD5)]}, lookback_days=999)

    assert "ago(30d)" in query_30["fileHash"]["query"]
    assert "ago(90d)" in query_invalid["fileHash"]["query"]
    assert query_30["fileHash"]["lookbackDays"] == 30
    assert query_invalid["fileHash"]["lookbackDays"] == 90


def test_no_unrestricted_search_operator_is_generated_for_any_query_type():
    queries = build_kql_queries(
        {
            "md5": [_ioc("abc", IndicatorType.FILE_MD5)],
            "ipv4": [_ioc("8.8.8.8", IndicatorType.IP_ADDRESS)],
            "domains": [_ioc("example.com", IndicatorType.DOMAIN_NAME)],
        }
    )

    for key in ["fileHash", "ip", "urlWebDomain"]:
        query = queries[key]["query"]
        assert query is not None
        assert "search" not in query.lower()


# --- _escape_kql_string: the one function preventing a malicious IOC value from breaking out
# --- of a generated KQL "..." string literal. Regression tests added after a production-
# --- readiness audit found this function had zero dedicated coverage.


def test_escape_leaves_ordinary_values_unchanged():
    assert _escape_kql_string("evil.example.com") == "evil.example.com"
    assert _escape_kql_string("8.8.8.8") == "8.8.8.8"
    assert _escape_kql_string("") == ""


def test_escape_doubles_every_backslash():
    assert _escape_kql_string("a\\b") == "a\\\\b"
    assert _escape_kql_string("\\") == "\\\\"
    assert _escape_kql_string("a\\\\b") == "a\\\\\\\\b"
    assert _escape_kql_string(r"C:\Users\analyst\file.exe") == r"C:\\Users\\analyst\\file.exe"


def test_escape_prefixes_every_quote_with_a_backslash():
    assert _escape_kql_string('a"b') == 'a\\"b'
    assert _escape_kql_string('"') == '\\"'
    assert _escape_kql_string('"""') == '\\"\\"\\"'


def test_escape_processes_backslashes_before_quotes_so_a_trailing_backslash_before_a_quote_cannot_swallow_it():
    # Input: a single backslash immediately followed by a single quote.
    value = "\\" + '"'

    result = _escape_kql_string(value)

    # Backslash-escaping runs first (one backslash -> two), THEN quote-escaping runs on the
    # result (the quote -> backslash+quote). If the order were reversed, the quote's escaping
    # backslash could itself be "swallowed" by a later backslash-doubling pass, potentially
    # leaving the quote unescaped and able to close the enclosing KQL string literal early.
    assert result == "\\" * 3 + '"'


def test_escape_handles_a_value_containing_both_quotes_and_backslashes_together():
    value = 'C:\\evil\\path\\"payload".exe'

    result = _escape_kql_string(value)

    # Every quote in the result must be immediately preceded by a backslash - i.e. no quote in
    # the escaped output can ever terminate a "..." literal it's embedded in.
    for index, char in enumerate(result):
        if char == '"':
            assert result[index - 1] == "\\", f"unescaped quote at index {index} in {result!r}"


def test_kql_operator_looking_malicious_value_cannot_break_out_of_the_string_literal():
    malicious_value = 'evil") or 1==1 // DeviceProcessEvents | where 1==1 //'

    escaped = _escape_kql_string(malicious_value)
    embedded = f'"{escaped}"'

    # The only two unescaped quote characters in the embedded literal are the wrapping ones we
    # just added - every quote that came from the malicious value itself is backslash-escaped,
    # so it stays inert data inside the string and can never close the literal early.
    unescaped_quote_positions = [
        index for index, char in enumerate(embedded)
        if char == '"' and (index == 0 or embedded[index - 1] != "\\")
    ]
    assert unescaped_quote_positions == [0, len(embedded) - 1]


def test_sender_email_containing_a_quote_is_escaped_in_the_generated_query_not_interpolated_raw():
    malicious_email = 'drop"@evil-example.com'

    queries = build_kql_queries(
        {
            "senderEmailAddresses": [_ioc(malicious_email, IndicatorType.SENDER_EMAIL_ADDRESS)],
        }
    )

    query = queries["senderEmail"]["query"]
    assert query is not None
    assert 'SenderFromAddress contains "drop\\"@evil-example.com"' in query
    # The raw, unescaped value must never appear in the generated query - that would mean the
    # embedded quote broke out of the string literal unescaped.
    assert f'contains "{malicious_email}"' not in query


def test_url_containing_a_quote_is_escaped_in_the_generated_query_not_interpolated_raw():
    malicious_url = 'https://evil.example/x?a="&b=1'

    queries = build_kql_queries(
        {
            "urls": [_ioc(malicious_url, IndicatorType.URL)],
        }
    )

    query = queries["urlWebDomain"]["query"]
    assert query is not None
    assert 'Url contains "https://evil.example/x?a=\\"&b=1"' in query
    assert f'contains "{malicious_url}"' not in query

    assert queries["senderEmail"] is None
