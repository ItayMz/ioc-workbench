import assert from 'node:assert/strict'
import test from 'node:test'

import { defangValue } from './defang.js'

test('defangs a plain domain', () => {
  assert.equal(defangValue('evil.com'), 'evil[.]com')
})

test('defangs a plain IPv4 address', () => {
  assert.equal(defangValue('1.2.3.4'), '1[.]2[.]3[.]4')
})

test('defangs http and https URLs consistently', () => {
  assert.equal(defangValue('https://evil.com/path'), 'hxxps://evil[.]com/path')
  assert.equal(defangValue('http://evil.com/path'), 'hxxp://evil[.]com/path')
})

test('defangs the @ in an email address', () => {
  assert.equal(defangValue('user@example.com'), 'user[at]example[.]com')
})

test('file hashes have no dots or @ so they remain unchanged', () => {
  const md5 = 'd41d8cd98f00b204e9800998ecf8427e'
  assert.equal(defangValue(md5), md5)
})

test('empty/null input returns an empty string', () => {
  assert.equal(defangValue(''), '')
  assert.equal(defangValue(null), '')
  assert.equal(defangValue(undefined), '')
})
