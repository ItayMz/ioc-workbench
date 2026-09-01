import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'

import { compareExportRowsByTypeThenValue } from './exportRowSorting.js'

test('primary key: type ordering is alphabetical', () => {
  assert.ok(compareExportRowsByTypeThenValue('DomainName', 'a', 'FileMd5', 'a') < 0)
  assert.ok(compareExportRowsByTypeThenValue('FileMd5', 'a', 'DomainName', 'a') > 0)
  assert.equal(compareExportRowsByTypeThenValue('IpAddress', 'a', 'IpAddress', 'a'), 0)
})

test('secondary key: value ordering is alphabetical within the same type', () => {
  assert.ok(compareExportRowsByTypeThenValue('IpAddress', 'a.example', 'IpAddress', 'b.example') < 0)
  assert.ok(compareExportRowsByTypeThenValue('IpAddress', 'b.example', 'IpAddress', 'a.example') > 0)
})

test('exact worked example: DomainName, FileMd5, FileSha1, FileSha256, IpAddress, Url', () => {
  const types = ['IpAddress', 'FileSha256', 'Url', 'DomainName', 'FileSha1', 'FileMd5']
  const sorted = [...types].sort((left, right) => compareExportRowsByTypeThenValue(left, '', right, ''))

  assert.deepEqual(sorted, ['DomainName', 'FileMd5', 'FileSha1', 'FileSha256', 'IpAddress', 'Url'])
})

test('comparison is case-insensitive so type/value casing does not affect grouping', () => {
  assert.equal(compareExportRowsByTypeThenValue('ipaddress', 'a', 'IpAddress', 'a'), 0)
  assert.equal(compareExportRowsByTypeThenValue('Evil.example', 'x', 'evil.EXAMPLE', 'x'), 0)
})

test('comparator never calls localeCompare - uses plain ordinal string comparison for determinism across machines', () => {
  const source = readFileSync(new URL('./exportRowSorting.js', import.meta.url), 'utf8')

  assert.equal(source.includes('.localeCompare('), false)
  assert.equal(source.includes('Intl.Collator'), false)
})

test('sorting a mixed sequence groups every occurrence of the same type contiguously', () => {
  const rows = [
    { type: 'FileSha256', value: 'c' },
    { type: 'DomainName', value: 'b' },
    { type: 'FileSha256', value: 'a' },
    { type: 'IpAddress', value: '203.0.113.20' },
    { type: 'DomainName', value: 'a' },
    { type: 'FileSha256', value: 'b' },
  ]

  rows.sort((left, right) => compareExportRowsByTypeThenValue(left.type, left.value, right.type, right.value))

  assert.deepEqual(rows.map((row) => row.type), [
    'DomainName', 'DomainName',
    'FileSha256', 'FileSha256', 'FileSha256',
    'IpAddress',
  ])
  assert.deepEqual(rows.map((row) => row.value), ['a', 'b', 'a', 'b', 'c', '203.0.113.20'])
})

test('sorting is stable and deterministic: sorting the same logical set twice produces identical ordering', () => {
  const buildRows = () => [
    { type: 'FileSha256', value: 'hash-c' },
    { type: 'DomainName', value: 'evil-b.example' },
    { type: 'FileSha256', value: 'hash-a' },
    { type: 'IpAddress', value: '203.0.113.20' },
    { type: 'DomainName', value: 'evil-a.example' },
    { type: 'FileSha256', value: 'hash-b' },
    { type: 'IpAddress', value: '198.51.100.5' },
  ]

  const first = buildRows().sort((left, right) => compareExportRowsByTypeThenValue(left.type, left.value, right.type, right.value))
  const second = buildRows().sort((left, right) => compareExportRowsByTypeThenValue(left.type, left.value, right.type, right.value))

  assert.deepEqual(first, second)
})
