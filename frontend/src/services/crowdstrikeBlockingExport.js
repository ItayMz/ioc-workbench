import { downloadCsvContent } from './downloadFile.js'
import { compareExportRowsByTypeThenValue } from './exportRowSorting.js'
import { escapeCsvField } from './csvEncoding.js'

export const CROWDSTRIKE_BLOCKING_CSV_COLUMNS = [
  'type',
  'value',
  'action',
  'severity',
  'description',
  'platforms',
  'expiration',
  'applied_globally',
]

export const CROWDSTRIKE_BLOCKING_EXPORT_TYPE_ORDER = ['sha256', 'md5', 'ipv4']
export const CROWDSTRIKE_BLOCKING_EXPORT_TYPE_ORDER_WITH_DOMAINS = ['sha256', 'md5', 'ipv4', 'domain']
export const CROWDSTRIKE_BLOCKING_FIXED_PLATFORMS = 'windows,mac,linux'
export const CROWDSTRIKE_BLOCKING_FIXED_APPLIED_GLOBALLY = 'TRUE'
export const CROWDSTRIKE_DEFAULT_SEVERITY = 'high'
export const CROWDSTRIKE_DEFAULT_DESCRIPTION = 'Sent by the customer via email'
const CROWDSTRIKE_FILENAME_FALLBACK = 'crowdstrike-iocs.csv'
const CROWDSTRIKE_RETRY_FILENAME_FALLBACK = 'crowdstrike-iocs-retry.csv'

const SEVERITY_VALUES = new Set(['high', 'medium'])

const ACTION_BY_TYPE = {
  sha256: 'prevent',
  md5: 'prevent',
  ipv4: 'detect',
  domain: 'detect',
}

function normalizeRawType(indicatorType) {
  return String(indicatorType || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '')
}

function resolveBlockingType(indicator, { includeDomains = false } = {}) {
  const type = normalizeRawType(indicator?.indicator_type)

  if (type === 'filesha256' || type === 'sha256') {
    return 'sha256'
  }

  if (type === 'filemd5' || type === 'md5') {
    return 'md5'
  }

  if (type === 'ipv4') {
    return 'ipv4'
  }

  if (type === 'ipaddress' || type === 'ip') {
    const value = String(indicator?.refanged_value || indicator?.original_value || '')
    return value.includes(':') ? null : 'ipv4'
  }

  if (includeDomains && (type === 'domainname' || type === 'domain')) {
    return 'domain'
  }

  return null
}

function getIndicatorValue(indicator) {
  return String(indicator?.refanged_value || indicator?.original_value || '').trim()
}

// Exported so the CrowdStrike duplicate-report matcher (crowdstrikeDuplicateReport.js) can
// compare a snapshot row's value against a parsed report entry using the exact same rule this
// exporter already uses for its own within-export dedupe - one canonical value-normalization
// rule, not a second competing one.
export function normalizeCrowdStrikeExportValue(value) {
  return String(value || '').trim().toLowerCase()
}

function sanitizeUserCsvField(value) {
  const raw = String(value || '')
  if (!raw) {
    return ''
  }

  return /^\s*[=+\-@]/.test(raw) ? `'${raw}` : raw
}

function buildCsv(rows) {
  const header = CROWDSTRIKE_BLOCKING_CSV_COLUMNS.join(',')
  const body = rows.map((row) => CROWDSTRIKE_BLOCKING_CSV_COLUMNS.map((column) => escapeCsvField(row[column])).join(','))

  return [header, ...body].join('\n')
}

export function normalizeCrowdStrikeSeverity(value) {
  const normalized = String(value || '').trim().toLowerCase()
  if (SEVERITY_VALUES.has(normalized)) {
    return normalized
  }

  return CROWDSTRIKE_DEFAULT_SEVERITY
}

export function getCrowdStrikeBlockingRows(indicators, { severity, description, includeDomains = false, expiration = '' } = {}) {
  const normalizedSeverity = normalizeCrowdStrikeSeverity(severity)
  const safeDescription = sanitizeUserCsvField(description)
  // expiration may be a fixed string (Never expires / manual Expires on date - the same value for
  // every row, as before) or a per-type resolver function (Best Practice - each row's resolved
  // CrowdStrike type, e.g. 'ipv4'/'md5'/'sha256'/'domain', gets its own expiration).
  const resolveExpiration = typeof expiration === 'function' ? expiration : () => expiration
  // The supported-type contract (which types CrowdStrike export includes at all, and whether
  // Domain is included) is unchanged - only used here as a membership check, not as the final row
  // order. Final row order is produced by the alphabetical sort below.
  const allowedTypes = new Set(includeDomains
    ? CROWDSTRIKE_BLOCKING_EXPORT_TYPE_ORDER_WITH_DOMAINS
    : CROWDSTRIKE_BLOCKING_EXPORT_TYPE_ORDER)
  const seen = new Set()
  const rows = []

  for (const indicator of indicators || []) {
    if (!indicator?.valid) {
      continue
    }

    const type = resolveBlockingType(indicator, { includeDomains })
    if (!type || !allowedTypes.has(type)) {
      continue
    }

    const value = getIndicatorValue(indicator)
    if (!value) {
      continue
    }

    const dedupeKey = `${type}::${normalizeCrowdStrikeExportValue(value)}`
    if (seen.has(dedupeKey)) {
      continue
    }

    seen.add(dedupeKey)
    rows.push({
      type,
      value,
      action: ACTION_BY_TYPE[type],
      severity: normalizedSeverity,
      description: safeDescription,
      platforms: CROWDSTRIKE_BLOCKING_FIXED_PLATFORMS,
      expiration: String(resolveExpiration(type) || ''),
      applied_globally: CROWDSTRIKE_BLOCKING_FIXED_APPLIED_GLOBALLY,
    })
  }

  // Sort a copy of the export-only row list - the caller's `indicators` array is never mutated or
  // reordered by this export path.
  rows.sort((left, right) => compareExportRowsByTypeThenValue(left.type, left.value, right.type, right.value))

  return rows
}

export function getCrowdStrikeBlockingEligibleCount(indicators, { includeDomains = false } = {}) {
  return getCrowdStrikeBlockingRows(indicators, {
    severity: CROWDSTRIKE_DEFAULT_SEVERITY,
    description: CROWDSTRIKE_DEFAULT_DESCRIPTION,
    includeDomains,
  }).length
}

export function getCrowdStrikeTotalDetectedCount(indicators) {
  return (indicators || []).filter((indicator) => Boolean(indicator?.valid)).length
}

export function buildCrowdStrikeBlockingCsv(indicators, { severity, description, includeDomains = false, expiration = '' } = {}) {
  const rows = getCrowdStrikeBlockingRows(indicators, { severity, description, includeDomains, expiration })
  if (!rows.length) {
    return null
  }

  return {
    rows,
    csv: buildCsv(rows),
  }
}

export function buildCrowdStrikeExportFilename() {
  return CROWDSTRIKE_FILENAME_FALLBACK
}

export function exportCrowdStrikeBlockingCsv(indicators, {
  severity,
  description,
  includeDomains = false,
  campaignName: _campaignName,
  expiration = '',
} = {}) {
  const exportData = buildCrowdStrikeBlockingCsv(indicators, { severity, description, includeDomains, expiration })
  if (!exportData) {
    return null
  }

  const filename = buildCrowdStrikeExportFilename()
  downloadCsvContent(exportData.csv, filename, { includeUtf8Bom: true })

  return {
    filename,
    count: exportData.rows.length,
    // Retained so a later duplicate-cleanup retry (crowdstrikeDuplicateReport.js) can operate on
    // the exact logical rows this export produced, without re-deriving them from indicators again.
    rows: exportData.rows,
  }
}

// Re-exports the CSV-only half of the normal export path for a retry export: the caller supplies
// an already-filtered array of rows (the last export's snapshot rows minus confirmed CrowdStrike
// duplicates) instead of raw indicators, but the CSV schema/columns/BOM handling are identical -
// this is the same buildCsv()/downloadCsvContent() used by exportCrowdStrikeBlockingCsv above, not
// a second CSV generator.
export function exportCrowdStrikeBlockingRetryCsv(rows) {
  if (!rows || !rows.length) {
    return null
  }

  const filename = CROWDSTRIKE_RETRY_FILENAME_FALLBACK
  downloadCsvContent(buildCsv(rows), filename, { includeUtf8Bom: true })

  return {
    filename,
    count: rows.length,
  }
}
