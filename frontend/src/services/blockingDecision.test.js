import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  countExcludedByInfrastructureGuard,
  countOverriddenIncludedIndicators,
  filterIndicatorsForBlockingExport,
  getBlockingOverrideKey,
  getDefaultBlockingInclusion,
  isBlockingOverrideEligible,
  resolveBlockingInclusion,
} from './blockingDecision.js'

function ip(value) {
  return { indicator_type: 'IpAddress', refanged_value: value, original_value: value, valid: true }
}

function domain(value) {
  return { indicator_type: 'DomainName', refanged_value: value, original_value: value, valid: true }
}

const NOT_RECOMMENDED_IP = '185.199.108.153'
const CAUTION_IP = '198.51.100.1'
const UNKNOWN_IP = '203.0.113.5'

const INFRASTRUCTURE = {
  [NOT_RECOMMENDED_IP]: { blocking_assessment: 'not_recommended' },
  [CAUTION_IP]: { blocking_assessment: 'caution' },
  [UNKNOWN_IP]: { blocking_assessment: 'unknown' },
}

test('not_recommended is excluded by default', () => {
  assert.equal(getDefaultBlockingInclusion(INFRASTRUCTURE[NOT_RECOMMENDED_IP]), false)
  assert.equal(resolveBlockingInclusion(ip(NOT_RECOMMENDED_IP), INFRASTRUCTURE, {}), false)
})

test('not_recommended is included once an explicit override is set', () => {
  const key = getBlockingOverrideKey(ip(NOT_RECOMMENDED_IP))
  assert.equal(resolveBlockingInclusion(ip(NOT_RECOMMENDED_IP), INFRASTRUCTURE, { [key]: true }), true)
})

test('caution remains included by default', () => {
  assert.equal(resolveBlockingInclusion(ip(CAUTION_IP), INFRASTRUCTURE, {}), true)
})

test('unknown remains included by default', () => {
  assert.equal(resolveBlockingInclusion(ip(UNKNOWN_IP), INFRASTRUCTURE, {}), true)
})

test('missing/unavailable assessment remains included by default', () => {
  assert.equal(resolveBlockingInclusion(ip('8.8.8.8'), INFRASTRUCTURE, {}), true)
  assert.equal(resolveBlockingInclusion(ip('8.8.8.8'), null, {}), true)
})

test('non-IP indicators remain included by default', () => {
  assert.equal(resolveBlockingInclusion(domain('example.com'), INFRASTRUCTURE, {}), true)
})

test('isBlockingOverrideEligible is true only for not_recommended assessments', () => {
  assert.equal(isBlockingOverrideEligible(INFRASTRUCTURE[NOT_RECOMMENDED_IP]), true)
  assert.equal(isBlockingOverrideEligible(INFRASTRUCTURE[CAUTION_IP]), false)
  assert.equal(isBlockingOverrideEligible(INFRASTRUCTURE[UNKNOWN_IP]), false)
  assert.equal(isBlockingOverrideEligible(null), false)
})

test('filterIndicatorsForBlockingExport excludes flagged IPs and keeps everything else', () => {
  const indicators = [ip(NOT_RECOMMENDED_IP), ip(CAUTION_IP), ip(UNKNOWN_IP), domain('example.com')]
  const filtered = filterIndicatorsForBlockingExport(indicators, INFRASTRUCTURE, {})

  assert.deepEqual(filtered.map((ioc) => ioc.refanged_value), [CAUTION_IP, UNKNOWN_IP, 'example.com'])
})

test('filterIndicatorsForBlockingExport re-includes an explicitly overridden IP', () => {
  const indicators = [ip(NOT_RECOMMENDED_IP), domain('example.com')]
  const key = getBlockingOverrideKey(ip(NOT_RECOMMENDED_IP))
  const filtered = filterIndicatorsForBlockingExport(indicators, INFRASTRUCTURE, { [key]: true })

  assert.deepEqual(filtered.map((ioc) => ioc.refanged_value), [NOT_RECOMMENDED_IP, 'example.com'])
})

test('countExcludedByInfrastructureGuard only counts currently-excluded not_recommended IPs', () => {
  const indicators = [ip(NOT_RECOMMENDED_IP), ip(CAUTION_IP), ip(UNKNOWN_IP)]

  assert.equal(countExcludedByInfrastructureGuard(indicators, INFRASTRUCTURE, {}), 1)

  const key = getBlockingOverrideKey(ip(NOT_RECOMMENDED_IP))
  assert.equal(countExcludedByInfrastructureGuard(indicators, INFRASTRUCTURE, { [key]: true }), 0)
})

test('countOverriddenIncludedIndicators counts only explicitly-overridden not_recommended IPs', () => {
  const indicators = [ip(NOT_RECOMMENDED_IP), ip(CAUTION_IP)]
  const key = getBlockingOverrideKey(ip(NOT_RECOMMENDED_IP))

  assert.equal(countOverriddenIncludedIndicators(indicators, INFRASTRUCTURE, {}), 0)
  assert.equal(countOverriddenIncludedIndicators(indicators, INFRASTRUCTURE, { [key]: true }), 1)
})

test('getBlockingOverrideKey matches the accumulation identity convention (Type::value)', () => {
  assert.equal(getBlockingOverrideKey(ip(NOT_RECOMMENDED_IP)), `IpAddress::${NOT_RECOMMENDED_IP}`)
})
