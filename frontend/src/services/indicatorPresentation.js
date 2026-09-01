import { defangValue } from './defang.js'

export const DETECTED_EMPTY_MESSAGE = 'No supported IOCs were detected.'
export const INDICATOR_COPY_ERROR_MESSAGE = 'Unable to copy indicators. Please try again.'
export const INDICATOR_DISPLAY_MODE = {
  REFANGED: 'refanged',
  DEFANGED: 'defanged',
}

export const INDICATOR_WORKFLOW_MODE = {
  DEFENDER: 'defender',
  CROWDSTRIKE: 'crowdstrike',
}

export const INDICATOR_COPY_FILTER_ORDER = [
  { key: 'ipv4', label: 'IPv4', groupLabel: 'IPv4' },
  { key: 'ipv6', label: 'IPv6', groupLabel: 'IPv6' },
  { key: 'domain', label: 'Domain', groupLabel: 'Domains' },
  { key: 'url', label: 'URL', groupLabel: 'URLs' },
  { key: 'md5', label: 'MD5', groupLabel: 'MD5' },
  { key: 'sha1', label: 'SHA1', groupLabel: 'SHA1' },
  { key: 'sha256', label: 'SHA256', groupLabel: 'SHA256' },
  { key: 'senderEmail', label: 'Email', groupLabel: 'Sender Email Addresses' },
]

const DEFAULT_SELECTED_COPY_FILTER_KEYS = {
  [INDICATOR_WORKFLOW_MODE.DEFENDER]: new Set(['ipv4', 'ipv6', 'domain', 'url', 'md5', 'sha1', 'sha256']),
  [INDICATOR_WORKFLOW_MODE.CROWDSTRIKE]: new Set(['ipv4', 'md5', 'sha256']),
}

const COPY_FILTER_KEY_BY_GROUP_LABEL = new Map(
  INDICATOR_COPY_FILTER_ORDER.map((filterDefinition) => [filterDefinition.groupLabel, filterDefinition.key]),
)

export function getCopyFilterKeyForGroupLabel(groupLabel) {
  return COPY_FILTER_KEY_BY_GROUP_LABEL.get(String(groupLabel || '')) || null
}

// Shared with the "Sender Email Addresses" group definition below so the type-matching rules
// used to group indicators and the ones used to mark an individual SenderEmailAddress row can
// never drift apart from each other.
const SENDER_EMAIL_ADDRESS_TYPES = ['senderemailaddress', 'sender_email_address', 'email', 'senderemail']

const GROUP_DEFINITIONS = [
  { label: 'MD5', types: ['filemd5', 'md5'] },
  { label: 'SHA1', types: ['filesha1', 'sha1'] },
  { label: 'SHA256', types: ['filesha256', 'sha256'] },
  { label: 'IPv4', types: ['ipv4'] },
  { label: 'IPv6', types: ['ipv6'] },
  { label: 'Domains', types: ['domainname', 'domain', 'domains'] },
  { label: 'URLs', types: ['url', 'urls'] },
  {
    label: 'Sender Email Addresses',
    types: SENDER_EMAIL_ADDRESS_TYPES,
  },
]

function normalizeIndicatorType(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
}

export function isSenderEmailAddressIndicator(ioc) {
  return SENDER_EMAIL_ADDRESS_TYPES.includes(normalizeIndicatorType(ioc?.indicator_type))
}

function normalizeCopyFilterKey(value) {
  return String(value || '').trim()
}

function normalizeWorkflowMode(value) {
  const normalized = String(value || '').trim().toLowerCase()
  return Object.values(INDICATOR_WORKFLOW_MODE).includes(normalized)
    ? normalized
    : INDICATOR_WORKFLOW_MODE.DEFENDER
}

function hasKnownType(ioc) {
  const type = String(ioc?.indicator_type || '').trim()
  if (!type) {
    return false
  }

  const lowered = type.toLowerCase()
  return lowered !== 'n/a' && lowered !== 'unknown'
}

export function getDetectedIndicators(indicators) {
  const detected = []

  for (const ioc of indicators || []) {
    const isDetected = Boolean(ioc?.valid) && hasKnownType(ioc)

    if (isDetected) {
      detected.push(ioc)
    }
  }

  return detected
}

export function getIndicatorDisplayValue(ioc, mode) {
  if (mode === INDICATOR_DISPLAY_MODE.DEFANGED) {
    return defangValue(ioc?.refanged_value || ioc?.original_value || '')
  }

  return ioc?.refanged_value || ioc?.original_value || ''
}

export function getGroupValues(group, mode) {
  return (group?.items || []).map((ioc) => getIndicatorDisplayValue(ioc, mode))
}

export function getInitialExpandedGroups(groups) {
  const expandedGroups = {}

  for (const group of groups || []) {
    expandedGroups[group.label] = false
  }

  return expandedGroups
}

export function syncExpandedGroups(currentExpandedGroups, groups) {
  const synced = {}

  for (const group of groups || []) {
    if (Object.hasOwn(currentExpandedGroups || {}, group.label)) {
      synced[group.label] = Boolean(currentExpandedGroups[group.label])
      continue
    }

    synced[group.label] = false
  }

  return synced
}

export function toggleGroupExpanded(expandedGroups, groupLabel) {
  return {
    ...expandedGroups,
    [groupLabel]: !expandedGroups?.[groupLabel],
  }
}

export function getVisibleIndicatorCopyFilters(groups) {
  const visibleGroupLabels = new Set((groups || []).map((group) => group.label))

  return INDICATOR_COPY_FILTER_ORDER.filter((filterDefinition) => visibleGroupLabels.has(filterDefinition.groupLabel))
}

export function getDefaultSelectedIndicatorCopyKeys(workflowMode, visibleCopyFilters) {
  const normalizedWorkflowMode = normalizeWorkflowMode(workflowMode)
  const visibleKeys = new Set((visibleCopyFilters || []).map((filterDefinition) => normalizeCopyFilterKey(filterDefinition.key)))
  const defaultKeys = DEFAULT_SELECTED_COPY_FILTER_KEYS[normalizedWorkflowMode]

  return INDICATOR_COPY_FILTER_ORDER
    .map((filterDefinition) => filterDefinition.key)
    .filter((key) => defaultKeys.has(key) && visibleKeys.has(key))
}

export function buildSelectedIndicatorCopyPayload(groups, mode, selectedCopyFilterKeys) {
  const selectedKeys = new Set((selectedCopyFilterKeys || []).map((key) => normalizeCopyFilterKey(key)))
  const groupBlocks = []

  for (const group of groups || []) {
    const copyFilterKey = COPY_FILTER_KEY_BY_GROUP_LABEL.get(group.label)
    if (!copyFilterKey || !selectedKeys.has(copyFilterKey)) {
      continue
    }

    const values = getGroupValues(group, mode).filter(Boolean)
    if (!values.length) {
      continue
    }

    groupBlocks.push(`${group.label} (${values.length}):\n\n${values.join('\n')}`)
  }

  return groupBlocks.join('\n\n')
}

export function groupDetectedIndicatorsByType(detectedIndicators) {
  const groups = GROUP_DEFINITIONS.map((definition) => ({
    label: definition.label,
    items: [],
  }))

  for (const ioc of detectedIndicators || []) {
    const normalizedType = normalizeIndicatorType(ioc?.indicator_type)
    let groupIndex = GROUP_DEFINITIONS.findIndex((definition) => definition.types.includes(normalizedType))

    if (groupIndex === -1 && (normalizedType === 'ipaddress' || normalizedType === 'ip')) {
      const indicatorValue = getIndicatorDisplayValue(ioc, INDICATOR_DISPLAY_MODE.REFANGED)
      groupIndex = indicatorValue.includes(':') ? 4 : 3
    }

    if (groupIndex >= 0) {
      groups[groupIndex].items.push(ioc)
    }
  }

  return groups.filter((group) => group.items.length > 0)
}

