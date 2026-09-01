export const DEFENDER_CATEGORIES = [
  'Collection',
  'CommandAndControl',
  'CredentialAccess',
  'DefenseEvasion',
  'Discovery',
  'Execution',
  'Exfiltration',
  'Exploit',
  'InitialAccess',
  'LateralMovement',
  'Malware',
  'Persistence',
  'PrivilegeEscalation',
  'Ransomware',
  'SuspiciousActivity',
  'UnwantedSoftware',
]

export const DEFENDER_CATEGORY_LABELS = {
  Collection: 'Collection',
  CommandAndControl: 'Command and Control',
  CredentialAccess: 'Credential Access',
  DefenseEvasion: 'Defense Evasion',
  Discovery: 'Discovery',
  Execution: 'Execution',
  Exfiltration: 'Exfiltration',
  Exploit: 'Exploit',
  InitialAccess: 'Initial Access',
  LateralMovement: 'Lateral Movement',
  Malware: 'Malware',
  Persistence: 'Persistence',
  PrivilegeEscalation: 'Privilege Escalation',
  Ransomware: 'Ransomware',
  SuspiciousActivity: 'Suspicious Activity',
  UnwantedSoftware: 'Unwanted Software',
}

export const DEFENDER_CATEGORY_OPTIONS = DEFENDER_CATEGORIES.map((value) => ({
  value,
  label: DEFENDER_CATEGORY_LABELS[value] || value,
}))

export const DEFAULT_DEFENDER_CATEGORY = 'Malware'

export function getDefenderCategoryLabel(value) {
  return DEFENDER_CATEGORY_LABELS[value] || value
}

export function normalizeDefaultCategory(value) {
  const normalized = String(value || '').trim()
  if (!normalized) {
    return DEFAULT_DEFENDER_CATEGORY
  }

  return DEFENDER_CATEGORIES.includes(normalized)
    ? normalized
    : DEFAULT_DEFENDER_CATEGORY
}

// Free-text category aliases (e.g. from a CSV "category" column, or MITRE-tactic-style input)
// mapped to their canonical DEFENDER_CATEGORIES value. Previously this exact table (and the
// 3-tier lookup below) existed as two separately-maintained copies in uploadParser.js and
// defenderCsv.js - consolidated here so the two can never silently drift apart.
const CATEGORY_ALIASES = {
  collection: 'Collection',
  commandandcontrol: 'CommandAndControl',
  'command and control': 'CommandAndControl',
  c2: 'CommandAndControl',
  credentialaccess: 'CredentialAccess',
  'credential access': 'CredentialAccess',
  defenseevasion: 'DefenseEvasion',
  'defense evasion': 'DefenseEvasion',
  discovery: 'Discovery',
  execution: 'Execution',
  exfiltration: 'Exfiltration',
  exploit: 'Exploit',
  initialaccess: 'InitialAccess',
  'initial access': 'InitialAccess',
  lateralmovement: 'LateralMovement',
  'lateral movement': 'LateralMovement',
  malware: 'Malware',
  persistence: 'Persistence',
  privilegeescalation: 'PrivilegeEscalation',
  'privilege escalation': 'PrivilegeEscalation',
  ransomware: 'Ransomware',
  suspiciousactivity: 'SuspiciousActivity',
  'suspicious activity': 'SuspiciousActivity',
  suspicious: 'SuspiciousActivity',
  unwantedsoftware: 'UnwantedSoftware',
  'unwanted software': 'UnwantedSoftware',
}

// Resolves a free-text category string to its canonical category value, tolerating case,
// underscores/hyphens-as-spaces, and extra whitespace. Returns null when nothing matches -
// callers decide their own fallback (uploadParser.js treats "no match" as "no detected
// category"; defenderCsv.js falls back to the Malware default).
export function resolveCategoryAlias(rawValue) {
  const normalized = String(rawValue || '').trim().toLowerCase()
  if (!normalized) {
    return null
  }

  if (CATEGORY_ALIASES[normalized]) {
    return CATEGORY_ALIASES[normalized]
  }

  const compact = normalized.replace(/[_-]/g, ' ').replace(/\s+/g, ' ').trim()
  if (CATEGORY_ALIASES[compact]) {
    return CATEGORY_ALIASES[compact]
  }

  const collapsed = compact.replace(/\s+/g, '')
  if (CATEGORY_ALIASES[collapsed]) {
    return CATEGORY_ALIASES[collapsed]
  }

  return null
}
