import assert from 'node:assert/strict'
import test from 'node:test'

import {
  buildSelectedIndicatorCopyPayload,
  DETECTED_EMPTY_MESSAGE,
  getDefaultSelectedIndicatorCopyKeys,
  getCopyFilterKeyForGroupLabel,
  getDetectedIndicators,
  getInitialExpandedGroups,
  getIndicatorDisplayValue,
  getGroupValues,
  getVisibleIndicatorCopyFilters,
  groupDetectedIndicatorsByType,
  INDICATOR_COPY_FILTER_ORDER,
  INDICATOR_DISPLAY_MODE,
  INDICATOR_WORKFLOW_MODE,
  syncExpandedGroups,
  toggleGroupExpanded,
} from './indicatorPresentation.js'

function groupLabels(filters) {
  return filters.map((filterDefinition) => filterDefinition.label)
}

test('main table input includes only valid supported indicators', () => {
  const detected = getDetectedIndicators([
    { original_value: 'https://good.example', refanged_value: 'https://good.example', indicator_type: 'Url', valid: true },
    { original_value: 'freeform text', refanged_value: 'freeform text', indicator_type: null, valid: false, reason: 'unsupported_indicator' },
    { original_value: 'unknown-value', refanged_value: 'unknown-value', indicator_type: 'N/A', valid: true },
  ])

  assert.equal(detected.length, 1)
  assert.equal(detected[0].indicator_type, 'Url')
})

test('no valid IOCs uses the expected empty-state message', () => {
  const detected = getDetectedIndicators([
    { original_value: 'hello world', refanged_value: 'hello world', indicator_type: null, valid: false, reason: 'unsupported_indicator' },
  ])

  assert.equal(detected.length, 0)
  assert.equal(DETECTED_EMPTY_MESSAGE, 'No supported IOCs were detected.')
})

test('detected indicators are grouped by IOC type in display order and preserve original order within each group', () => {
  const grouped = groupDetectedIndicatorsByType([
    { indicator_type: 'FileSha1', refanged_value: 'sha1-A', original_value: 'sha1-A', valid: true },
    { indicator_type: 'IpAddress', refanged_value: '8.8.8.8', original_value: '8.8.8.8', valid: true },
    { indicator_type: 'IpAddress', refanged_value: '2001:db8::1', original_value: '2001:db8::1', valid: true },
    { indicator_type: 'DomainName', refanged_value: 'domain-A', original_value: 'domain-A', valid: true },
    { indicator_type: 'FileSha1', refanged_value: 'sha1-B', original_value: 'sha1-B', valid: true },
    { indicator_type: 'Url', refanged_value: 'url-A', original_value: 'url-A', valid: true },
  ])

  assert.deepEqual(grouped.map((group) => group.label), ['SHA1', 'IPv4', 'IPv6', 'Domains', 'URLs'])
  assert.deepEqual(grouped[0].items.map((item) => item.refanged_value), ['sha1-A', 'sha1-B'])
})

test('default display mode uses refanged values and switching to defanged updates all groups', () => {
  const ioc = { original_value: 'hxxps://example[.]com/path', refanged_value: 'https://example.com/path' }

  assert.equal(getIndicatorDisplayValue(ioc, INDICATOR_DISPLAY_MODE.REFANGED), 'https://example.com/path')
  assert.equal(getIndicatorDisplayValue(ioc, INDICATOR_DISPLAY_MODE.DEFANGED), 'hxxps://example[.]com/path')
})

test('defanged view derives from the already-normalized refanged_value, so it never double-defangs regardless of how the IOC was originally submitted', () => {
  const submittedRaw = { original_value: 'evil.com', refanged_value: 'evil.com' }
  const submittedDefanged = { original_value: 'evil[.]com', refanged_value: 'evil.com' }

  assert.equal(getIndicatorDisplayValue(submittedRaw, INDICATOR_DISPLAY_MODE.DEFANGED), 'evil[.]com')
  assert.equal(getIndicatorDisplayValue(submittedDefanged, INDICATOR_DISPLAY_MODE.DEFANGED), 'evil[.]com')
  // original_value itself must never be mutated by the display layer
  assert.equal(submittedDefanged.original_value, 'evil[.]com')
})

test('defanged view handles raw and already-defanged IPv4 identically', () => {
  const submittedRaw = { original_value: '1.2.3.4', refanged_value: '1.2.3.4' }
  const submittedDefanged = { original_value: '1[.]2[.]3[.]4', refanged_value: '1.2.3.4' }

  assert.equal(getIndicatorDisplayValue(submittedRaw, INDICATOR_DISPLAY_MODE.DEFANGED), '1[.]2[.]3[.]4')
  assert.equal(getIndicatorDisplayValue(submittedDefanged, INDICATOR_DISPLAY_MODE.DEFANGED), '1[.]2[.]3[.]4')
})

test('refanged view still shows the actionable normalized value, unaffected by the defanged toggle', () => {
  const ioc = { original_value: '1[.]2[.]3[.]4', refanged_value: '1.2.3.4' }

  assert.equal(getIndicatorDisplayValue(ioc, INDICATOR_DISPLAY_MODE.REFANGED), '1.2.3.4')
})

test('plain email displays as-is refanged and uses the [@] defang format', () => {
  const ioc = { original_value: 'example@gmail.com', refanged_value: 'example@gmail.com' }

  assert.equal(getIndicatorDisplayValue(ioc, INDICATOR_DISPLAY_MODE.REFANGED), 'example@gmail.com')
  assert.equal(getIndicatorDisplayValue(ioc, INDICATOR_DISPLAY_MODE.DEFANGED), 'example[@]gmail[.]com')
})

test('an email originally wrapped in angle brackets displays using the bracket-free canonical value - brackets are delimiters, not part of the IOC', () => {
  const ioc = { original_value: '<example@gmail.com>', refanged_value: 'example@gmail.com' }

  assert.equal(getIndicatorDisplayValue(ioc, INDICATOR_DISPLAY_MODE.REFANGED), 'example@gmail.com')
  assert.equal(getIndicatorDisplayValue(ioc, INDICATOR_DISPLAY_MODE.DEFANGED), 'example[@]gmail[.]com')
})

test('accordion defaults to all groups collapsed and sync preserves expanded groups', () => {
  const groups = [
    { label: 'MD5', items: [{ original_value: 'a', refanged_value: 'a' }] },
    { label: 'Domains', items: [{ original_value: 'd', refanged_value: 'd' }] },
  ]

  const expanded = getInitialExpandedGroups(groups)
  const toggled = toggleGroupExpanded(expanded, 'Domains')
  const synced = syncExpandedGroups(toggled, [...groups, { label: 'URLs', items: [{ original_value: 'u', refanged_value: 'u' }] }])

  assert.equal(expanded.MD5, false)
  assert.equal(expanded.Domains, false)
  assert.equal(toggled.Domains, true)
  assert.equal(synced.Domains, true)
  assert.equal(synced.URLs, false)
})

test('group value resolution respects display mode', () => {
  const group = {
    label: 'Domains',
    items: [
      { original_value: 'example[.]com', refanged_value: 'example.com' },
      { original_value: 'mail[.]example[.]com', refanged_value: 'mail.example.com' },
    ],
  }

  assert.deepEqual(getGroupValues(group, INDICATOR_DISPLAY_MODE.REFANGED), ['example.com', 'mail.example.com'])
  assert.deepEqual(getGroupValues(group, INDICATOR_DISPLAY_MODE.DEFANGED), ['example[.]com', 'mail[.]example[.]com'])
})

test('copy filters only render detected IOC types and keep the fixed chip order', () => {
  const grouped = [
    { label: 'SHA256', items: [{ original_value: 'sha256', refanged_value: 'sha256' }] },
    { label: 'IPv4', items: [{ original_value: '8.8.8.8', refanged_value: '8.8.8.8' }] },
    { label: 'URLs', items: [{ original_value: 'https://example.com', refanged_value: 'https://example.com' }] },
  ]

  assert.deepEqual(INDICATOR_COPY_FILTER_ORDER.map((filterDefinition) => filterDefinition.label), ['IPv4', 'IPv6', 'Domain', 'URL', 'MD5', 'SHA1', 'SHA256', 'Email'])
  assert.deepEqual(groupLabels(getVisibleIndicatorCopyFilters(grouped)), ['IPv4', 'URL', 'SHA256'])
})

test('URL-only input renders only the URL chip and email-only input renders only the Email chip', () => {
  const urlOnlyGrouped = groupDetectedIndicatorsByType([
    { indicator_type: 'Url', refanged_value: 'https://example.com', original_value: 'hxxps://example[.]com', valid: true },
  ])
  const emailOnlyGrouped = groupDetectedIndicatorsByType([
    { indicator_type: 'SenderEmailAddress', refanged_value: 'user@example.com', original_value: 'user@example.com', valid: true },
  ])

  assert.deepEqual(groupLabels(getVisibleIndicatorCopyFilters(urlOnlyGrouped)), ['URL'])
  assert.deepEqual(groupLabels(getVisibleIndicatorCopyFilters(emailOnlyGrouped)), ['Email'])
})

test('removing an IOC type removes its chip', () => {
  const withSha256 = [
    { label: 'IPv4', items: [{ original_value: '8.8.8.8', refanged_value: '8.8.8.8' }] },
    { label: 'SHA256', items: [{ original_value: 'a', refanged_value: 'a' }] },
  ]
  const withoutSha256 = [
    { label: 'IPv4', items: [{ original_value: '8.8.8.8', refanged_value: '8.8.8.8' }] },
  ]

  assert.deepEqual(groupLabels(getVisibleIndicatorCopyFilters(withSha256)), ['IPv4', 'SHA256'])
  assert.deepEqual(groupLabels(getVisibleIndicatorCopyFilters(withoutSha256)), ['IPv4'])
})

test('Defender defaults select all supported copy types except sender email', () => {
  const visibleFilters = getVisibleIndicatorCopyFilters([
    { label: 'IPv4', items: [{}] },
    { label: 'IPv6', items: [{}] },
    { label: 'Domains', items: [{}] },
    { label: 'URLs', items: [{}] },
    { label: 'MD5', items: [{}] },
    { label: 'SHA1', items: [{}] },
    { label: 'SHA256', items: [{}] },
    { label: 'Sender Email Addresses', items: [{}] },
  ])

  assert.deepEqual(
    getDefaultSelectedIndicatorCopyKeys(INDICATOR_WORKFLOW_MODE.DEFENDER, visibleFilters),
    ['ipv4', 'ipv6', 'domain', 'url', 'md5', 'sha1', 'sha256'],
  )
})

test('CrowdStrike defaults select only IPv4 MD5 and SHA256 from the visible chip set', () => {
  const visibleFilters = getVisibleIndicatorCopyFilters([
    { label: 'IPv4', items: [{}] },
    { label: 'Domains', items: [{}] },
    { label: 'URLs', items: [{}] },
    { label: 'MD5', items: [{}] },
    { label: 'SHA1', items: [{}] },
    { label: 'SHA256', items: [{}] },
    { label: 'Sender Email Addresses', items: [{}] },
  ])

  assert.deepEqual(
    getDefaultSelectedIndicatorCopyKeys(INDICATOR_WORKFLOW_MODE.CROWDSTRIKE, visibleFilters),
    ['ipv4', 'md5', 'sha256'],
  )
})

test('new indicator collections recompute workflow defaults from the newly visible chip set', () => {
  const firstVisibleFilters = getVisibleIndicatorCopyFilters([
    { label: 'IPv4', items: [{}] },
    { label: 'SHA256', items: [{}] },
  ])
  const secondVisibleFilters = getVisibleIndicatorCopyFilters([
    { label: 'Domains', items: [{}] },
    { label: 'URLs', items: [{}] },
    { label: 'Sender Email Addresses', items: [{}] },
  ])

  assert.deepEqual(getDefaultSelectedIndicatorCopyKeys(INDICATOR_WORKFLOW_MODE.DEFENDER, firstVisibleFilters), ['ipv4', 'sha256'])
  assert.deepEqual(getDefaultSelectedIndicatorCopyKeys(INDICATOR_WORKFLOW_MODE.DEFENDER, secondVisibleFilters), ['domain', 'url'])
})

test('selected copy payload includes only selected IOC types and preserves grouped clipboard formatting', () => {
  const groups = [
    { label: 'MD5', items: [{ original_value: 'orig-md5', refanged_value: 'ref-md5' }] },
    { label: 'SHA256', items: [{ original_value: 'orig-sha256', refanged_value: 'ref-sha256' }] },
    {
      label: 'Domains',
      items: [
        { original_value: 'a[.]com', refanged_value: 'a.com' },
        { original_value: 'b[.]com', refanged_value: 'b.com' },
      ],
    },
    { label: 'Sender Email Addresses', items: [{ original_value: 'user@example.com', refanged_value: 'user@example.com' }] },
  ]

  assert.equal(
    buildSelectedIndicatorCopyPayload(groups, INDICATOR_DISPLAY_MODE.REFANGED, ['md5', 'domain']),
    'MD5 (1):\n\nref-md5\n\nDomains (2):\n\na.com\nb.com',
  )
  assert.equal(
    buildSelectedIndicatorCopyPayload(groups, INDICATOR_DISPLAY_MODE.DEFANGED, ['senderEmail']),
    'Sender Email Addresses (1):\n\nuser[@]example[.]com',
  )
})

test('copy payload omits groups with no selected chip or no values', () => {
  const groups = [
    { label: 'URLs', items: [{ original_value: '', refanged_value: '' }] },
    { label: 'SHA256', items: [{ original_value: 'orig-sha256', refanged_value: 'ref-sha256' }] },
  ]

  assert.equal(buildSelectedIndicatorCopyPayload(groups, INDICATOR_DISPLAY_MODE.REFANGED, ['url']), '')
  assert.equal(buildSelectedIndicatorCopyPayload(groups, INDICATOR_DISPLAY_MODE.REFANGED, ['sha256']), 'SHA256 (1):\n\nref-sha256')
})

test('group label to copy filter key mapping is stable for per-type copy actions', () => {
  assert.equal(getCopyFilterKeyForGroupLabel('MD5'), 'md5')
  assert.equal(getCopyFilterKeyForGroupLabel('SHA256'), 'sha256')
  assert.equal(getCopyFilterKeyForGroupLabel('IPv4'), 'ipv4')
  assert.equal(getCopyFilterKeyForGroupLabel('Domains'), 'domain')
  assert.equal(getCopyFilterKeyForGroupLabel('Sender Email Addresses'), 'senderEmail')
  assert.equal(getCopyFilterKeyForGroupLabel('Unknown Group'), null)
})