import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

import {
  buildDefenderCsv,
  compareDefenderCsvOutputs,
  DEFENDER_CSV_FILENAME,
  downloadDefenderCsv,
} from './defenderCsv.js'
import { EXPIRATION_MODE, formatDefenderExpirationTime } from './exportExpiration.js'

const fixtures = JSON.parse(
  readFileSync(new URL('../../test-fixtures/defender-csv/golden-fixtures.json', import.meta.url), 'utf8'),
)

function indicator(originalValue, refangedValue, indicatorType, action, severity = 'High', generateAlert = true, valid = true) {
  return {
    original_value: originalValue,
    refanged_value: refangedValue,
    indicator_type: indicatorType,
    action,
    severity,
    generate_alert: generateAlert,
    valid,
  }
}

const INDICATORS_BY_FIXTURE_NAME = {
  'all-supported-types-and-sender-exclusion': [
    indicator('hxxps://evil[.]example/path?x=1&y=2', 'https://evil.example/path?x=1&y=2', 'Url', 'Block'),
    indicator('evil.com', 'evil.com', 'DomainName', 'Block'),
    indicator('8.8.8.8', '8.8.8.8', 'IpAddress', 'Block'),
    indicator('d94873ad85946c78543fce6eb38cee78', 'd94873ad85946c78543fce6eb38cee78', 'FileMd5', 'BlockAndRemediate'),
    indicator('1d0f8dd934cd975e0b70e1c2d8b1c5b2d438b25d', '1d0f8dd934cd975e0b70e1c2d8b1c5b2d438b25d', 'FileSha1', 'BlockAndRemediate'),
    indicator('a02f124c5ce4180bd130a62ee03262f399c33491de3aed36e0b15155ae4926c0', 'a02f124c5ce4180bd130a62ee03262f399c33491de3aed36e0b15155ae4926c0', 'FileSha256', 'BlockAndRemediate'),
    indicator('user@test.com', 'user@test.com', 'SenderEmailAddress', null, null, null),
  ],
  'detected-campaign-and-source-file-fallback': [
    indicator('https://first.example/path', 'https://first.example/path', 'Url', 'Block'),
    indicator('second.example', 'second.example', 'DomainName', 'Block'),
    indicator('10.10.10.10', '10.10.10.10', 'IpAddress', 'Block'),
  ],
  'category-normalization-and-defaults': [
    indicator('https://alias.example', 'https://alias.example', 'Url', 'Block'),
    indicator('198.51.100.7', '198.51.100.7', 'IpAddress', 'Block'),
    indicator('abc123def4567890abc123def4567890', 'abc123def4567890abc123def4567890', 'FileMd5', 'BlockAndRemediate'),
    indicator('example.org', 'example.org', 'DomainName', 'Block'),
  ],
  'duplicate-indicators-preserved': [
    indicator('8.8.8.8', '8.8.8.8', 'IpAddress', 'Block'),
    indicator('8.8.8.8', '8.8.8.8', 'IpAddress', 'Block'),
    indicator('dup.example', 'dup.example', 'DomainName', 'Block'),
    indicator('dup.example', 'dup.example', 'DomainName', 'Block'),
  ],
  'escaping-unicode-and-newlines': [
    indicator('https://example.com/path?query=a,b&quote="x"', 'https://example.com/path?query=a,b&quote="x"', 'Url', 'Block'),
    indicator('\u05e9\u05dc\u05d5\u05dd.example', '\u05e9\u05dc\u05d5\u05dd.example', 'DomainName', 'Block'),
    indicator('line1\nline2', 'line1\nline2', 'DomainName', 'Block'),
  ],
}

function getFixtureInput(fixture) {
  return {
    ...fixture.input,
    indicators: INDICATORS_BY_FIXTURE_NAME[fixture.name],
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
      download: anchor.download,
    }))
  } finally {
    globalThis.Blob = originalBlob
    globalThis.URL = originalUrl
    globalThis.document = originalDocument
  }
}

function parseCsvRows(csvText) {
  const rows = []
  let row = []
  let field = ''
  let inQuotes = false

  for (let index = 0; index < csvText.length; index += 1) {
    const char = csvText[index]

    if (char === '"') {
      const nextChar = csvText[index + 1]
      if (inQuotes && nextChar === '"') {
        field += '"'
        index += 1
      } else {
        inQuotes = !inQuotes
      }
      continue
    }

    if (!inQuotes && char === ',') {
      row.push(field)
      field = ''
      continue
    }

    if (!inQuotes && (char === '\n' || char === '\r')) {
      if (char === '\r' && csvText[index + 1] === '\n') {
        index += 1
      }
      row.push(field)
      rows.push(row)
      row = []
      field = ''
      continue
    }

    field += char
  }

  row.push(field)
  if (row.length > 1 || row[0].trim()) {
    rows.push(row)
  }

  return rows
}

function stripBom(text) {
  return text.startsWith('\ufeff') ? text.slice(1) : text
}

test('buildDefenderCsv matches the backend golden fixtures exactly', () => {
  for (const fixture of fixtures.cases) {
    const actual = buildDefenderCsv(getFixtureInput(fixture))
    const diff = compareDefenderCsvOutputs(fixture.expectedDownloadTextWithBom, actual)

    assert.equal(
      actual,
      fixture.expectedDownloadTextWithBom,
      `Fixture ${fixture.name} diverged at byte ${diff.firstDifferentByte ?? 'n/a'}`,
    )
    assert.equal(diff.equal, true)
  }
})

test('header order and blank template columns remain unchanged', () => {
  const fixture = fixtures.cases[0]
  const rows = parseCsvRows(stripBom(buildDefenderCsv(getFixtureInput(fixture))))
  const header = rows[0]

  assert.deepEqual(header, [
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
  ])

  for (const row of rows.slice(1)) {
    assert.equal(row.length, 12)
    assert.equal(row[2], '')
    assert.equal(row[7], '')
    assert.equal(row[8], '')
    assert.equal(row[10], '')
  }
})

test('sender emails are excluded and duplicate rows are preserved', () => {
  const senderFixture = fixtures.cases[0]
  const senderRows = parseCsvRows(stripBom(buildDefenderCsv(getFixtureInput(senderFixture)))).slice(1)
  assert.equal(senderRows.some((row) => row[0] === 'SenderEmailAddress'), false)
  assert.equal(senderRows.length, 6)

  const duplicateFixture = fixtures.cases[3]
  const duplicateRows = parseCsvRows(stripBom(buildDefenderCsv(getFixtureInput(duplicateFixture)))).slice(1)
  assert.equal(duplicateRows.length, 4)
  // Rows are grouped by IndicatorType alphabetically (DomainName before IpAddress), so the two
  // "dup.example" rows sort before the two "8.8.8.8" rows.
  assert.deepEqual(duplicateRows.map((row) => row[1]), ['dup.example', 'dup.example', '8.8.8.8', '8.8.8.8'])
})

test('campaign fallback and category normalization remain correct', () => {
  const fallbackFixture = fixtures.cases[1]
  const fallbackRows = parseCsvRows(stripBom(buildDefenderCsv(getFixtureInput(fallbackFixture)))).slice(1)

  assert.equal(fallbackRows[2][5], 'Detected Alpha IOC')
  assert.equal(fallbackRows[2][6], 'Indicators associated with Detected Alpha.')

  const categoryFixture = fixtures.cases[2]
  const categoryRows = parseCsvRows(stripBom(buildDefenderCsv(getFixtureInput(categoryFixture)))).slice(1)

  // Rows are sorted by IndicatorType alphabetically: DomainName, FileMd5, IpAddress, Url.
  assert.deepEqual(categoryRows.map((row) => row[0]), ['DomainName', 'FileMd5', 'IpAddress', 'Url'])
  assert.deepEqual(categoryRows.map((row) => row[9]), [
    'Malware',
    'Ransomware',
    'CommandAndControl',
    'CommandAndControl',
  ])
})

test('CSV escaping preserves commas quotes newlines and Unicode/Hebrew', () => {
  const fixture = fixtures.cases[4]
  const actual = buildDefenderCsv(getFixtureInput(fixture))
  const rows = parseCsvRows(stripBom(actual))

  assert.equal(actual.startsWith('\ufeffIndicatorType,IndicatorValue,ExpirationTime,Action,Severity,Title,Description,RecommendedActions,RbacGroups,Category,MitreTechniques,GenerateAlert\r\n'), true)
  assert.equal(actual.includes('Manual, ""הקמפיין""'), true)
  assert.equal(actual.includes('https://example.com/path?query=a,b&quote=""x""'), true)
  assert.equal(actual.includes('line1\nline2'), true)

  // Rows are grouped by IndicatorType alphabetically: both DomainName rows (sorted by value) come
  // before the single Url row. Within DomainName, 'line1\nline2' sorts before 'שלום.example'
  // under plain ordinal comparison (not locale-collation-dependent).
  assert.deepEqual(rows.slice(1).map((row) => row[0]), ['DomainName', 'DomainName', 'Url'])
  assert.equal(rows[1][1], 'line1\nline2')
  assert.equal(rows[2][1], 'שלום.example')
  assert.equal(rows[3][1], 'https://example.com/path?query=a,b&quote="x"')
})

test('Defender schema remains exactly the same 12 columns - ExpirationTime already existed and is not duplicated', () => {
  const fixture = fixtures.cases[0]
  const rows = parseCsvRows(stripBom(buildDefenderCsv(getFixtureInput(fixture))))
  const header = rows[0]

  assert.equal(header.length, 12)
  assert.deepEqual(header, [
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
  ])
  assert.equal(header.filter((column) => column === 'ExpirationTime').length, 1)
})

test('Never expires (no expirationTime passed) produces an empty ExpirationTime for every row', () => {
  const fixture = fixtures.cases[0]
  const rows = parseCsvRows(stripBom(buildDefenderCsv(getFixtureInput(fixture)))).slice(1)

  assert.ok(rows.length > 0)
  for (const row of rows) {
    assert.equal(row[2], '')
  }
})

test('Expires on date populates ExpirationTime with the exact required end-of-day format for every exported row', () => {
  const fixture = fixtures.cases[0]
  const expirationTime = formatDefenderExpirationTime({ mode: EXPIRATION_MODE.EXPIRES_ON_DATE, date: '2028-05-29' })
  assert.equal(expirationTime, '2028-05-29T23:59:59.0000000')

  const rows = parseCsvRows(stripBom(buildDefenderCsv({ ...getFixtureInput(fixture), expirationTime }))).slice(1)

  assert.ok(rows.length > 1)
  for (const row of rows) {
    assert.equal(row[2], '2028-05-29T23:59:59.0000000')
  }
})

test('A second selected date produces the matching exact ExpirationTime value', () => {
  const fixture = fixtures.cases[0]
  const expirationTime = formatDefenderExpirationTime({ mode: EXPIRATION_MODE.EXPIRES_ON_DATE, date: '2027-01-05' })
  assert.equal(expirationTime, '2027-01-05T23:59:59.0000000')

  const rows = parseCsvRows(stripBom(buildDefenderCsv({ ...getFixtureInput(fixture), expirationTime }))).slice(1)
  assert.deepEqual(rows.map((row) => row[2]), rows.map(() => '2027-01-05T23:59:59.0000000'))
})

test('Required refinement examples: 2026-09-30 and 2030-11-29 produce the exact end-of-day ExpirationTime', () => {
  const fixture = fixtures.cases[0]

  const septemberExpirationTime = formatDefenderExpirationTime({ mode: EXPIRATION_MODE.EXPIRES_ON_DATE, date: '2026-09-30' })
  assert.equal(septemberExpirationTime, '2026-09-30T23:59:59.0000000')
  const septemberRows = parseCsvRows(stripBom(buildDefenderCsv({ ...getFixtureInput(fixture), expirationTime: septemberExpirationTime }))).slice(1)
  for (const row of septemberRows) {
    assert.equal(row[2], '2026-09-30T23:59:59.0000000')
  }

  const novemberExpirationTime = formatDefenderExpirationTime({ mode: EXPIRATION_MODE.EXPIRES_ON_DATE, date: '2030-11-29' })
  assert.equal(novemberExpirationTime, '2030-11-29T23:59:59.0000000')
  const novemberRows = parseCsvRows(stripBom(buildDefenderCsv({ ...getFixtureInput(fixture), expirationTime: novemberExpirationTime }))).slice(1)
  for (const row of novemberRows) {
    assert.equal(row[2], '2030-11-29T23:59:59.0000000')
  }
})

test('ExpirationTime never contains a literal Never/Never expires/null/undefined placeholder', () => {
  const fixture = fixtures.cases[0]

  const neverExpiresCsv = buildDefenderCsv({ ...getFixtureInput(fixture), expirationTime: '' })
  const noExpirationArgCsv = buildDefenderCsv(getFixtureInput(fixture))

  for (const csv of [neverExpiresCsv, noExpirationArgCsv]) {
    const rows = parseCsvRows(stripBom(csv)).slice(1)
    for (const row of rows) {
      assert.equal(row[2], '')
      assert.notEqual(row[2], 'Never')
      assert.notEqual(row[2], 'Never expires')
      assert.notEqual(row[2], 'null')
      assert.notEqual(row[2], 'undefined')
    }
  }
})

test('Populating ExpirationTime does not change any other column or row count (existing export behavior unchanged)', () => {
  const fixture = fixtures.cases[0]
  const withoutExpiration = parseCsvRows(stripBom(buildDefenderCsv(getFixtureInput(fixture))))
  const expirationTime = formatDefenderExpirationTime({ mode: EXPIRATION_MODE.EXPIRES_ON_DATE, date: '2026-11-29' })
  const withExpiration = parseCsvRows(stripBom(buildDefenderCsv({ ...getFixtureInput(fixture), expirationTime })))

  assert.equal(withExpiration.length, withoutExpiration.length)
  for (let index = 0; index < withoutExpiration.length; index += 1) {
    for (let column = 0; column < withoutExpiration[index].length; column += 1) {
      if (column === 2) {
        continue
      }
      assert.equal(withExpiration[index][column], withoutExpiration[index][column])
    }
  }
})

// ==================================================
// Row sorting: group by IOC type, then value (CSV-export organization refinement)
// ==================================================

test('Defender rows are sorted by IndicatorType alphabetically', () => {
  const csv = buildDefenderCsv({
    indicators: [
      indicator('c.example', 'c.example', 'DomainName', 'Block'),
      indicator('u'.repeat(64), 'u'.repeat(64), 'FileSha256', 'BlockAndRemediate'),
      indicator('1.1.1.1', '1.1.1.1', 'IpAddress', 'Block'),
      indicator('https://evil.example', 'https://evil.example', 'Url', 'Block'),
    ],
  })
  const rows = parseCsvRows(stripBom(csv)).slice(1)
  assert.deepEqual(rows.map((row) => row[0]), ['DomainName', 'FileSha256', 'IpAddress', 'Url'])
})

test('Multiple occurrences of the same Defender type become one contiguous group', () => {
  const csv = buildDefenderCsv({
    indicators: [
      indicator('hash-c', 'hash-c', 'FileSha256', 'BlockAndRemediate'),
      indicator('evil-b.example', 'evil-b.example', 'DomainName', 'Block'),
      indicator('hash-a', 'hash-a', 'FileSha256', 'BlockAndRemediate'),
      indicator('203.0.113.20', '203.0.113.20', 'IpAddress', 'Block'),
      indicator('evil-a.example', 'evil-a.example', 'DomainName', 'Block'),
      indicator('hash-b', 'hash-b', 'FileSha256', 'BlockAndRemediate'),
      indicator('198.51.100.5', '198.51.100.5', 'IpAddress', 'Block'),
    ],
  })
  const rows = parseCsvRows(stripBom(csv)).slice(1)
  const types = rows.map((row) => row[0])
  assert.deepEqual(types, ['DomainName', 'DomainName', 'FileSha256', 'FileSha256', 'FileSha256', 'IpAddress', 'IpAddress'])

  // Contiguous: each type appears in exactly one unbroken run, never split across the CSV.
  const seenTypes = new Set()
  let previousType = null
  for (const type of types) {
    if (type !== previousType) {
      assert.equal(seenTypes.has(type), false, `${type} appeared in more than one run`)
      seenTypes.add(type)
      previousType = type
    }
  }
})

test('Defender values within each type are sorted alphabetically (secondary key)', () => {
  const csv = buildDefenderCsv({
    indicators: [
      indicator('hash-c', 'hash-c', 'FileSha256', 'BlockAndRemediate'),
      indicator('hash-a', 'hash-a', 'FileSha256', 'BlockAndRemediate'),
      indicator('hash-b', 'hash-b', 'FileSha256', 'BlockAndRemediate'),
    ],
  })
  const rows = parseCsvRows(stripBom(csv)).slice(1)
  assert.deepEqual(rows.map((row) => row[1]), ['hash-a', 'hash-b', 'hash-c'])
})

test('A mixed sequence (FileSha256, DomainName, FileSha256, IpAddress, DomainName, FileSha256) exports grouped and sorted', () => {
  const csv = buildDefenderCsv({
    indicators: [
      indicator('hash-c', 'hash-c', 'FileSha256', 'BlockAndRemediate'),
      indicator('evil-b.example', 'evil-b.example', 'DomainName', 'Block'),
      indicator('hash-a', 'hash-a', 'FileSha256', 'BlockAndRemediate'),
      indicator('203.0.113.20', '203.0.113.20', 'IpAddress', 'Block'),
      indicator('evil-a.example', 'evil-a.example', 'DomainName', 'Block'),
      indicator('hash-b', 'hash-b', 'FileSha256', 'BlockAndRemediate'),
    ],
  })
  const rows = parseCsvRows(stripBom(csv)).slice(1)

  assert.deepEqual(rows.map((row) => [row[0], row[1]]), [
    ['DomainName', 'evil-a.example'],
    ['DomainName', 'evil-b.example'],
    ['FileSha256', 'hash-a'],
    ['FileSha256', 'hash-b'],
    ['FileSha256', 'hash-c'],
    ['IpAddress', '203.0.113.20'],
  ])
})

test('Complete Defender row metadata (Value/Action/Severity/GenerateAlert) remains attached to the correct indicator after sorting', () => {
  const csv = buildDefenderCsv({
    indicators: [
      indicator('hash-c', 'hash-c', 'FileSha256', 'BlockAndRemediate', 'Medium', false),
      indicator('evil.example', 'evil.example', 'DomainName', 'Block', 'High', true),
      indicator('9.9.9.9', '9.9.9.9', 'IpAddress', 'Block', 'Low', true),
    ],
  })
  const rows = parseCsvRows(stripBom(csv)).slice(1)
  const byType = Object.fromEntries(rows.map((row) => [row[0], row]))

  // Sorted order is DomainName, FileSha256, IpAddress - each row's own Action/Severity/
  // GenerateAlert must travel with it, not shift to whichever row lands at that position.
  assert.deepEqual(byType.DomainName.slice(1, 5), ['evil.example', '', 'Block', 'High'])
  assert.deepEqual(byType.FileSha256.slice(1, 5), ['hash-c', '', 'BlockAndRemediate', 'Medium'])
  assert.equal(byType.FileSha256[11], 'False')
  assert.deepEqual(byType.IpAddress.slice(1, 5), ['9.9.9.9', '', 'Block', 'Low'])
})

test('Sorting does not mutate the caller-provided indicators array', () => {
  const indicators = [
    indicator('hash-c', 'hash-c', 'FileSha256', 'BlockAndRemediate'),
    indicator('evil.example', 'evil.example', 'DomainName', 'Block'),
    indicator('9.9.9.9', '9.9.9.9', 'IpAddress', 'Block'),
  ]
  const originalOrder = indicators.map((entry) => entry.indicator_type)

  buildDefenderCsv({ indicators })

  assert.deepEqual(indicators.map((entry) => entry.indicator_type), originalOrder)
})

test('Repeated generation from the same logical IOC set produces the same row ordering (deterministic)', () => {
  const buildIndicators = () => [
    indicator('hash-c', 'hash-c', 'FileSha256', 'BlockAndRemediate'),
    indicator('evil-b.example', 'evil-b.example', 'DomainName', 'Block'),
    indicator('hash-a', 'hash-a', 'FileSha256', 'BlockAndRemediate'),
    indicator('203.0.113.20', '203.0.113.20', 'IpAddress', 'Block'),
  ]

  const first = buildDefenderCsv({ indicators: buildIndicators() })
  const second = buildDefenderCsv({ indicators: buildIndicators() })

  assert.equal(first, second)
})

// ==================================================
// Default Category is read fresh on every export call (bug: App.jsx previously passed a
// frozen category snapshot from analysis time instead of the analyst's current selection)
// ==================================================

test('An unaltered Default Category exports exactly the same Category value as before', () => {
  const csv = buildDefenderCsv({
    indicators: [indicator('evil.example', 'evil.example', 'DomainName', 'Block')],
    defaultCategory: 'Malware',
  })
  const rows = parseCsvRows(stripBom(csv)).slice(1)
  assert.equal(rows[0][9], 'Malware')
})

test('A manually changed Default Category is reflected in every exported row Category column', () => {
  const csv = buildDefenderCsv({
    indicators: [
      indicator('evil.example', 'evil.example', 'DomainName', 'Block'),
      indicator('9.9.9.9', '9.9.9.9', 'IpAddress', 'Block'),
    ],
    defaultCategory: 'Ransomware',
  })
  const rows = parseCsvRows(stripBom(csv)).slice(1)
  assert.ok(rows.length > 0)
  for (const row of rows) {
    assert.equal(row[9], 'Ransomware')
  }
})

test('Each build call independently honors whatever Default Category it is given - no cross-call staleness', () => {
  const indicators = [indicator('evil.example', 'evil.example', 'DomainName', 'Block')]

  const first = buildDefenderCsv({ indicators, defaultCategory: 'Malware' })
  const second = buildDefenderCsv({ indicators, defaultCategory: 'Ransomware' })
  const third = buildDefenderCsv({ indicators, defaultCategory: 'CommandAndControl' })

  assert.equal(parseCsvRows(stripBom(first)).slice(1)[0][9], 'Malware')
  assert.equal(parseCsvRows(stripBom(second)).slice(1)[0][9], 'Ransomware')
  assert.equal(parseCsvRows(stripBom(third)).slice(1)[0][9], 'CommandAndControl')

  // The first/second calls did not leave any residue that would leak into a later call - the
  // third call's result reflects only the category it was given, matching the second export's
  // shape byte-for-byte except for the Category column.
  const secondRows = parseCsvRows(stripBom(second))
  const thirdRows = parseCsvRows(stripBom(third))
  for (let index = 0; index < secondRows.length; index += 1) {
    for (let column = 0; column < secondRows[index].length; column += 1) {
      if (column === 9) {
        continue
      }
      assert.equal(thirdRows[index][column], secondRows[index][column])
    }
  }
})

test('A row-level category from CSV metadata still takes priority over Default Category (unchanged priority)', () => {
  const csv = buildDefenderCsv({
    indicators: [indicator('evil.example', 'evil.example', 'DomainName', 'Block')],
    defaultCategory: 'Malware',
    iocMetadata: [{ value: 'evil.example', campaignName: null, category: 'Ransomware', sourceFile: 'a.csv' }],
  })
  const rows = parseCsvRows(stripBom(csv)).slice(1)
  assert.equal(rows[0][9], 'Ransomware')
})

// ==================================================
// Campaign Name precedence: file/row metadata (when present) beats the live manual UI value,
// which beats the batch-wide detected value (bug: manual value previously always won, even over
// a row's own file-provided campaign name)
// ==================================================

test('A. Manual/text-only indicators (no file campaign metadata) use whatever Campaign Name they are given, including a value changed after analysis', () => {
  const csv = buildDefenderCsv({
    indicators: [indicator('evil.example', 'evil.example', 'DomainName', 'Block')],
    campaignName: 'Campaign-B',
  })
  const rows = parseCsvRows(stripBom(csv)).slice(1)
  assert.equal(rows[0][5], 'Campaign-B IOC')
  assert.equal(rows[0][6], 'Indicators associated with Campaign-B.')
})

test('B. A row-level Campaign Name from file metadata is authoritative and is not overwritten by the manual Campaign Name', () => {
  const csv = buildDefenderCsv({
    indicators: [indicator('evil.example', 'evil.example', 'DomainName', 'Block')],
    campaignName: 'Campaign-B',
    iocMetadata: [{ value: 'evil.example', campaignName: 'Campaign-A', category: null, sourceFile: 'a.csv' }],
  })
  const rows = parseCsvRows(stripBom(csv)).slice(1)
  assert.equal(rows[0][5], 'Campaign-A IOC')
  assert.equal(rows[0][6], 'Indicators associated with Campaign-A.')
})

test('C. Mixed source: a file-derived row keeps its own Campaign Name while a row with no file metadata uses the live Campaign Name', () => {
  const csv = buildDefenderCsv({
    indicators: [
      indicator('file-derived.example', 'file-derived.example', 'DomainName', 'Block'),
      indicator('manual-only.example', 'manual-only.example', 'DomainName', 'Block'),
    ],
    campaignName: 'Campaign-B',
    iocMetadata: [{ value: 'file-derived.example', campaignName: 'Campaign-A', category: null, sourceFile: 'a.csv' }],
  })
  const rows = parseCsvRows(stripBom(csv)).slice(1)
  const byValue = Object.fromEntries(rows.map((row) => [row[1], row]))
  assert.equal(byValue['file-derived.example'][5], 'Campaign-A IOC')
  assert.equal(byValue['manual-only.example'][5], 'Campaign-B IOC')
})

test('D. Rows from different files retain their own distinct Campaign Names independently, none globally overwritten', () => {
  const csv = buildDefenderCsv({
    indicators: [
      indicator('from-first.example', 'from-first.example', 'DomainName', 'Block'),
      indicator('from-second.example', 'from-second.example', 'DomainName', 'Block'),
      indicator('from-third.example', 'from-third.example', 'DomainName', 'Block'),
    ],
    iocMetadata: [
      { value: 'from-first.example', campaignName: 'Campaign-A', category: null, sourceFile: 'first.csv' },
      { value: 'from-second.example', campaignName: 'Campaign-B', category: null, sourceFile: 'second.csv' },
      { value: 'from-third.example', campaignName: 'Campaign-C', category: null, sourceFile: 'third.csv' },
    ],
  })
  const rows = parseCsvRows(stripBom(csv)).slice(1)
  const byValue = Object.fromEntries(rows.map((row) => [row[1], row]))
  assert.equal(byValue['from-first.example'][5], 'Campaign-A IOC')
  assert.equal(byValue['from-second.example'][5], 'Campaign-B IOC')
  assert.equal(byValue['from-third.example'][5], 'Campaign-C IOC')
})

test('E. Repeated UI changes: each call independently honors whatever Campaign Name it is given for non-file rows - no cross-call staleness', () => {
  const indicators = [indicator('evil.example', 'evil.example', 'DomainName', 'Block')]

  const first = buildDefenderCsv({ indicators, campaignName: 'Campaign-A' })
  const second = buildDefenderCsv({ indicators, campaignName: 'Campaign-B' })
  const third = buildDefenderCsv({ indicators, campaignName: 'Campaign-C' })

  assert.equal(parseCsvRows(stripBom(first)).slice(1)[0][5], 'Campaign-A IOC')
  assert.equal(parseCsvRows(stripBom(second)).slice(1)[0][5], 'Campaign-B IOC')
  assert.equal(parseCsvRows(stripBom(third)).slice(1)[0][5], 'Campaign-C IOC')
})

test('downloadDefenderCsv uses the fixed filename and keeps the BOM exactly once', () => {
  withDownloadMocks((getResult) => {
    const exported = downloadDefenderCsv(getFixtureInput(fixtures.cases[0]))
    const result = getResult()

    assert.equal(exported.filename, DEFENDER_CSV_FILENAME)
    assert.equal(result.download, DEFENDER_CSV_FILENAME)
    assert.equal(result.mimeType, 'text/csv;charset=utf-8')
    assert.equal(result.clicked, true)
    assert.equal(result.payload, fixtures.cases[0].expectedDownloadTextWithBom)
    assert.equal(result.payload.startsWith('\ufeff'), true)
    assert.equal(result.payload.startsWith('\ufeff\ufeff'), false)
  })
})
