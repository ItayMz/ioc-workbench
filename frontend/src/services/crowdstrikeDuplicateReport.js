import { normalizeCrowdStrikeExportValue } from './crowdstrikeBlockingExport.js'

// Boundary-safe token patterns for the CrowdStrike-exportable IOC shapes (sha256/md5 hashes,
// IPv4 dotted-quads, domains). `\b` alone is enough for hashes/IPv4 (hex/digits are \w
// characters, so `\b` can never fall in the middle of a longer hex/digit run), but is NOT
// reliable for domains hiding inside a larger hostname (see containsCompleteToken below for the
// stricter check actually used to confirm a snapshot match) - these patterns are only used to
// find CANDIDATE tokens worth checking, never to decide a match by themselves.
const HASH_TOKEN_PATTERN = /\b[0-9a-f]{32}\b|\b[0-9a-f]{64}\b/gi
const IPV4_TOKEN_PATTERN = /\b(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\b/g
const DOMAIN_TOKEN_PATTERN = /\b[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+\b/gi

const CANDIDATE_TOKEN_PATTERNS = [HASH_TOKEN_PATTERN, IPV4_TOKEN_PATTERN, DOMAIN_TOKEN_PATTERN]

// Characters that can legitimately continue a CrowdStrike-exportable IOC value (hex hash digits,
// IPv4 octet digits/dots, domain alphanumerics/dots/hyphens). If the character immediately before
// or after a candidate match falls in this set, the value is embedded inside something longer and
// must be rejected - this is what prevents substring/partial-value false positives (e.g. a
// snapshot domain "example.com" must not match inside "evil-example.com").
const TOKEN_CONTINUATION_CHARACTER_CLASS = 'a-z0-9.-'

// A pasted report is considered to plausibly belong to a different CrowdStrike import once at
// least half of its detected indicator values fail to match the last export snapshot. Deliberately
// simple (a single ratio check) rather than a scoring system.
const DIFFERENT_IMPORT_UNMATCHED_RATIO = 0.5

function escapeForRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

// True when `value` (already normalized) appears as a COMPLETE, boundary-safe token somewhere in
// `text` - never merely as a substring of a longer value. Case-insensitive.
function containsCompleteToken(text, value) {
  if (!value) {
    return false
  }

  const pattern = new RegExp(
    `(?<![${TOKEN_CONTINUATION_CHARACTER_CLASS}])${escapeForRegex(value)}(?![${TOKEN_CONTINUATION_CHARACTER_CLASS}])`,
    'i',
  )
  return pattern.test(text)
}

// Scans free-form pasted text (the full CrowdStrike Error Report, just the Indicator Value
// column, or any mix of both) for complete IOC-shaped tokens, independent of whether an explicit
// "Duplicate type/value" message is present. Row numbers, column headings, "--" placeholders, and
// generic "Warning"/"Details" text never match any of these shapes, so they are ignored for free.
// This is purely a candidate-detection step - nothing is treated as removable here; see
// analyzeCrowdStrikeDuplicateValues, which is the only place candidates are checked against the
// authoritative last-export snapshot.
export function extractCandidateIndicatorValues(reportText) {
  const text = String(reportText || '')
  const seen = new Set()
  const values = []

  for (const sourcePattern of CANDIDATE_TOKEN_PATTERNS) {
    // A fresh RegExp per call - a shared module-level /g pattern would retain lastIndex state
    // across calls and silently skip matches on repeated use.
    const pattern = new RegExp(sourcePattern.source, sourcePattern.flags)

    let match = pattern.exec(text)
    while (match !== null) {
      const normalized = normalizeCrowdStrikeExportValue(match[0])
      if (normalized && !seen.has(normalized)) {
        seen.add(normalized)
        values.push(normalized)
      }

      match = pattern.exec(text)
    }
  }

  return values
}

// The last CrowdStrike export snapshot is the authoritative allowlist of removable indicators -
// this never removes anything based purely on generic text extraction. Every snapshot row is
// individually checked for a complete, boundary-safe occurrence of its own value anywhere in the
// pasted text (type is intentionally NOT required to match, since an analyst who only copies the
// Indicator Value column never has type information available). The independent candidate
// extraction above is only used to report "detected"/"unmatched" counts for the analyst.
export function analyzeCrowdStrikeDuplicateValues(reportText, snapshotRows) {
  const text = String(reportText || '')
  const rows = snapshotRows || []
  const candidateValues = extractCandidateIndicatorValues(text)

  const snapshotByValue = new Map()
  for (const row of rows) {
    const key = normalizeCrowdStrikeExportValue(row.value)
    if (key && !snapshotByValue.has(key)) {
      snapshotByValue.set(key, row)
    }
  }

  const matchedRows = []
  const matchedValues = new Set()
  const unmatchedValues = []
  const breakdownByType = {}

  for (const value of candidateValues) {
    const snapshotRow = snapshotByValue.get(value)
    if (!snapshotRow) {
      unmatchedValues.push(value)
      continue
    }

    matchedValues.add(value)
    matchedRows.push(snapshotRow)
    breakdownByType[snapshotRow.type] = (breakdownByType[snapshotRow.type] || 0) + 1
  }

  const remainingRows = rows.filter((row) => !matchedValues.has(normalizeCrowdStrikeExportValue(row.value)))

  return {
    totalDetected: candidateValues.length,
    matchedCount: matchedRows.length,
    unmatchedCount: unmatchedValues.length,
    unmatchedValues,
    matchedRows,
    remainingRows,
    breakdownByType,
  }
}

// Kept as a standalone export mirroring the check analyzeCrowdStrikeDuplicateValues performs
// internally - exposed for direct testing of the boundary-safety rule in isolation.
export function isCrowdStrikeSnapshotValuePresent(reportText, value) {
  return containsCompleteToken(String(reportText || ''), normalizeCrowdStrikeExportValue(value))
}

// Sensible-but-simple heuristic (not a scoring system): once a large share of the pasted report's
// detected indicator values don't match the last export snapshot, the report likely belongs to a
// different CrowdStrike import.
export function shouldWarnDifferentCrowdStrikeImport(analysis) {
  if (!analysis || analysis.totalDetected === 0) {
    return false
  }

  return analysis.unmatchedCount / analysis.totalDetected >= DIFFERENT_IMPORT_UNMATCHED_RATIO
}

