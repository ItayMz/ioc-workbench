import { downloadCsvContent } from './downloadFile.js'
import { compareExportRowsByTypeThenValue } from './exportRowSorting.js'
import { escapeCsvField } from './csvEncoding.js'
import { resolveCategoryAlias } from './defenderCategories.js'

export const DEFENDER_CSV_FILENAME = 'defender_iocs.csv'

const DEFENDER_CSV_HEADERS = [
  'IndicatorType',
  'IndicatorValue',
  'ExpirationTime',
  'Action',
  'Severity',
  'Title',
  'Description',
  'RecommendedActions',
  'RbacGroups',
  'Category',
  'MitreTechniques',
  'GenerateAlert',
]

const FORMULA_PREFIX_CHARACTERS = ['=', '+', '-', '@', '\t', '\r', '\n']

function normalizeLookupValue(value) {
  return String(value || '').trim().toLowerCase()
}

function sanitizeSpreadsheetCell(value) {
  const text = String(value || '')
  if (!text) {
    return ''
  }

  if (FORMULA_PREFIX_CHARACTERS.some((prefix) => text.startsWith(prefix))) {
    return `'${text}`
  }

  return text
}

function toCsvValue(value) {
  if (value === null || value === undefined) {
    return ''
  }

  if (typeof value === 'boolean') {
    return sanitizeSpreadsheetCell(value ? 'True' : 'False')
  }

  return sanitizeSpreadsheetCell(String(value))
}

function serializeCsvRows(rows) {
  const lines = [DEFENDER_CSV_HEADERS.join(',')]

  for (const row of rows) {
    lines.push(row.map((value) => escapeCsvField(value)).join(','))
  }

  return `${lines.join('\r\n')}\r\n`
}

function bestValue(values) {
  if (!values || !values.length) {
    return null
  }

  const counts = new Map()
  for (const value of values) {
    counts.set(value, (counts.get(value) || 0) + 1)
  }

  return [...counts.entries()]
    .sort((left, right) => {
      if (right[1] !== left[1]) {
        return right[1] - left[1]
      }

      if (left[0] < right[0]) {
        return -1
      }

      if (left[0] > right[0]) {
        return 1
      }

      return 0
    })[0][0]
}

function normalizeCategory(rawCategory) {
  return resolveCategoryAlias(rawCategory) || 'Malware'
}

function buildMetadataLookup(iocMetadata) {
  const lookup = new Map()
  const allCampaignNames = []

  for (const row of iocMetadata || []) {
    const value = String(row?.value || '').trim()
    if (!value) {
      continue
    }

    const key = normalizeLookupValue(value)
    if (!lookup.has(key)) {
      lookup.set(key, {
        campaignNames: [],
        categories: [],
      })
    }

    const bucket = lookup.get(key)
    const campaignName = String(row?.campaignName || '').trim()
    const category = String(row?.category || '').trim()

    if (campaignName) {
      bucket.campaignNames.push(campaignName)
      allCampaignNames.push(campaignName)
    }

    if (category) {
      bucket.categories.push(category)
    }
  }

  return {
    lookup,
    detectedCampaignName: bestValue(allCampaignNames),
  }
}

function getMetadataBucket(indicator, lookup) {
  const originalKey = normalizeLookupValue(indicator?.original_value)
  if (originalKey && lookup.has(originalKey)) {
    return lookup.get(originalKey)
  }

  const refangedKey = normalizeLookupValue(indicator?.refanged_value)
  if (refangedKey && lookup.has(refangedKey)) {
    return lookup.get(refangedKey)
  }

  return {
    campaignNames: [],
    categories: [],
  }
}

function buildRowTitle(campaignName) {
  if (campaignName && campaignName.trim()) {
    return `${campaignName.trim()} IOC`
  }

  return 'General Threat Indicators'
}

function buildRowDescription(campaignName) {
  if (campaignName && campaignName.trim()) {
    return `Indicators associated with ${campaignName.trim()}.`
  }

  return 'Threat indicators manually submitted for blocking and investigation.'
}

export function buildDefenderCsv({
  indicators = [],
  iocMetadata = [],
  campaignName = null,
  campaign_name = null,
  defaultCategory = null,
  expirationTime = '',
} = {}) {
  const { lookup, detectedCampaignName } = buildMetadataLookup(iocMetadata)
  const manualCampaignName = String(campaignName || '').trim() || String(campaign_name || '').trim() || null
  // expirationTime may be a fixed string (Never expires / manual Expires on date - the same value
  // for every row, as before) or a per-indicator resolver function (Best Practice - each row's
  // IOC type gets its own expiration).
  const resolveExpirationTime = typeof expirationTime === 'function' ? expirationTime : () => expirationTime

  // Each descriptor carries the complete indicator plus its resolved row-level fields as one unit,
  // so sorting below reorders whole rows (indicator + metadata together) rather than any individual
  // column in isolation - Expiration/Action/Severity/Title/Description/Category all stay correctly
  // attached to their indicator regardless of where the row ends up after sorting.
  const rowDescriptors = []

  for (const indicator of indicators || []) {
    if (!indicator?.valid || !indicator?.indicator_type) {
      continue
    }

    const indicatorType = String(indicator.indicator_type || '').trim().toLowerCase()
    if (indicatorType === 'senderemailaddress') {
      continue
    }

    const metadataBucket = getMetadataBucket(indicator, lookup)
    const rowCategory = bestValue(metadataBucket.categories)
    // A campaign name that came from the row's own source file is authoritative - it must not be
    // overwritten by a later change to the manual/UI Campaign Name field. Only rows with no
    // file-provided campaign name fall back to the manual value, then to the batch-wide detected
    // value.
    const campaignForRow = bestValue(metadataBucket.campaignNames) || manualCampaignName || detectedCampaignName
    const category = normalizeCategory(rowCategory || defaultCategory)

    rowDescriptors.push({ indicator, campaignForRow, category })
  }

  // Sort a copy of the export-only row descriptors - the caller's `indicators` array (and thus the
  // Detected Indicators UI / analysis result ordering, which read that same array) is never
  // mutated or reordered by this export path.
  rowDescriptors.sort((left, right) => compareExportRowsByTypeThenValue(
    left.indicator.indicator_type,
    left.indicator.refanged_value,
    right.indicator.indicator_type,
    right.indicator.refanged_value,
  ))

  const rows = rowDescriptors.map(({ indicator, campaignForRow, category }) => [
    toCsvValue(indicator.indicator_type),
    toCsvValue(indicator.refanged_value),
    toCsvValue(resolveExpirationTime(indicator)),
    toCsvValue(indicator.action),
    toCsvValue(indicator.severity),
    toCsvValue(buildRowTitle(campaignForRow)),
    toCsvValue(buildRowDescription(campaignForRow)),
    '',
    '',
    toCsvValue(category),
    '',
    toCsvValue(indicator.generate_alert),
  ])

  return `\ufeff${serializeCsvRows(rows)}`
}

export function downloadDefenderCsv(exportData = {}) {
  const csvContent = buildDefenderCsv(exportData)
  downloadCsvContent(csvContent, DEFENDER_CSV_FILENAME)

  return {
    filename: DEFENDER_CSV_FILENAME,
  }
}

export function compareDefenderCsvOutputs(expectedCsv, actualCsv) {
  const encoder = new TextEncoder()
  const expectedBytes = encoder.encode(String(expectedCsv ?? ''))
  const actualBytes = encoder.encode(String(actualCsv ?? ''))
  const minLength = Math.min(expectedBytes.length, actualBytes.length)

  for (let index = 0; index < minLength; index += 1) {
    if (expectedBytes[index] !== actualBytes[index]) {
      return {
        equal: false,
        firstDifferentByte: index,
        expectedByte: expectedBytes[index],
        actualByte: actualBytes[index],
        expectedLength: expectedBytes.length,
        actualLength: actualBytes.length,
      }
    }
  }

  if (expectedBytes.length !== actualBytes.length) {
    return {
      equal: false,
      firstDifferentByte: minLength,
      expectedByte: expectedBytes[minLength] ?? null,
      actualByte: actualBytes[minLength] ?? null,
      expectedLength: expectedBytes.length,
      actualLength: actualBytes.length,
    }
  }

  return {
    equal: true,
    firstDifferentByte: null,
    expectedByte: null,
    actualByte: null,
    expectedLength: expectedBytes.length,
    actualLength: actualBytes.length,
  }
}
