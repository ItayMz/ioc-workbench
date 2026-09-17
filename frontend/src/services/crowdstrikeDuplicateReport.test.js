import assert from 'node:assert/strict'
import test from 'node:test'

import {
  analyzeCrowdStrikeDuplicateValues,
  extractCandidateIndicatorValues,
  isCrowdStrikeSnapshotValuePresent,
  shouldWarnDifferentCrowdStrikeImport,
} from './crowdstrikeDuplicateReport.js'

const MD5_VALUE = '00bbb8ccae918fd6b7fdd04534db535c'
const SHA256_VALUE = '0127e1bb6fc9ded61e0aa2418994fe6a51f949db9dceae64f8801a498495f5b4'

// A realistic copied CrowdStrike Error Report: header/column noise, gapped row numbers, "--"
// placeholders, and a generic "Warning" severity line alongside the actual Details message.
const FULL_ERROR_REPORT = `
Error report
132 items
Row number
Indicator value
Column field
Column value
Severity
Details

1
${MD5_VALUE}
--
--
Warning
Warning: Duplicate type: 'md5' and value: '${MD5_VALUE}' combination.

85
${SHA256_VALUE}
--
--
Warning
Warning: Duplicate type: 'sha256' and value: '${SHA256_VALUE}' combination.
`

function snapshotRow(type, value, overrides = {}) {
  return {
    type,
    value,
    action: type === 'ipv4' || type === 'domain' ? 'detect' : 'prevent',
    severity: 'high',
    description: '',
    platforms: 'windows,mac,linux',
    expiration: '',
    applied_globally: 'TRUE',
    ...overrides,
  }
}

// ==================================================
// Candidate value extraction (shape/boundary-based, independent of the snapshot)
// ==================================================

test('extracts complete IOC-shaped values from a full Error Report, ignoring row numbers/headers/"--"/generic Warning text', () => {
  const values = extractCandidateIndicatorValues(FULL_ERROR_REPORT)
  assert.deepEqual(values, [MD5_VALUE, SHA256_VALUE])
})

test('extracts values from a plain values-only paste (no Warning/Details/Duplicate messages at all)', () => {
  const values = extractCandidateIndicatorValues([MD5_VALUE, SHA256_VALUE].join('\n'))
  assert.deepEqual(values, [MD5_VALUE, SHA256_VALUE])
})

test('empty text produces zero candidate values', () => {
  assert.deepEqual(extractCandidateIndicatorValues(''), [])
  assert.deepEqual(extractCandidateIndicatorValues(null), [])
  assert.deepEqual(extractCandidateIndicatorValues(undefined), [])
})

test('random text with no complete IOC-shaped values produces zero candidates', () => {
  const text = 'Everything imported successfully. No errors were reported for this batch.'
  assert.deepEqual(extractCandidateIndicatorValues(text), [])
})

test('a partial/truncated hash value (wrong length) is never extracted', () => {
  const truncated = MD5_VALUE.slice(0, 28) // 28 of 32 hex chars
  assert.deepEqual(extractCandidateIndicatorValues(truncated), [])
})

test('a value embedded inside a longer token is never extracted on its own', () => {
  // A 32-char run sitting inside a 40-char hex run must not be split out as a standalone md5.
  const longerHexRun = 'a'.repeat(40)
  assert.deepEqual(extractCandidateIndicatorValues(longerHexRun), [])

  // A domain must not be extracted from inside a longer, different hostname.
  assert.deepEqual(extractCandidateIndicatorValues('evil-example.com'), ['evil-example.com'])
  assert.equal(extractCandidateIndicatorValues('evil-example.com').includes('example.com'), false)
})

test('mixed MD5 and SHA256 values are both extracted, plus IPv4 and domain shapes', () => {
  const text = [MD5_VALUE, SHA256_VALUE, '203.0.113.5', 'evil.example'].join('\n')
  assert.deepEqual(extractCandidateIndicatorValues(text), [MD5_VALUE, SHA256_VALUE, '203.0.113.5', 'evil.example'])
})

test('repeated identical values are deduplicated, and casing is normalized', () => {
  const text = [MD5_VALUE, MD5_VALUE.toUpperCase(), MD5_VALUE].join('\n')
  assert.deepEqual(extractCandidateIndicatorValues(text), [MD5_VALUE])
})

test('an IPv4-looking value with an extra digit is extracted as its own (different) token, not the shorter IP', () => {
  assert.deepEqual(extractCandidateIndicatorValues('18.8.8.8'), ['18.8.8.8'])
  assert.equal(extractCandidateIndicatorValues('18.8.8.8').includes('8.8.8.8'), false)
})

// ==================================================
// Boundary-safety helper
// ==================================================

test('isCrowdStrikeSnapshotValuePresent requires a complete, boundary-safe token match', () => {
  assert.equal(isCrowdStrikeSnapshotValuePresent(MD5_VALUE, MD5_VALUE), true)
  assert.equal(isCrowdStrikeSnapshotValuePresent('a'.repeat(40), MD5_VALUE.slice(0, 32)), false)
  assert.equal(isCrowdStrikeSnapshotValuePresent('evil-example.com', 'example.com'), false)
  assert.equal(isCrowdStrikeSnapshotValuePresent('example.com', 'example.com'), true)
})

// ==================================================
// Analysis against the last export snapshot (the ONLY thing that decides removal)
// ==================================================

test('1. A full Error Report with Duplicate warning lines still works', () => {
  const snapshot = [snapshotRow('md5', MD5_VALUE), snapshotRow('sha256', SHA256_VALUE), snapshotRow('ipv4', '203.0.113.5')]
  const analysis = analyzeCrowdStrikeDuplicateValues(FULL_ERROR_REPORT, snapshot)

  assert.equal(analysis.totalDetected, 2)
  assert.equal(analysis.matchedCount, 2)
  assert.equal(analysis.unmatchedCount, 0)
  assert.deepEqual(analysis.remainingRows.map((row) => row.type), ['ipv4'])
})

test('2. ONLY indicator values pasted (no row numbers/Warning/Details/Duplicate messages) still removes the matching indicators', () => {
  const snapshot = [snapshotRow('md5', MD5_VALUE), snapshotRow('sha256', SHA256_VALUE), snapshotRow('ipv4', '203.0.113.5')]
  const valuesOnlyPaste = [MD5_VALUE, SHA256_VALUE].join('\n')

  const analysis = analyzeCrowdStrikeDuplicateValues(valuesOnlyPaste, snapshot)

  assert.equal(analysis.matchedCount, 2)
  assert.deepEqual(analysis.remainingRows.map((row) => row.type), ['ipv4'])
})

test('3. Regression: a truncated selection where the final value has no Warning/Details line still removes it', () => {
  const md5A = '61f6b6c73bb840c88862b888114c4922'.padEnd(32, 'a').slice(0, 32)
  const md5B = '6f4eb3054343a1114a661f9b04446682'.padEnd(32, 'b').slice(0, 32)

  const truncatedSelection = `
39
${md5A}
--
--
Warning
Warning: Duplicate type: 'md5' and value: '${md5A}' combination.

42
${md5B}
`

  const snapshot = [snapshotRow('md5', md5A), snapshotRow('md5', md5B)]
  const analysis = analyzeCrowdStrikeDuplicateValues(truncatedSelection, snapshot)

  assert.equal(analysis.matchedCount, 2)
  assert.equal(analysis.remainingRows.length, 0)
})

test('4. Random text containing no complete snapshot IOC removes nothing', () => {
  const snapshot = [snapshotRow('md5', MD5_VALUE)]
  const analysis = analyzeCrowdStrikeDuplicateValues('Import completed with no errors.', snapshot)

  assert.equal(analysis.matchedCount, 0)
  assert.deepEqual(analysis.remainingRows, snapshot)
})

test('5. A partial IOC value removes nothing', () => {
  const snapshot = [snapshotRow('md5', MD5_VALUE)]
  const analysis = analyzeCrowdStrikeDuplicateValues(MD5_VALUE.slice(0, 20), snapshot)

  assert.equal(analysis.matchedCount, 0)
  assert.deepEqual(analysis.remainingRows, snapshot)
})

test('6. An IOC value embedded inside a larger token removes nothing', () => {
  const snapshot = [snapshotRow('md5', MD5_VALUE), snapshotRow('domain', 'example.com')]
  const analysis = analyzeCrowdStrikeDuplicateValues(`${MD5_VALUE}ff evil-example.com`, snapshot)

  assert.equal(analysis.matchedCount, 0)
  assert.deepEqual(analysis.remainingRows, snapshot)
})

test('7. Mixed MD5 + SHA256 values both match correctly', () => {
  const snapshot = [snapshotRow('md5', MD5_VALUE), snapshotRow('sha256', SHA256_VALUE)]
  const analysis = analyzeCrowdStrikeDuplicateValues([MD5_VALUE, SHA256_VALUE].join('\n'), snapshot)

  assert.equal(analysis.matchedCount, 2)
  assert.equal(analysis.remainingRows.length, 0)
  assert.deepEqual(analysis.breakdownByType, { md5: 1, sha256: 1 })
})

test('8. Values not present in the last export snapshot are never removed and are reported as unmatched', () => {
  const snapshot = [snapshotRow('md5', MD5_VALUE)]
  const unrelatedSha256 = 'f'.repeat(64)
  const analysis = analyzeCrowdStrikeDuplicateValues([MD5_VALUE, unrelatedSha256].join('\n'), snapshot)

  assert.equal(analysis.totalDetected, 2)
  assert.equal(analysis.matchedCount, 1)
  assert.equal(analysis.unmatchedCount, 1)
  assert.deepEqual(analysis.unmatchedValues, [unrelatedSha256])
  assert.equal(analysis.remainingRows.length, 0)
})

test('9. Remaining row order and all original metadata are preserved exactly', () => {
  const snapshot = [
    snapshotRow('md5', MD5_VALUE, { severity: 'medium', description: 'Original', expiration: '30 Nov 26 23:59 UTC' }),
    snapshotRow('sha256', SHA256_VALUE, { severity: 'medium', description: 'Original', expiration: '30 Nov 26 23:59 UTC' }),
    snapshotRow('ipv4', '203.0.113.5', { severity: 'medium', description: 'Original', expiration: '30 Nov 26 23:59 UTC' }),
  ]

  const analysis = analyzeCrowdStrikeDuplicateValues(SHA256_VALUE, snapshot)

  assert.deepEqual(analysis.remainingRows, [snapshot[0], snapshot[2]])
  for (const row of analysis.remainingRows) {
    assert.equal(row.severity, 'medium')
    assert.equal(row.description, 'Original')
    assert.equal(row.expiration, '30 Nov 26 23:59 UTC')
  }
})

test('every indicator in the previous export is a duplicate: remainingRows is empty', () => {
  const snapshot = [snapshotRow('md5', MD5_VALUE), snapshotRow('sha256', SHA256_VALUE)]
  const analysis = analyzeCrowdStrikeDuplicateValues([MD5_VALUE, SHA256_VALUE].join('\n'), snapshot)

  assert.equal(analysis.matchedCount, 2)
  assert.equal(analysis.remainingRows.length, 0)
})

test('only one IOC is duplicated out of a larger snapshot', () => {
  const snapshot = [snapshotRow('md5', MD5_VALUE), snapshotRow('sha256', SHA256_VALUE), snapshotRow('ipv4', '203.0.113.5')]
  const analysis = analyzeCrowdStrikeDuplicateValues(MD5_VALUE, snapshot)

  assert.equal(analysis.matchedCount, 1)
  assert.equal(analysis.remainingRows.length, 2)
  assert.deepEqual(analysis.remainingRows.map((row) => row.type), ['sha256', 'ipv4'])
})

test('zero indicators removed when the pasted text has no recognizable values', () => {
  const snapshot = [snapshotRow('md5', MD5_VALUE)]
  const analysis = analyzeCrowdStrikeDuplicateValues('', snapshot)

  assert.equal(analysis.totalDetected, 0)
  assert.equal(analysis.matchedCount, 0)
  assert.deepEqual(analysis.remainingRows, snapshot)
})

test('no snapshot rows means nothing can ever match', () => {
  const analysis = analyzeCrowdStrikeDuplicateValues(MD5_VALUE, [])

  assert.equal(analysis.matchedCount, 0)
  assert.equal(analysis.unmatchedCount, 1)
  assert.deepEqual(analysis.remainingRows, [])
})

// ==================================================
// Different-import warning heuristic
// ==================================================

test('warns when at least half of the detected values are unmatched', () => {
  const snapshot = [snapshotRow('md5', MD5_VALUE)]
  const text = [MD5_VALUE, 'a'.repeat(64), 'b'.repeat(64), 'c'.repeat(64)].join('\n')

  const analysis = analyzeCrowdStrikeDuplicateValues(text, snapshot)
  assert.equal(shouldWarnDifferentCrowdStrikeImport(analysis), true)
})

test('does not warn when most detected values match the snapshot', () => {
  const snapshot = [snapshotRow('md5', MD5_VALUE), snapshotRow('sha256', SHA256_VALUE)]
  const text = [MD5_VALUE, SHA256_VALUE, 'a'.repeat(64)].join('\n')

  const analysis = analyzeCrowdStrikeDuplicateValues(text, snapshot)
  assert.equal(shouldWarnDifferentCrowdStrikeImport(analysis), false)
})

test('does not warn when there are zero detected values', () => {
  const analysis = analyzeCrowdStrikeDuplicateValues('', [snapshotRow('md5', MD5_VALUE)])
  assert.equal(shouldWarnDifferentCrowdStrikeImport(analysis), false)
})

