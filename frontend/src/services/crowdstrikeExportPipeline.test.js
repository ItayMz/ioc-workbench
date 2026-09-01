import assert from 'node:assert/strict'
import test from 'node:test'
import * as XLSX from 'xlsx'

import { parseUploadedFiles } from './uploadParser.js'
import { getCrowdStrikeBlockingRows, CROWDSTRIKE_DEFAULT_DESCRIPTION } from './crowdstrikeBlockingExport.js'

// Regression coverage for a reported (but unreproduced) CrowdStrike export bug: "the Value
// column allegedly contained the indicator TYPE instead of the actual IOC value" (e.g. a row
// reading `Sha256,Sha256` instead of `Sha256,<64-char hash>`). The investigation traced the full
// pipeline and found the bug impossible under the current implementation - indicator_type is
// always derived FROM the value by the backend parser's regex classification, and is never read
// from a file column or reassigned anywhere else - but no existing test exercised the upload/
// parse boundary together with the CrowdStrike export boundary, only each in isolation. These
// tests close that gap by driving the REAL frontend upload parser (uploadParser.js) and the REAL
// CrowdStrike export builder (crowdstrikeBlockingExport.js) together, with adversarial inputs
// designed to surface exactly this failure mode if it ever regresses.

const REAL_MD5 = 'd94873ad85946c78543fce6eb38cee78'
const REAL_SHA1 = '1d0f8dd934cd975e0b70e1c2d8b1c5b2d438b25d'
const REAL_SHA256 = 'a02f124c5ce4180bd130a62ee03262f399c33491de3aed36e0b15155ae4926c0'

const HASH_SHAPE_BY_TYPE = {
  md5: /^[0-9a-fA-F]{32}$/,
  sha1: /^[0-9a-fA-F]{40}$/,
  sha256: /^[0-9a-fA-F]{64}$/,
}

const TYPE_LABEL_STRINGS = new Set(['md5', 'sha1', 'sha256', 'filemd5', 'filesha1', 'filesha256'])

function makeFile(name, content, buffer = null) {
  return {
    name,
    async text() {
      return content
    },
    async arrayBuffer() {
      if (buffer == null) {
        throw new Error('arrayBuffer not available')
      }
      return buffer
    },
  }
}

function makeXlsxBuffer(rowsBySheet) {
  const workbook = XLSX.utils.book_new()
  for (const [sheetName, rows] of rowsBySheet) {
    const worksheet = XLSX.utils.aoa_to_sheet(rows)
    XLSX.utils.book_append_sheet(workbook, worksheet, sheetName)
  }
  return XLSX.write(workbook, { type: 'array', bookType: 'xlsx' })
}

// Mirrors the backend parser's hash classification EXACTLY (backend/app/services/parser.py
// parse_ioc: 32/40/64 hex chars -> FileMd5/FileSha1/FileSha256, verified against the real
// backend during the investigation). The real backend is Python and out of reach of this JS
// test runner, so this bridges the upload-parser boundary (real code, under test) to the
// CrowdStrike export boundary (real code, under test) the same way the live /parse endpoint
// would for these hash-shaped inputs - it is the classification CONTRACT under test, not a
// mock of behavior belonging to crowdstrikeBlockingExport.js itself.
function classifyLikeBackendParser(rawValue) {
  const value = String(rawValue || '').trim()
  if (/^[0-9a-fA-F]{32}$/.test(value)) return 'FileMd5'
  if (/^[0-9a-fA-F]{40}$/.test(value)) return 'FileSha1'
  if (/^[0-9a-fA-F]{64}$/.test(value)) return 'FileSha256'
  return null
}

function indicatorsFromRawText(rawText) {
  return String(rawText || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((value) => {
      const indicatorType = classifyLikeBackendParser(value)
      return {
        original_value: value,
        refanged_value: value,
        indicator_type: indicatorType,
        valid: indicatorType !== null,
      }
    })
}

function assertRowInvariants(rows, realHashValues) {
  const realHashSet = new Set(realHashValues.map((value) => value.toLowerCase()))

  for (const row of rows) {
    // The exported value must never literally be a type/key label.
    assert.equal(
      TYPE_LABEL_STRINGS.has(row.value.toLowerCase()),
      false,
      `row value "${row.value}" must not equal a type/key label`,
    )

    // The exported value must have the correct shape for its exported type.
    const shape = HASH_SHAPE_BY_TYPE[row.type]
    if (shape) {
      assert.equal(shape.test(row.value), true, `row value "${row.value}" does not match the expected ${row.type} shape`)
    }

    // The exported value must be traceable back to one of the real input hashes - not some
    // other string that merely happens to look hash-shaped.
    assert.equal(
      realHashSet.has(row.value.toLowerCase()),
      true,
      `row value "${row.value}" is not one of the real input hash values`,
    )
  }
}

// ==================================================
// 1. Representative MD5/SHA1/SHA256 through the real upload-parse boundary and the real
//    CrowdStrike export builder.
// ==================================================

test('representative MD5, SHA1, and SHA256 values flow through real upload parsing into correct CrowdStrike rows', async () => {
  const csv = ['value', REAL_MD5, REAL_SHA1, REAL_SHA256].join('\n')
  const uploadResult = await parseUploadedFiles([makeFile('representative.csv', csv)])
  const indicators = indicatorsFromRawText(uploadResult.rawText)

  const rows = getCrowdStrikeBlockingRows(indicators, { severity: 'high', description: CROWDSTRIKE_DEFAULT_DESCRIPTION })

  // SHA1 is an intentionally unsupported CrowdStrike blocking type - only MD5 and SHA256 make it
  // through, exactly as crowdstrikeBlockingExport.test.js already asserts. This regression suite
  // must not weaken that rule.
  assert.deepEqual(rows.map((row) => row.type).sort(), ['md5', 'sha256'])
  assertRowInvariants(rows, [REAL_MD5, REAL_SHA256])
})

// ==================================================
// 2. Adversarial: hash-type names as CSV headers (no "Value" header at all).
// ==================================================

test('adversarial: CSV headers are themselves hash-type names (Sha256,Md5,Sha1) with real hashes as the only data row', async () => {
  const csv = ['Sha256,Md5,Sha1', `${REAL_SHA256},${REAL_MD5},${REAL_SHA1}`].join('\n')
  const uploadResult = await parseUploadedFiles([makeFile('type-name-headers.csv', csv)])
  const indicators = indicatorsFromRawText(uploadResult.rawText)

  const rows = getCrowdStrikeBlockingRows(indicators, { severity: 'high', description: CROWDSTRIKE_DEFAULT_DESCRIPTION })

  assert.deepEqual(rows.map((row) => row.type).sort(), ['md5', 'sha256'])
  assertRowInvariants(rows, [REAL_MD5, REAL_SHA256])

  // The header row text itself ("Sha256", "Md5", "Sha1") must never appear anywhere in the
  // extracted rawText or the final export values.
  const headerTokens = ['Sha256', 'Md5', 'Sha1']
  for (const token of headerTokens) {
    assert.equal(uploadResult.rawText.split(/\r?\n/).includes(token), false)
    assert.equal(rows.some((row) => row.value === token), false)
  }
})

test('adversarial: uppercase SHA256/MD5 hash-type-name headers behave the same as mixed case', async () => {
  const csv = ['SHA256,MD5', `${REAL_SHA256},${REAL_MD5}`].join('\n')
  const uploadResult = await parseUploadedFiles([makeFile('upper-type-headers.csv', csv)])
  const indicators = indicatorsFromRawText(uploadResult.rawText)

  const rows = getCrowdStrikeBlockingRows(indicators, { severity: 'high', description: CROWDSTRIKE_DEFAULT_DESCRIPTION })

  assert.deepEqual(rows.map((row) => row.type).sort(), ['md5', 'sha256'])
  assertRowInvariants(rows, [REAL_MD5, REAL_SHA256])
})

// ==================================================
// 3. Adversarial: an explicit Type,Value CSV, with decoy/mismatched Type-column text that must
//    never leak into the exported Value.
// ==================================================

test('adversarial: Type,Value CSV - the Type column (even with decoy hash-type text) is never read as a value', async () => {
  const csv = [
    'Type,Value',
    `Sha256,${REAL_MD5}`, // deliberately mismatched Type label vs actual Value shape
    `Md5,${REAL_SHA256}`,
  ].join('\n')
  const uploadResult = await parseUploadedFiles([makeFile('type-value.csv', csv)])
  const indicators = indicatorsFromRawText(uploadResult.rawText)

  const rows = getCrowdStrikeBlockingRows(indicators, { severity: 'high', description: CROWDSTRIKE_DEFAULT_DESCRIPTION })

  // Type is re-derived purely from the Value column's actual shape - the (deliberately wrong)
  // Type-column label has no effect on the exported type.
  assert.deepEqual(rows.map((row) => row.type).sort(), ['md5', 'sha256'])
  assertRowInvariants(rows, [REAL_MD5, REAL_SHA256])
  assert.equal(rows.some((row) => row.value === 'Sha256' || row.value === 'Md5'), false)
})

// ==================================================
// 4. Adversarial: headerless multi-column CSV.
// ==================================================

test('adversarial: headerless multi-column CSV extracts every real hash via fallback scanning, all types correct', async () => {
  const csv = [
    `${REAL_SHA256},${REAL_MD5},${REAL_SHA1}`,
    `${'b'.repeat(64)},${'c'.repeat(32)},${'d'.repeat(40)}`,
  ].join('\n')
  const uploadResult = await parseUploadedFiles([makeFile('headerless-multi-col.csv', csv)])
  const indicators = indicatorsFromRawText(uploadResult.rawText)

  const rows = getCrowdStrikeBlockingRows(indicators, { severity: 'high', description: CROWDSTRIKE_DEFAULT_DESCRIPTION })

  assert.deepEqual(rows.map((row) => row.type).sort(), ['md5', 'md5', 'sha256', 'sha256'])
  assertRowInvariants(rows, [REAL_SHA256, REAL_MD5, 'b'.repeat(64), 'c'.repeat(32)])
})

// ==================================================
// 5. Adversarial: label-only content (no real hash values anywhere).
// ==================================================

test('adversarial: a file containing only Sha256/Md5/Sha1 labels (no real hash) is rejected at upload with zero extracted IOCs', async () => {
  const csv = ['Sha256', 'Md5', 'Sha1'].join('\n')

  await assert.rejects(
    () => parseUploadedFiles([makeFile('labels-only.csv', csv)]),
    /No IOC values were extracted/,
  )
})

test('adversarial: manually-pasted label-only text (bypassing file upload entirely) produces zero valid indicators and zero CrowdStrike rows', () => {
  // Manual paste never goes through uploadParser.js - the raw textarea text is sent directly as
  // rawText, exactly as App.jsx's buildCombinedPayload does. Modeled directly here.
  const pastedText = 'Sha256\nMd5\nSha1\nSHA256\nMD5\nSHA1'
  const indicators = indicatorsFromRawText(pastedText)

  assert.equal(indicators.every((indicator) => indicator.valid === false), true)

  const rows = getCrowdStrikeBlockingRows(indicators, { severity: 'high', description: CROWDSTRIKE_DEFAULT_DESCRIPTION })
  assert.deepEqual(rows, [])
})

// ==================================================
// 6. Mixed real hashes and type labels, via both upload and manual paste.
// ==================================================

test('mixed source (upload): type-label rows interleaved with real hash rows only export the real hashes', async () => {
  const csv = ['Sha256', REAL_SHA256, 'Md5', REAL_MD5, 'Sha1', REAL_SHA1].join('\n')
  const uploadResult = await parseUploadedFiles([makeFile('mixed-labels-and-hashes.csv', csv)])
  const indicators = indicatorsFromRawText(uploadResult.rawText)

  const rows = getCrowdStrikeBlockingRows(indicators, { severity: 'high', description: CROWDSTRIKE_DEFAULT_DESCRIPTION })

  assert.deepEqual(rows.map((row) => row.type).sort(), ['md5', 'sha256'])
  assertRowInvariants(rows, [REAL_MD5, REAL_SHA256])
})

test('mixed source (manual paste): type-label lines interleaved with real hash lines only export the real hashes', () => {
  const pastedText = [`Sha256`, REAL_SHA256, `Md5`, REAL_MD5, `Sha1`, REAL_SHA1, `sha256`, `md5`].join('\n')
  const indicators = indicatorsFromRawText(pastedText)

  const rows = getCrowdStrikeBlockingRows(indicators, { severity: 'high', description: CROWDSTRIKE_DEFAULT_DESCRIPTION })

  assert.deepEqual(rows.map((row) => row.type).sort(), ['md5', 'sha256'])
  assertRowInvariants(rows, [REAL_MD5, REAL_SHA256])
})

// ==================================================
// 7. XLSX-equivalent path (shares the same structured/fallback parsing as CSV).
// ==================================================

test('XLSX equivalent: hash-type-name headers with real hash values below them', async () => {
  const buffer = makeXlsxBuffer([
    ['Sheet1', [
      ['Sha256', 'Md5', 'Sha1'],
      [REAL_SHA256, REAL_MD5, REAL_SHA1],
    ]],
  ])
  const uploadResult = await parseUploadedFiles([makeFile('type-headers.xlsx', '', buffer)])
  const indicators = indicatorsFromRawText(uploadResult.rawText)

  const rows = getCrowdStrikeBlockingRows(indicators, { severity: 'high', description: CROWDSTRIKE_DEFAULT_DESCRIPTION })

  assert.deepEqual(rows.map((row) => row.type).sort(), ['md5', 'sha256'])
  assertRowInvariants(rows, [REAL_MD5, REAL_SHA256])
})

// ==================================================
// 8. Existing CrowdStrike rules remain intact through this real pipeline (not just in isolation).
// ==================================================

test('existing rule preserved: SHA1 stays unsupported for CrowdStrike blocking export even as a real, correctly-parsed hash', async () => {
  const csv = ['value', REAL_SHA1].join('\n')
  const uploadResult = await parseUploadedFiles([makeFile('sha1-only.csv', csv)])
  const indicators = indicatorsFromRawText(uploadResult.rawText)

  assert.equal(indicators[0].indicator_type, 'FileSha1')
  assert.equal(indicators[0].valid, true)

  const rows = getCrowdStrikeBlockingRows(indicators, { severity: 'high', description: CROWDSTRIKE_DEFAULT_DESCRIPTION })
  assert.deepEqual(rows, [])
})

test('existing rule preserved: duplicate real hashes across mixed sources are exported exactly once each, values unaffected', async () => {
  const csv = ['Sha256,Md5', `${REAL_SHA256},${REAL_MD5}`, `${REAL_SHA256.toUpperCase()},${REAL_MD5.toUpperCase()}`].join('\n')
  const uploadResult = await parseUploadedFiles([makeFile('duplicates.csv', csv)])
  const indicators = indicatorsFromRawText(uploadResult.rawText)

  const rows = getCrowdStrikeBlockingRows(indicators, { severity: 'high', description: CROWDSTRIKE_DEFAULT_DESCRIPTION })

  assert.equal(rows.length, 2)
  assertRowInvariants(rows, [REAL_MD5, REAL_SHA256])
})
