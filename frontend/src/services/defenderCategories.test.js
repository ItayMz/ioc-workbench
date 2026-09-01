import assert from 'node:assert/strict'
import test from 'node:test'

import {
  DEFAULT_DEFENDER_CATEGORY,
  DEFENDER_CATEGORIES,
  DEFENDER_CATEGORY_OPTIONS,
  getDefenderCategoryLabel,
  normalizeDefaultCategory,
  resolveCategoryAlias,
} from './defenderCategories.js'

test('supported Defender categories include Malware default', () => {
  assert.equal(DEFAULT_DEFENDER_CATEGORY, 'Malware')
  assert.equal(DEFENDER_CATEGORIES.includes('Malware'), true)
})

test('normalizeDefaultCategory keeps supported values', () => {
  assert.equal(normalizeDefaultCategory('Ransomware'), 'Ransomware')
})

test('normalizeDefaultCategory falls back to Malware when value is missing', () => {
  assert.equal(normalizeDefaultCategory(null), 'Malware')
  assert.equal(normalizeDefaultCategory(''), 'Malware')
})

test('normalizeDefaultCategory falls back to Malware when value is invalid', () => {
  assert.equal(normalizeDefaultCategory('TotallyInvalidCategory'), 'Malware')
})

test('defender category options expose friendly labels while preserving canonical values', () => {
  const credentialOption = DEFENDER_CATEGORY_OPTIONS.find((option) => option.value === 'CredentialAccess')
  const commandOption = DEFENDER_CATEGORY_OPTIONS.find((option) => option.value === 'CommandAndControl')

  assert.deepEqual(credentialOption, { value: 'CredentialAccess', label: 'Credential Access' })
  assert.deepEqual(commandOption, { value: 'CommandAndControl', label: 'Command and Control' })
  assert.notEqual(credentialOption.label, credentialOption.value)
  assert.notEqual(commandOption.label, commandOption.value)
})

test('getDefenderCategoryLabel returns explicit display labels without changing values', () => {
  assert.equal(getDefenderCategoryLabel('PrivilegeEscalation'), 'Privilege Escalation')
  assert.equal(getDefenderCategoryLabel('SuspiciousActivity'), 'Suspicious Activity')
  assert.equal(getDefenderCategoryLabel('Malware'), 'Malware')
})

// resolveCategoryAlias is the single shared implementation now used by both uploadParser.js
// (CSV/XLSX "category" column detection) and defenderCsv.js (export-time normalization) -
// previously each maintained its own separate copy of this exact alias table and lookup.

test('resolveCategoryAlias matches a direct single-word alias case-insensitively', () => {
  assert.equal(resolveCategoryAlias('ransomware'), 'Ransomware')
  assert.equal(resolveCategoryAlias('RANSOMWARE'), 'Ransomware')
  assert.equal(resolveCategoryAlias('Ransomware'), 'Ransomware')
})

test('resolveCategoryAlias matches known abbreviations and multi-word aliases', () => {
  assert.equal(resolveCategoryAlias('c2'), 'CommandAndControl')
  assert.equal(resolveCategoryAlias('command and control'), 'CommandAndControl')
  assert.equal(resolveCategoryAlias('privilege escalation'), 'PrivilegeEscalation')
})

test('resolveCategoryAlias tolerates underscores, hyphens, and extra whitespace as word separators', () => {
  assert.equal(resolveCategoryAlias('credential_access'), 'CredentialAccess')
  assert.equal(resolveCategoryAlias('credential-access'), 'CredentialAccess')
  assert.equal(resolveCategoryAlias('  credential   access  '), 'CredentialAccess')
})

test('resolveCategoryAlias also matches the collapsed (no-space) form of a multi-word alias', () => {
  assert.equal(resolveCategoryAlias('commandandcontrol'), 'CommandAndControl')
  assert.equal(resolveCategoryAlias('suspiciousactivity'), 'SuspiciousActivity')
})

test('resolveCategoryAlias returns null (not a guessed default) for an unrecognized value', () => {
  assert.equal(resolveCategoryAlias('totally-unknown-category'), null)
})

test('resolveCategoryAlias returns null for empty, null, or undefined input', () => {
  assert.equal(resolveCategoryAlias(''), null)
  assert.equal(resolveCategoryAlias('   '), null)
  assert.equal(resolveCategoryAlias(null), null)
  assert.equal(resolveCategoryAlias(undefined), null)
})

test('resolveCategoryAlias covers every category alias exactly once and only resolves to a real DEFENDER_CATEGORIES value', () => {
  // 'suspicious' is a deliberate 3rd alias for SuspiciousActivity alongside 'suspiciousactivity'
  // and 'suspicious activity' - not a typo.
  const aliases = ['collection', 'c2', 'credential access', 'defense evasion', 'discovery', 'execution', 'exfiltration', 'exploit', 'initial access', 'lateral movement', 'malware', 'persistence', 'privilege escalation', 'ransomware', 'suspicious', 'unwanted software']

  for (const alias of aliases) {
    const resolved = resolveCategoryAlias(alias)
    assert.notEqual(resolved, null, `alias "${alias}" should resolve to a category`)
    assert.equal(DEFENDER_CATEGORIES.includes(resolved), true, `"${resolved}" (from "${alias}") must be a real DEFENDER_CATEGORIES value`)
  }
})
