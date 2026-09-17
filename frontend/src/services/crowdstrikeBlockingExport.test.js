import assert from 'node:assert/strict'
import test from 'node:test'

import {
  buildCrowdStrikeBlockingCsv,
  buildCrowdStrikeExportFilename,
  CROWDSTRIKE_BLOCKING_CSV_COLUMNS,
  CROWDSTRIKE_BLOCKING_EXPORT_TYPE_ORDER,
  CROWDSTRIKE_BLOCKING_FIXED_APPLIED_GLOBALLY,
  CROWDSTRIKE_BLOCKING_FIXED_PLATFORMS,
  CROWDSTRIKE_DEFAULT_DESCRIPTION,
  CROWDSTRIKE_DEFAULT_SEVERITY,
  exportCrowdStrikeBlockingCsv,
  exportCrowdStrikeBlockingRetryCsv,
  getCrowdStrikeBlockingEligibleCount,
  getCrowdStrikeBlockingRows,
  getCrowdStrikeTotalDetectedCount,
  normalizeCrowdStrikeSeverity,
} from './crowdstrikeBlockingExport.js'
import {
  analyzeCrowdStrikeDuplicateValues,
} from './crowdstrikeDuplicateReport.js'
import { EXPIRATION_MODE, formatCrowdStrikeExpiration } from './exportExpiration.js'

function indicator(indicatorType, refangedValue, valid = true, originalValue = null) {
  return {
    indicator_type: indicatorType,
    refanged_value: refangedValue,
    original_value: originalValue ?? refangedValue,
    valid,
  }
}

function withDownloadMocks(runAssertions) {
  const originalBlob = globalThis.Blob
  const originalUrl = globalThis.URL
  const originalDocument = globalThis.document

  let capturedParts = null
  let capturedType = null

  class MockBlob {
    constructor(parts, options) {
      capturedParts = parts
      capturedType = options?.type
    }
  }

  const anchor = {
    href: '',
    download: '',
    clickCalled: false,
    click() {
      this.clickCalled = true
    },
  }

  globalThis.Blob = MockBlob
  globalThis.URL = {
    createObjectURL() {
      return 'blob:mock-url'
    },
    revokeObjectURL() {},
  }
  globalThis.document = {
    createElement(tagName) {
      assert.equal(tagName, 'a')
      return anchor
    },
    body: {
      appendChild(node) {
        assert.equal(node, anchor)
      },
      removeChild(node) {
        assert.equal(node, anchor)
      },
    },
  }

  try {
    runAssertions(() => ({
      payload: String(capturedParts?.[0] ?? ''),
      mimeType: capturedType,
      clicked: anchor.clickCalled,
    }))
  } finally {
    globalThis.Blob = originalBlob
    globalThis.URL = originalUrl
    globalThis.document = originalDocument
  }
}

test('only IPv4 MD5 and SHA256 are included in blocking rows', () => {
  const rows = getCrowdStrikeBlockingRows([
    indicator('FileSha256', 'a'.repeat(64)),
    indicator('FileMd5', 'b'.repeat(32)),
    indicator('IpAddress', '10.0.0.1'),
    indicator('IpAddress', '2001:db8::1'),
    indicator('FileSha1', 'c'.repeat(40)),
    indicator('DomainName', 'evil.com'),
    indicator('Url', 'https://evil.com'),
    indicator('SenderEmailAddress', 'user@test.com'),
  ], { severity: 'high', description: CROWDSTRIKE_DEFAULT_DESCRIPTION })

  // Rows are sorted by exported type alphabetically: ipv4, md5, sha256.
  assert.deepEqual(rows.map((row) => row.type), ['ipv4', 'md5', 'sha256'])
})

test('domains are excluded by default and included only when option is enabled', () => {
  const indicators = [
    indicator('FileSha256', 'a'.repeat(64)),
    indicator('FileMd5', 'b'.repeat(32)),
    indicator('IpAddress', '10.0.0.1'),
    indicator('DomainName', 'example.com'),
  ]

  const defaultRows = getCrowdStrikeBlockingRows(indicators, {
    severity: 'high',
    description: CROWDSTRIKE_DEFAULT_DESCRIPTION,
  })
  const rowsWithDomains = getCrowdStrikeBlockingRows(indicators, {
    severity: 'high',
    description: CROWDSTRIKE_DEFAULT_DESCRIPTION,
    includeDomains: true,
  })
  const rowsDisabledAgain = getCrowdStrikeBlockingRows(indicators, {
    severity: 'high',
    description: CROWDSTRIKE_DEFAULT_DESCRIPTION,
    includeDomains: false,
  })

  assert.equal(defaultRows.some((row) => row.type === 'domain'), false)
  assert.equal(rowsWithDomains.some((row) => row.type === 'domain' && row.value === 'example.com'), true)
  assert.equal(rowsDisabledAgain.some((row) => row.type === 'domain'), false)
})

test('enabled domain rows use exact field mappings and selected severity/description', () => {
  const rows = getCrowdStrikeBlockingRows([
    indicator('DomainName', 'example.com'),
  ], {
    severity: 'medium',
    description: 'IOC domain import',
    includeDomains: true,
  })

  assert.equal(rows.length, 1)
  assert.deepEqual(rows[0], {
    type: 'domain',
    value: 'example.com',
    action: 'detect',
    severity: 'medium',
    description: 'IOC domain import',
    platforms: CROWDSTRIKE_BLOCKING_FIXED_PLATFORMS,
    expiration: '',
    applied_globally: CROWDSTRIKE_BLOCKING_FIXED_APPLIED_GLOBALLY,
  })
})

test('type and action mappings are exact', () => {
  const rows = getCrowdStrikeBlockingRows([
    indicator('FileSha256', 'a'.repeat(64)),
    indicator('FileMd5', 'b'.repeat(32)),
    indicator('IpAddress', '10.10.10.10'),
  ], { severity: 'high', description: CROWDSTRIKE_DEFAULT_DESCRIPTION })

  // Rows are sorted by exported type alphabetically: ipv4, md5, sha256.
  assert.deepEqual(rows.map((row) => [row.type, row.action]), [
    ['ipv4', 'detect'],
    ['md5', 'prevent'],
    ['sha256', 'prevent'],
  ])
})

test('default severity is high and medium is supported', () => {
  assert.equal(CROWDSTRIKE_DEFAULT_SEVERITY, 'high')
  assert.equal(normalizeCrowdStrikeSeverity('medium'), 'medium')
})

test('unsupported severity values are normalized safely', () => {
  assert.equal(normalizeCrowdStrikeSeverity('critical'), 'high')
  assert.equal(normalizeCrowdStrikeSeverity(''), 'high')
})

test('default description constant is preserved', () => {
  assert.equal(CROWDSTRIKE_DEFAULT_DESCRIPTION, 'Sent by the customer via email')
})

test('edited description is applied to every row and empty description remains empty', () => {
  const rowsWithDescription = getCrowdStrikeBlockingRows([
    indicator('FileSha256', 'a'.repeat(64)),
    indicator('FileMd5', 'b'.repeat(32)),
  ], { severity: 'high', description: 'Custom text' })

  assert.deepEqual(rowsWithDescription.map((row) => row.description), ['Custom text', 'Custom text'])

  const rowsWithEmptyDescription = getCrowdStrikeBlockingRows([
    indicator('FileSha256', 'a'.repeat(64)),
  ], { severity: 'high', description: '' })

  assert.equal(rowsWithEmptyDescription[0].description, '')
})

test('platforms and applied_globally are fixed', () => {
  const rows = getCrowdStrikeBlockingRows([
    indicator('FileSha256', 'a'.repeat(64)),
  ], { severity: 'high', description: CROWDSTRIKE_DEFAULT_DESCRIPTION })

  assert.equal(rows[0].platforms, CROWDSTRIKE_BLOCKING_FIXED_PLATFORMS)
  assert.equal(rows[0].applied_globally, CROWDSTRIKE_BLOCKING_FIXED_APPLIED_GLOBALLY)
})

test('CSV columns are in exact required order with header row', () => {
  const result = buildCrowdStrikeBlockingCsv([
    indicator('FileSha256', 'a'.repeat(64)),
  ], { severity: 'high', description: CROWDSTRIKE_DEFAULT_DESCRIPTION })

  const [header] = result.csv.split('\n')
  assert.equal(header, CROWDSTRIKE_BLOCKING_CSV_COLUMNS.join(','))
})

test('duplicate indicators are exported once and refanged values are used', () => {
  const rows = getCrowdStrikeBlockingRows([
    indicator('FileSha256', 'a'.repeat(64), true, 'a'.repeat(64)),
    indicator('FileSha256', 'A'.repeat(64), true, 'A'.repeat(64)),
    indicator('FileMd5', 'd94873ad85946c78543fce6eb38cee78', true, 'd94873ad85946c78543fce6eb38cee78'),
    indicator('IpAddress', '193.115.16.32', true, '193.115.16.32'),
    indicator('DomainName', 'evil.com', true, 'evil[.]com'),
  ], { severity: 'high', description: CROWDSTRIKE_DEFAULT_DESCRIPTION })

  assert.equal(rows.length, 3)
  // Rows are sorted by exported type alphabetically: ipv4, md5, sha256.
  assert.deepEqual(rows.map((row) => row.value), [
    '193.115.16.32',
    'd94873ad85946c78543fce6eb38cee78',
    'a'.repeat(64),
  ])
})

test('rows are ordered by type alphabetically (ipv4, md5, sha256), then by value alphabetically within each type', () => {
  const rows = getCrowdStrikeBlockingRows([
    indicator('IpAddress', '8.8.8.8'),
    indicator('FileMd5', '1'.repeat(32)),
    indicator('FileSha256', '2'.repeat(64)),
    indicator('FileMd5', '3'.repeat(32)),
    indicator('FileSha256', '4'.repeat(64)),
    indicator('IpAddress', '1.1.1.1'),
  ], { severity: 'high', description: CROWDSTRIKE_DEFAULT_DESCRIPTION })

  assert.deepEqual(rows.map((row) => row.type), ['ipv4', 'ipv4', 'md5', 'md5', 'sha256', 'sha256'])
  assert.deepEqual(rows.map((row) => row.value), [
    '1.1.1.1',
    '8.8.8.8',
    '1'.repeat(32),
    '3'.repeat(32),
    '2'.repeat(64),
    '4'.repeat(64),
  ])
})

test('eligible count includes only unique IPv4 MD5 SHA256 indicators', () => {
  const count = getCrowdStrikeBlockingEligibleCount([
    indicator('IpAddress', '8.8.8.8'),
    indicator('IpAddress', '8.8.8.8'),
    indicator('FileMd5', 'a'.repeat(32)),
    indicator('FileSha256', 'b'.repeat(64)),
    indicator('DomainName', 'evil.com'),
    indicator('SenderEmailAddress', 'user@test.com'),
  ])

  assert.equal(count, 3)
})

test('enabled domain export does not convert URLs and still excludes SHA1', () => {
  const rows = getCrowdStrikeBlockingRows([
    indicator('DomainName', 'Sub.Domain.Example.com'),
    indicator('Url', 'https://sub.domain.example.com/path'),
    indicator('FileSha1', 'c'.repeat(40)),
    indicator('IpAddress', '10.0.0.2'),
  ], {
    severity: 'high',
    description: CROWDSTRIKE_DEFAULT_DESCRIPTION,
    includeDomains: true,
  })

  assert.equal(rows.some((row) => row.type === 'domain' && row.value === 'Sub.Domain.Example.com'), true)
  assert.equal(rows.some((row) => row.type === 'url' || row.value.includes('https://')), false)
  assert.equal(rows.some((row) => row.type === 'sha1' || row.value === 'c'.repeat(40)), false)
})

test('eligible count changes only when includeDomains option is enabled', () => {
  const indicators = [
    indicator('IpAddress', '8.8.8.8'),
    indicator('FileMd5', 'a'.repeat(32)),
    indicator('FileSha256', 'b'.repeat(64)),
    indicator('DomainName', 'evil.com'),
    indicator('Url', 'https://evil.com'),
  ]

  const withoutDomains = getCrowdStrikeBlockingEligibleCount(indicators)
  const withDomains = getCrowdStrikeBlockingEligibleCount(indicators, { includeDomains: true })

  assert.equal(withoutDomains, 3)
  assert.equal(withDomains, 4)
})

test('total detected count includes all valid parsed indicators', () => {
  const totalDetectedCount = getCrowdStrikeTotalDetectedCount([
    indicator('IpAddress', '8.8.8.8', true),
    indicator('FileMd5', 'a'.repeat(32), true),
    indicator('FileSha1', 'b'.repeat(40), true),
    indicator('DomainName', 'evil.com', true),
    indicator('SenderEmailAddress', 'user@test.com', true),
    indicator('Url', 'https://evil.com', false),
  ])

  assert.equal(totalDetectedCount, 5)
})

test('no CSV is produced when no eligible blocking indicators exist', () => {
  const result = buildCrowdStrikeBlockingCsv([
    indicator('DomainName', 'evil.com'),
    indicator('Url', 'https://evil.com'),
    indicator('SenderEmailAddress', 'user@test.com'),
  ], { severity: 'high', description: CROWDSTRIKE_DEFAULT_DESCRIPTION })

  assert.equal(result, null)
})

test('filename is fixed to crowdstrike-iocs.csv', () => {
  assert.equal(buildCrowdStrikeExportFilename('Q3 Campaign'), 'crowdstrike-iocs.csv')
  assert.equal(buildCrowdStrikeExportFilename(''), 'crowdstrike-iocs.csv')
})

test('filename ignores campaign name sanitization inputs', () => {
  assert.equal(buildCrowdStrikeExportFilename('Ops:/"Alpha"*<2026>?'), 'crowdstrike-iocs.csv')
})

test('CSV escaping handles commas quotes and line breaks in description and quotes platforms field', () => {
  const result = buildCrowdStrikeBlockingCsv([
    indicator('FileSha256', 'a'.repeat(64)),
  ], { severity: 'high', description: 'line1, "quoted"\nline2' })

  assert.equal(result.csv.includes('"windows,mac,linux"'), true)
  assert.equal(result.csv.includes('"line1, ""quoted""\nline2"'), true)
})

test('formula-injection sensitive description values are neutralized', () => {
  const rows = getCrowdStrikeBlockingRows([
    indicator('FileSha256', 'a'.repeat(64)),
  ], { severity: 'high', description: '=SUM(1,2)' })

  assert.equal(rows[0].description, "'=SUM(1,2)")
})

test('exports the exact supported blocking IOC type order contract', () => {
  assert.deepEqual(CROWDSTRIKE_BLOCKING_EXPORT_TYPE_ORDER, ['sha256', 'md5', 'ipv4'])
})

test('CrowdStrike schema changed from the previous 7-column shape to exactly the new 8-column shape with expiration added', () => {
  const previousSchema = ['type', 'value', 'action', 'severity', 'description', 'platforms', 'applied_globally']
  const newSchema = ['type', 'value', 'action', 'severity', 'description', 'platforms', 'expiration', 'applied_globally']

  assert.deepEqual(CROWDSTRIKE_BLOCKING_CSV_COLUMNS, newSchema)
  assert.notDeepEqual(CROWDSTRIKE_BLOCKING_CSV_COLUMNS, previousSchema)
  assert.equal(CROWDSTRIKE_BLOCKING_CSV_COLUMNS.length, 8)

  // expiration sits precisely between platforms and applied_globally.
  const platformsIndex = CROWDSTRIKE_BLOCKING_CSV_COLUMNS.indexOf('platforms')
  const expirationIndex = CROWDSTRIKE_BLOCKING_CSV_COLUMNS.indexOf('expiration')
  const appliedGloballyIndex = CROWDSTRIKE_BLOCKING_CSV_COLUMNS.indexOf('applied_globally')
  assert.equal(expirationIndex, platformsIndex + 1)
  assert.equal(appliedGloballyIndex, expirationIndex + 1)

  // Exactly one new column - no CrowdStrike-native columns were copied from the reference export.
  assert.equal(CROWDSTRIKE_BLOCKING_CSV_COLUMNS.includes('expired'), false)
  assert.equal(CROWDSTRIKE_BLOCKING_CSV_COLUMNS.includes('tags'), false)
  assert.equal(CROWDSTRIKE_BLOCKING_CSV_COLUMNS.includes('host_groups'), false)
})

test('Never expires produces an empty expiration for every exported row', () => {
  const rows = getCrowdStrikeBlockingRows([
    indicator('FileSha256', 'a'.repeat(64)),
    indicator('FileMd5', 'b'.repeat(32)),
    indicator('IpAddress', '10.0.0.1'),
  ], { severity: 'high', description: CROWDSTRIKE_DEFAULT_DESCRIPTION })

  assert.equal(rows.length, 3)
  for (const row of rows) {
    assert.equal(row.expiration, '')
  }
})

test('Expires on date populates the exact required expiration format for every exported row', () => {
  const expiration = formatCrowdStrikeExpiration({ mode: EXPIRATION_MODE.EXPIRES_ON_DATE, date: '2026-11-29' })
  assert.equal(expiration, '29 Nov 26 23:59 UTC')

  const rows = getCrowdStrikeBlockingRows([
    indicator('FileSha256', 'a'.repeat(64)),
    indicator('FileMd5', 'b'.repeat(32)),
    indicator('IpAddress', '10.0.0.1'),
  ], { severity: 'high', description: CROWDSTRIKE_DEFAULT_DESCRIPTION, expiration })

  assert.equal(rows.length, 3)
  assert.deepEqual(rows.map((row) => row.expiration), [
    '29 Nov 26 23:59 UTC',
    '29 Nov 26 23:59 UTC',
    '29 Nov 26 23:59 UTC',
  ])
})

test('Other selected dates produce their matching exact expiration values', () => {
  assert.equal(
    formatCrowdStrikeExpiration({ mode: EXPIRATION_MODE.EXPIRES_ON_DATE, date: '2027-01-05' }),
    '05 Jan 27 23:59 UTC',
  )
  assert.equal(
    formatCrowdStrikeExpiration({ mode: EXPIRATION_MODE.EXPIRES_ON_DATE, date: '2028-05-29' }),
    '29 May 28 23:59 UTC',
  )
  assert.equal(
    formatCrowdStrikeExpiration({ mode: EXPIRATION_MODE.EXPIRES_ON_DATE, date: '2026-09-30' }),
    '30 Sep 26 23:59 UTC',
  )
  assert.equal(
    formatCrowdStrikeExpiration({ mode: EXPIRATION_MODE.EXPIRES_ON_DATE, date: '2030-11-29' }),
    '29 Nov 30 23:59 UTC',
  )
})

test('The underlying expiration value contains no quote characters before CSV serialization', () => {
  const expiration = formatCrowdStrikeExpiration({ mode: EXPIRATION_MODE.EXPIRES_ON_DATE, date: '2026-11-29' })
  assert.equal(expiration.includes('"'), false)
  assert.equal(expiration.includes("'"), false)

  const rows = getCrowdStrikeBlockingRows([
    indicator('FileSha256', 'a'.repeat(64)),
  ], { severity: 'high', description: CROWDSTRIKE_DEFAULT_DESCRIPTION, expiration })

  assert.equal(rows[0].expiration.includes('"'), false)
})

test('expiration does not require CSV quoting (no comma/newline/quote), and CSV serialization is unaffected', () => {
  const expiration = formatCrowdStrikeExpiration({ mode: EXPIRATION_MODE.EXPIRES_ON_DATE, date: '2026-11-29' })
  const result = buildCrowdStrikeBlockingCsv([
    indicator('FileSha256', 'a'.repeat(64)),
  ], { severity: 'high', description: CROWDSTRIKE_DEFAULT_DESCRIPTION, expiration })

  const [header, row] = result.csv.split('\n')
  assert.equal(header, CROWDSTRIKE_BLOCKING_CSV_COLUMNS.join(','))
  assert.equal(row.includes(',29 Nov 26 23:59 UTC,'), true)
  assert.equal(row.includes('"29 Nov 26 23:59 UTC"'), false)
})

test('applied_globally, action, severity, description, and platforms remain unaffected by the expiration addition', () => {
  const expiration = formatCrowdStrikeExpiration({ mode: EXPIRATION_MODE.EXPIRES_ON_DATE, date: '2026-11-29' })
  const rows = getCrowdStrikeBlockingRows([
    indicator('FileSha256', 'a'.repeat(64)),
  ], { severity: 'medium', description: 'Custom text', expiration })

  assert.equal(rows[0].applied_globally, CROWDSTRIKE_BLOCKING_FIXED_APPLIED_GLOBALLY)
  assert.equal(rows[0].platforms, CROWDSTRIKE_BLOCKING_FIXED_PLATFORMS)
  assert.equal(rows[0].action, 'prevent')
  assert.equal(rows[0].severity, 'medium')
  assert.equal(rows[0].description, 'Custom text')
})

test('CrowdStrike CSV export starts with one UTF-8 BOM and header follows immediately', () => {
  withDownloadMocks((getResult) => {
    const exported = exportCrowdStrikeBlockingCsv([
      indicator('FileSha256', 'a'.repeat(64)),
    ], {
      severity: 'high',
      description: CROWDSTRIKE_DEFAULT_DESCRIPTION,
      campaignName: 'Q3 Campaign',
    })

    const result = getResult()
    const expectedHeader = CROWDSTRIKE_BLOCKING_CSV_COLUMNS.join(',')

    assert.equal(exported.filename, 'crowdstrike-iocs.csv')
    assert.equal(exported.count, 1)
    assert.equal(result.mimeType, 'text/csv;charset=utf-8')
    assert.equal(result.clicked, true)
    assert.equal(result.payload.startsWith('\uFEFF'), true)
    assert.equal(result.payload.startsWith('\uFEFF\uFEFF'), false)
    assert.equal(result.payload.startsWith(`\uFEFF${expectedHeader}\n`), true)
    assert.equal(result.payload.slice(1).includes('\uFEFF'), false)
  })
})

test('including domains preserves CSV header order and BOM behavior', () => {
  withDownloadMocks((getResult) => {
    const exported = exportCrowdStrikeBlockingCsv([
      indicator('DomainName', 'example.com'),
      indicator('IpAddress', '10.0.0.1'),
    ], {
      severity: 'high',
      description: CROWDSTRIKE_DEFAULT_DESCRIPTION,
      includeDomains: true,
      campaignName: 'Q3 Campaign',
    })

    const result = getResult()
    const expectedHeader = CROWDSTRIKE_BLOCKING_CSV_COLUMNS.join(',')

    assert.equal(exported.filename, 'crowdstrike-iocs.csv')
    assert.equal(result.payload.startsWith('\uFEFF'), true)
    assert.equal(result.payload.startsWith('\uFEFF\uFEFF'), false)
    assert.equal(result.payload.startsWith(`\uFEFF${expectedHeader}\n`), true)
    assert.equal(result.payload.slice(1).includes('\uFEFF'), false)
  })
})

test('CrowdStrike CSV export preserves Hebrew description exactly after BOM', () => {
  withDownloadMocks((getResult) => {
    const hebrewDescription = 'מזהים 15/7/2026'

    exportCrowdStrikeBlockingCsv([
      indicator('FileMd5', 'a'.repeat(32)),
    ], {
      severity: 'high',
      description: hebrewDescription,
      campaignName: 'Hebrew Campaign',
    })

    const result = getResult()
    assert.equal(result.payload.includes(`,${hebrewDescription},`), true)
    assert.equal(result.payload.startsWith(`\uFEFF${CROWDSTRIKE_BLOCKING_CSV_COLUMNS.join(',')}\n`), true)
  })
})

test('CrowdStrike CSV export preserves mixed-language description exactly after BOM', () => {
  withDownloadMocks((getResult) => {
    const mixedDescription = 'Customer indicators - מזהים 15/7/2026'

    exportCrowdStrikeBlockingCsv([
      indicator('IpAddress', '10.0.0.1'),
    ], {
      severity: 'medium',
      description: mixedDescription,
      campaignName: 'Mixed Campaign',
    })

    const result = getResult()
    assert.equal(result.payload.includes(`,${mixedDescription},`), true)
    assert.equal(result.payload.startsWith('\uFEFF'), true)
    assert.equal(result.payload.slice(1).includes('\uFEFF'), false)
  })
})

// ==================================================
// Row sorting: group by type, then value (CSV-export organization refinement)
// ==================================================

test('CrowdStrike Domain rows still only appear when the existing Include Domains option is enabled, unaffected by sorting', () => {
  const indicators = [
    indicator('FileSha256', 'b'.repeat(64)),
    indicator('DomainName', 'evil.example'),
    indicator('IpAddress', '10.0.0.5'),
  ]

  const withoutDomains = getCrowdStrikeBlockingRows(indicators, { severity: 'high', description: CROWDSTRIKE_DEFAULT_DESCRIPTION })
  assert.deepEqual(withoutDomains.map((row) => row.type), ['ipv4', 'sha256'])

  const withDomains = getCrowdStrikeBlockingRows(indicators, { severity: 'high', description: CROWDSTRIKE_DEFAULT_DESCRIPTION, includeDomains: true })
  assert.deepEqual(withDomains.map((row) => row.type), ['domain', 'ipv4', 'sha256'])
})

test('Sorting does not mutate the caller-provided indicators array', () => {
  const indicators = [
    indicator('FileSha256', 'b'.repeat(64)),
    indicator('IpAddress', '10.0.0.5'),
    indicator('FileMd5', 'a'.repeat(32)),
  ]
  const originalOrder = indicators.map((entry) => entry.indicator_type)

  getCrowdStrikeBlockingRows(indicators, { severity: 'high', description: CROWDSTRIKE_DEFAULT_DESCRIPTION })

  assert.deepEqual(indicators.map((entry) => entry.indicator_type), originalOrder)
})

test('Repeated generation from the same logical IOC set produces the same row ordering (deterministic)', () => {
  const buildIndicators = () => [
    indicator('FileSha256', 'b'.repeat(64)),
    indicator('IpAddress', '10.0.0.5'),
    indicator('FileMd5', 'a'.repeat(32)),
    indicator('IpAddress', '1.1.1.1'),
  ]

  const first = getCrowdStrikeBlockingRows(buildIndicators(), { severity: 'high', description: CROWDSTRIKE_DEFAULT_DESCRIPTION })
  const second = getCrowdStrikeBlockingRows(buildIndicators(), { severity: 'high', description: CROWDSTRIKE_DEFAULT_DESCRIPTION })

  assert.deepEqual(first.map((row) => [row.type, row.value]), second.map((row) => [row.type, row.value]))
})

// ==================================================
// Duplicate-cleanup retry export (reuses this same CSV builder/downloader)
// ==================================================

test('exportCrowdStrikeBlockingCsv also returns the exact logical rows it exported, for the duplicate-cleanup snapshot', () => {
  withDownloadMocks(() => {
    const exported = exportCrowdStrikeBlockingCsv([
      indicator('FileSha256', 'a'.repeat(64)),
      indicator('FileMd5', 'b'.repeat(32)),
    ], { severity: 'high', description: CROWDSTRIKE_DEFAULT_DESCRIPTION })

    assert.equal(exported.rows.length, 2)
    assert.deepEqual(exported.rows.map((row) => row.type).sort(), ['md5', 'sha256'])
  })
})

test('exportCrowdStrikeBlockingRetryCsv downloads a CSV with the identical schema/header/BOM as the normal export', () => {
  withDownloadMocks((getResult) => {
    const rows = getCrowdStrikeBlockingRows([
      indicator('FileSha256', 'a'.repeat(64)),
      indicator('IpAddress', '10.0.0.1'),
    ], { severity: 'high', description: CROWDSTRIKE_DEFAULT_DESCRIPTION })

    const retryExported = exportCrowdStrikeBlockingRetryCsv(rows)
    const result = getResult()
    const expectedHeader = CROWDSTRIKE_BLOCKING_CSV_COLUMNS.join(',')

    assert.equal(retryExported.filename, 'crowdstrike-iocs-retry.csv')
    assert.equal(retryExported.count, 2)
    assert.equal(result.payload.startsWith(`\uFEFF${expectedHeader}\n`), true)
  })
})

test('exportCrowdStrikeBlockingRetryCsv returns null and downloads nothing for an empty row set', () => {
  withDownloadMocks((getResult) => {
    const result = exportCrowdStrikeBlockingRetryCsv([])
    assert.equal(result, null)
    assert.equal(getResult().clicked, false)
  })
})

test('exportCrowdStrikeBlockingRetryCsv preserves each row exactly (action/severity/description/platforms/expiration/applied_globally untouched)', () => {
  withDownloadMocks((getResult) => {
    const rows = getCrowdStrikeBlockingRows([
      indicator('FileMd5', 'c'.repeat(32)),
    ], { severity: 'medium', description: 'Retry description', expiration: '30 Nov 26 23:59 UTC' })

    exportCrowdStrikeBlockingRetryCsv(rows)
    const result = getResult()
    const dataLine = result.payload.split('\n')[1]

    assert.equal(dataLine, ['md5', 'c'.repeat(32), 'prevent', 'medium', 'Retry description', '"windows,mac,linux"', '30 Nov 26 23:59 UTC', 'TRUE'].join(','))
  })
})

// Full duplicate-cleanup regression: the retry export must reflect the ORIGINAL export's
// Severity/Description/Expiration snapshot even after the analyst changes those settings in the
// UI before pasting the Error Report and retrying - see App.jsx's crowdStrikeExportSnapshot,
// which is captured once at export time and never re-derived from live settings.
test('retry export preserves the ORIGINAL export snapshot (type/value/action/severity/description/platforms/expiration/applied_globally) even after settings change and one row is removed as a confirmed duplicate, with column order/BOM identical and remaining-row order preserved', () => {
  withDownloadMocks((getResult) => {
    const indicators = [
      indicator('FileMd5', 'a'.repeat(32)),
      indicator('FileSha256', 'b'.repeat(64)),
      indicator('IpAddress', '10.0.0.1'),
    ]

    // 1. Original export with one set of settings - this becomes the snapshot (mirrors
    // App.jsx: setCrowdStrikeExportSnapshot({ rows: exported.rows })).
    const originalExported = exportCrowdStrikeBlockingCsv(indicators, {
      severity: 'high',
      description: 'Original description',
      expiration: '30 Nov 26 23:59 UTC',
    })
    const snapshotRows = originalExported.rows

    // 3. The analyst changes Severity/Description/Expiration in the UI afterward. A fresh export
    // right now would use these new values - but the retry below must NOT.
    const changedSettingsRows = getCrowdStrikeBlockingRows(indicators, {
      severity: 'medium',
      description: 'Changed description',
      expiration: '31 Dec 26 23:59 UTC',
    })
    assert.notDeepEqual(changedSettingsRows, snapshotRows)

    // 4. Paste just the indicator value (no explicit Duplicate type/value message, no row
    // numbers) confirming exactly one duplicate (the MD5) and analyze it against the ORIGINAL
    // snapshot, per the documented workflow.
    const analysis = analyzeCrowdStrikeDuplicateValues('a'.repeat(32), snapshotRows)
    assert.equal(analysis.matchedCount, 1)
    assert.equal(analysis.remainingRows.length, 2)

    // 5. Retry export from the snapshot-derived remaining rows.
    const retryExported = exportCrowdStrikeBlockingRetryCsv(analysis.remainingRows)
    const retryResult = getResult()

    const expectedHeader = CROWDSTRIKE_BLOCKING_CSV_COLUMNS.join(',')
    assert.equal(retryResult.payload.startsWith(`\uFEFF${expectedHeader}\n`), true)

    const retryLines = retryResult.payload.replace(/^\uFEFF/, '').trim().split('\n')
    assert.equal(retryLines.length, 3) // header + 2 remaining rows
    assert.equal(retryExported.count, 2)

    // Only the confirmed MD5 duplicate is gone; the sha256/ipv4 rows survive with their
    // ORIGINAL (not changed) severity/description/expiration, and in their original sorted order.
    assert.equal(retryLines.some((line) => line.includes('a'.repeat(32))), false)
    assert.deepEqual(
      retryLines.slice(1).map((line) => line.split(',')[0]),
      snapshotRows.filter((row) => row.type !== 'md5').map((row) => row.type),
    )
    for (const line of retryLines.slice(1)) {
      assert.equal(line.includes('Original description'), true)
      assert.equal(line.includes('high'), true)
      assert.equal(line.includes('30 Nov 26 23:59 UTC'), true)
      assert.equal(line.includes('Changed description'), false)
      assert.equal(line.includes('medium'), false)
      assert.equal(line.includes('31 Dec 26 23:59 UTC'), false)
    }

    // Column order/schema identical between the normal export CSV and the retry CSV.
    const originalHeaderLine = originalExported.rows.length
      ? buildCrowdStrikeBlockingCsv(indicators, { severity: 'high', description: 'Original description', expiration: '30 Nov 26 23:59 UTC' }).csv.split('\n')[0]
      : null
    assert.equal(originalHeaderLine, expectedHeader)
  })
})
