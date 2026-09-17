import assert from 'node:assert/strict'
import test from 'node:test'

import {
  BEST_PRACTICE_SUMMARY_ROWS,
  formatCrowdStrikeBestPracticeExpiration,
  formatDefenderBestPracticeExpirationTime,
  getBestPracticeExpirationDate,
  getBestPracticeRetentionDays,
  getSenderEmailAddressRecommendationText,
} from './expirationPolicy.js'
import { buildDefenderCsv } from './defenderCsv.js'
import { getCrowdStrikeBlockingRows } from './crowdstrikeBlockingExport.js'
import { isSenderEmailAddressIndicator } from './indicatorPresentation.js'

// A fixed base date used throughout so Best Practice date math never depends on the real
// system clock. 2026-09-01, matching the task's worked examples.
const BASE_DATE = new Date(2026, 8, 1, 10, 0, 0)

function indicator(indicatorType, refangedValue, overrides = {}) {
  return {
    original_value: refangedValue,
    refanged_value: refangedValue,
    indicator_type: indicatorType,
    action: 'Block',
    severity: 'High',
    generate_alert: true,
    valid: true,
    ...overrides,
  }
}

// ==================================================
// Retention-day mapping (items 6-14)
// ==================================================

test('IP Address (IpAddress) retains for 90 days', () => {
  assert.equal(getBestPracticeRetentionDays('IpAddress'), 90)
})

test('Domain (DomainName) retains for 90 days', () => {
  assert.equal(getBestPracticeRetentionDays('DomainName'), 90)
})

test('URL retains for 365 days', () => {
  assert.equal(getBestPracticeRetentionDays('Url'), 365)
})

test('MD5 (FileMd5) never expires', () => {
  assert.equal(getBestPracticeRetentionDays('FileMd5'), null)
})

test('SHA1 (FileSha1) never expires', () => {
  assert.equal(getBestPracticeRetentionDays('FileSha1'), null)
})

test('SHA256 (FileSha256) never expires', () => {
  assert.equal(getBestPracticeRetentionDays('FileSha256'), null)
})

test('Sender Email Address retains for 365 days - a real IOC Workbench classification, even though buildDefenderCsv currently excludes it from export', () => {
  assert.equal(getBestPracticeRetentionDays('SenderEmailAddress'), 365)
})

test('Email Domain and File Name are NOT in the policy table - IOC Workbench does not classify or export either type', () => {
  assert.equal(getBestPracticeRetentionDays('EmailDomain'), null)
  assert.equal(getBestPracticeRetentionDays('emaildomain'), null)
  assert.equal(getBestPracticeRetentionDays('FileName'), null)
  assert.equal(getBestPracticeRetentionDays('filename'), null)
})

test('CrowdStrike-internal bucket keys resolve to the same policy as their Defender counterparts', () => {
  assert.equal(getBestPracticeRetentionDays('ipv4'), 90)
  assert.equal(getBestPracticeRetentionDays('domain'), 90)
  assert.equal(getBestPracticeRetentionDays('md5'), null)
  assert.equal(getBestPracticeRetentionDays('sha256'), null)
})

test('An unrecognized IOC type has no Best Practice retention (null, not a made-up default)', () => {
  assert.equal(getBestPracticeRetentionDays('SomeUnknownType'), null)
  assert.equal(getBestPracticeRetentionDays(''), null)
  assert.equal(getBestPracticeRetentionDays(undefined), null)
})

// ==================================================
// Calendar-date calculation (item 26)
// ==================================================

test('getBestPracticeExpirationDate calculates the calendar date using calendar-day arithmetic, not shifted by timezone', () => {
  assert.equal(getBestPracticeExpirationDate('IpAddress', BASE_DATE), '2026-11-30')
  assert.equal(getBestPracticeExpirationDate('Url', BASE_DATE), '2027-09-01')
  assert.equal(getBestPracticeExpirationDate('DomainName', BASE_DATE), '2026-11-30')
  assert.equal(getBestPracticeExpirationDate('FileSha256', BASE_DATE), null)
})

test('getBestPracticeExpirationDate is unaffected by a late-in-the-day reference time (no UTC/local shift)', () => {
  const lateNight = new Date(2026, 8, 1, 23, 59, 59)
  assert.equal(getBestPracticeExpirationDate('IpAddress', lateNight), '2026-11-30')
})

// ==================================================
// Defender per-row formatting (items 16, 17)
// ==================================================

test('Defender: IP exported on 2026-09-01 produces 2026-11-30T23:59:59.0000000', () => {
  assert.equal(formatDefenderBestPracticeExpirationTime('IpAddress', BASE_DATE), '2026-11-30T23:59:59.0000000')
})

test('Defender: a hash (SHA256/MD5/SHA1) exported on 2026-09-01 produces an empty ExpirationTime', () => {
  assert.equal(formatDefenderBestPracticeExpirationTime('FileSha256', BASE_DATE), '')
  assert.equal(formatDefenderBestPracticeExpirationTime('FileMd5', BASE_DATE), '')
  assert.equal(formatDefenderBestPracticeExpirationTime('FileSha1', BASE_DATE), '')
})

test('Defender: URL exported on 2026-09-01 produces the 365-day expiration', () => {
  assert.equal(formatDefenderBestPracticeExpirationTime('Url', BASE_DATE), '2027-09-01T23:59:59.0000000')
})

// ==================================================
// CrowdStrike per-type formatting (items 18, 19, 20, 21)
// ==================================================

test('CrowdStrike: IPv4 exported on 2026-09-01 produces 30 Nov 26 23:59 UTC', () => {
  assert.equal(formatCrowdStrikeBestPracticeExpiration('ipv4', BASE_DATE), '30 Nov 26 23:59 UTC')
})

test('CrowdStrike: a hash exported on 2026-09-01 produces an empty expiration', () => {
  assert.equal(formatCrowdStrikeBestPracticeExpiration('sha256', BASE_DATE), '')
  assert.equal(formatCrowdStrikeBestPracticeExpiration('md5', BASE_DATE), '')
})

test('CrowdStrike: domain (the existing optional includeDomains export) receives the 90-day expiration', () => {
  assert.equal(formatCrowdStrikeBestPracticeExpiration('domain', BASE_DATE), '30 Nov 26 23:59 UTC')
})

test('No unsupported IOC types were added to CrowdStrike - getCrowdStrikeBlockingRows still only emits sha256/md5/ipv4(/domain)', () => {
  const indicators = [
    indicator('FileSha256', 'a'.repeat(64)),
    indicator('FileMd5', 'b'.repeat(32)),
    indicator('IpAddress', '8.8.8.8'),
    indicator('DomainName', 'evil.example'),
    indicator('Url', 'https://evil.example/path'),
    indicator('SenderEmailAddress', 'user@example.com'),
  ]

  const resolveExpiration = (type) => formatCrowdStrikeBestPracticeExpiration(type, BASE_DATE)

  const withoutDomains = getCrowdStrikeBlockingRows(indicators, {
    severity: 'high',
    description: '',
    includeDomains: false,
    expiration: resolveExpiration,
  })
  assert.deepEqual(withoutDomains.map((row) => row.type).sort(), ['ipv4', 'md5', 'sha256'])

  const withDomains = getCrowdStrikeBlockingRows(indicators, {
    severity: 'high',
    description: '',
    includeDomains: true,
    expiration: resolveExpiration,
  })
  assert.deepEqual(withDomains.map((row) => row.type).sort(), ['domain', 'ipv4', 'md5', 'sha256'])
})

test('CrowdStrike Best Practice: full row-level expiration values for a mixed export (sha256/md5/ipv4/domain)', () => {
  const indicators = [
    indicator('FileSha256', 'a'.repeat(64)),
    indicator('FileMd5', 'b'.repeat(32)),
    indicator('IpAddress', '8.8.8.8'),
    indicator('DomainName', 'evil.example'),
  ]

  const rows = getCrowdStrikeBlockingRows(indicators, {
    severity: 'high',
    description: '',
    includeDomains: true,
    expiration: (type) => formatCrowdStrikeBestPracticeExpiration(type, BASE_DATE),
  })

  const byType = Object.fromEntries(rows.map((row) => [row.type, row.expiration]))
  assert.equal(byType.sha256, '')
  assert.equal(byType.md5, '')
  assert.equal(byType.ipv4, '30 Nov 26 23:59 UTC')
  assert.equal(byType.domain, '30 Nov 26 23:59 UTC')
})

// ==================================================
// Defender: mixed-type rows in one CSV (item 15)
// ==================================================

test('Best Practice generates different ExpirationTime values for different rows in the same Defender CSV', () => {
  const indicators = [
    indicator('IpAddress', '203.0.113.5'),
    indicator('DomainName', 'evil.example'),
    indicator('Url', 'https://evil.example/path'),
    indicator('FileSha256', 'c'.repeat(64)),
  ]

  const csv = buildDefenderCsv({
    indicators,
    expirationTime: (row) => formatDefenderBestPracticeExpirationTime(row.indicator_type, BASE_DATE),
  })

  const lines = csv.replace(/^ï»¿/, '').trim().split('\r\n')
  const rows = lines.slice(1).map((line) => line.split(','))

  const expirationByType = Object.fromEntries(rows.map((row) => [row[0], row[2]]))
  assert.equal(expirationByType.IpAddress, '2026-11-30T23:59:59.0000000')
  assert.equal(expirationByType.DomainName, '2026-11-30T23:59:59.0000000')
  assert.equal(expirationByType.Url, '2027-09-01T23:59:59.0000000')
  assert.equal(expirationByType.FileSha256, '')

  // Genuinely different values coexist in the same generated CSV.
  const distinctValues = new Set(rows.map((row) => row[2]))
  assert.ok(distinctValues.size >= 3)
})

test('Best Practice expiration survives row sorting: sorted type/value order and per-type expiration both hold at once', () => {
  const indicators = [
    indicator('Url', 'https://evil.example/path'),
    indicator('FileSha256', 'c'.repeat(64)),
    indicator('IpAddress', '203.0.113.5'),
    indicator('DomainName', 'evil.example'),
  ]

  const csv = buildDefenderCsv({
    indicators,
    expirationTime: (row) => formatDefenderBestPracticeExpirationTime(row.indicator_type, BASE_DATE),
  })

  const lines = csv.replace(/^ï»¿/, '').trim().split('\r\n')
  const rows = lines.slice(1).map((line) => line.split(','))

  // Row order is grouped/sorted by type (DomainName, FileSha256, IpAddress, Url) - not the
  // pre-sort input order - and each row's own Best Practice expiration travels with it.
  assert.deepEqual(rows.map((row) => [row[0], row[2]]), [
    ['DomainName', '2026-11-30T23:59:59.0000000'],
    ['FileSha256', ''],
    ['IpAddress', '2026-11-30T23:59:59.0000000'],
    ['Url', '2027-09-01T23:59:59.0000000'],
  ])
})

// ==================================================
// SenderEmailAddress Best Practice recommendation (UX refinement 2)
// ==================================================

test('getSenderEmailAddressRecommendationText resolves to exactly "Best Practice: block the sender email address for 365 days."', () => {
  assert.equal(getSenderEmailAddressRecommendationText(), 'Best Practice: block the sender email address for 365 days.')
})

test('getSenderEmailAddressRecommendationText tracks BEST_PRACTICE_RETENTION_DAYS_BY_TYPE.senderemailaddress rather than a second unrelated literal', () => {
  const days = getBestPracticeRetentionDays('SenderEmailAddress')
  assert.equal(days, 365)
  assert.equal(getSenderEmailAddressRecommendationText(), `Best Practice: block the sender email address for ${days} days.`)
})

test('isSenderEmailAddressIndicator recognizes the real IOC Workbench classification and rejects other types', () => {
  assert.equal(isSenderEmailAddressIndicator({ indicator_type: 'SenderEmailAddress' }), true)
  assert.equal(isSenderEmailAddressIndicator({ indicator_type: 'senderemailaddress' }), true)
  assert.equal(isSenderEmailAddressIndicator({ indicator_type: 'IpAddress' }), false)
  assert.equal(isSenderEmailAddressIndicator({ indicator_type: 'Url' }), false)
  assert.equal(isSenderEmailAddressIndicator({ indicator_type: 'FileSha256' }), false)
  assert.equal(isSenderEmailAddressIndicator({}), false)
})

// ==================================================
// Best Practice info tooltip summary rows (ControlPanel)
// ==================================================

test('BEST_PRACTICE_SUMMARY_ROWS renders the documented Best Practice mapping, derived from the shared policy table', () => {
  const rows = Object.fromEntries(BEST_PRACTICE_SUMMARY_ROWS.map((row) => [row.label, row.text]))

  assert.equal(rows['IP Address'], '90 days')
  assert.equal(rows['Domain'], '90 days')
  assert.equal(rows['URL'], '1 year')
  assert.equal(rows['Hash (MD5/SHA1/SHA256)'], 'Never expires')
  assert.equal(rows['Sender Email Address'], '1 year')
})

test('BEST_PRACTICE_SUMMARY_ROWS never hardcodes a value independent of getBestPracticeRetentionDays', () => {
  for (const row of BEST_PRACTICE_SUMMARY_ROWS) {
    const days = getBestPracticeRetentionDays(row.indicatorType)
    const expectedText = days === null ? 'Never expires' : days === 365 ? '1 year' : `${days} days`
    assert.equal(row.text, expectedText)
  }
})
