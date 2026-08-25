import assert from 'node:assert/strict'
import test from 'node:test'

import {
  findFlaggedIndicatorGroupLabel,
  getInfrastructureAssessment,
  shouldShowInfrastructureWarning,
} from './infrastructureGuard.js'

const NOT_RECOMMENDED_ASSESSMENT = {
  ip: '185.199.108.153',
  provider: 'GitHub',
  service: 'GitHub Pages',
  infrastructure_type: 'shared_hosting',
  confidence: 'high',
  blocking_assessment: 'not_recommended',
  reason: 'Shared GitHub Pages infrastructure.',
  source: 'GitHub Meta API',
  source_reference: 'https://api.github.com/meta',
  matched_prefix: '185.199.108.153/32',
  data_timestamp: '2026-08-25T00:00:00Z',
}

const UNKNOWN_ASSESSMENT = {
  ip: '203.0.113.77',
  provider: null,
  service: null,
  infrastructure_type: 'unknown',
  confidence: null,
  blocking_assessment: 'unknown',
  reason: null,
  source: null,
  source_reference: null,
  matched_prefix: null,
  data_timestamp: '2026-08-25T00:00:00Z',
}

test('getInfrastructureAssessment looks up by normalized IP value', () => {
  const infrastructure = { '185.199.108.153': NOT_RECOMMENDED_ASSESSMENT }
  const ioc = { indicator_type: 'IpAddress', refanged_value: '185.199.108.153', valid: true }

  assert.deepEqual(getInfrastructureAssessment(ioc, infrastructure), NOT_RECOMMENDED_ASSESSMENT)
})

test('getInfrastructureAssessment returns null when no entry exists', () => {
  assert.equal(getInfrastructureAssessment({ refanged_value: '203.0.113.77' }, {}), null)
  assert.equal(getInfrastructureAssessment({ refanged_value: '203.0.113.77' }, null), null)
  assert.equal(getInfrastructureAssessment(null, { '203.0.113.77': UNKNOWN_ASSESSMENT }), null)
})

test('shouldShowInfrastructureWarning is true only for not_recommended assessments', () => {
  assert.equal(shouldShowInfrastructureWarning(NOT_RECOMMENDED_ASSESSMENT), true)
  assert.equal(shouldShowInfrastructureWarning(UNKNOWN_ASSESSMENT), false)
  assert.equal(shouldShowInfrastructureWarning(null), false)
  assert.equal(shouldShowInfrastructureWarning(undefined), false)
})

test('findFlaggedIndicatorGroupLabel returns the label of the first group containing a flagged IP', () => {
  const infrastructure = { '185.199.108.153': NOT_RECOMMENDED_ASSESSMENT, '203.0.113.77': UNKNOWN_ASSESSMENT }
  const groupedIndicators = [
    { label: 'Domain', items: [{ indicator_type: 'DomainName', refanged_value: 'example.com' }] },
    {
      label: 'IPv4',
      items: [
        { indicator_type: 'IpAddress', refanged_value: '203.0.113.77' },
        { indicator_type: 'IpAddress', refanged_value: '185.199.108.153' },
      ],
    },
  ]

  assert.equal(findFlaggedIndicatorGroupLabel(groupedIndicators, infrastructure), 'IPv4')
})

test('findFlaggedIndicatorGroupLabel returns null when no group has a flagged IP', () => {
  const infrastructure = { '203.0.113.77': UNKNOWN_ASSESSMENT }
  const groupedIndicators = [
    { label: 'IPv4', items: [{ indicator_type: 'IpAddress', refanged_value: '203.0.113.77' }] },
  ]

  assert.equal(findFlaggedIndicatorGroupLabel(groupedIndicators, infrastructure), null)
  assert.equal(findFlaggedIndicatorGroupLabel([], infrastructure), null)
  assert.equal(findFlaggedIndicatorGroupLabel(null, infrastructure), null)
})
