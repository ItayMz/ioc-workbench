import assert from 'node:assert/strict'
import test from 'node:test'

import { escapeCsvField } from './csvEncoding.js'

test('leaves plain values unchanged', () => {
  assert.equal(escapeCsvField('evil.example.com'), 'evil.example.com')
  assert.equal(escapeCsvField('8.8.8.8'), '8.8.8.8')
  assert.equal(escapeCsvField(''), '')
})

test('quotes and doubles embedded quotes', () => {
  assert.equal(escapeCsvField('say "hi"'), '"say ""hi"""')
})

test('quotes a value containing a comma', () => {
  assert.equal(escapeCsvField('a,b'), '"a,b"')
})

test('quotes a value containing a newline or carriage return', () => {
  assert.equal(escapeCsvField('line1\nline2'), '"line1\nline2"')
  assert.equal(escapeCsvField('line1\rline2'), '"line1\rline2"')
})

test('treats null/undefined as an empty field', () => {
  assert.equal(escapeCsvField(null), '')
  assert.equal(escapeCsvField(undefined), '')
})

test('coerces non-string values to strings before checking for special characters', () => {
  assert.equal(escapeCsvField(42), '42')
  assert.equal(escapeCsvField(true), 'true')
})
