import {
  EXPIRATION_MODE,
  formatCrowdStrikeExpiration,
  formatDefenderExpirationTime,
  getFutureCalendarDateString,
} from './exportExpiration.js'

// The organization's documented IOC blocking Best Practice: calendar-day retention by IOC type,
// counted from the export date. `null` means the type never expires (file hashes don't go stale).
//
// Scoped to IOC Workbench's actual classification vocabulary only (see IndicatorType in
// backend/app/enums/indicator_type.py and classifyType() in accumulation.js): Url, DomainName,
// IpAddress, FileMd5, FileSha1, FileSha256, SenderEmailAddress. The documented policy also names
// Email Domain and File Name, but IOC Workbench does not currently classify or export either one -
// they are deliberately omitted rather than added as inert/speculative entries.
export const BEST_PRACTICE_RETENTION_DAYS_BY_TYPE = {
  // IPv4 / IPv6 / IP Address - IOC Workbench classifies both address families as "IpAddress".
  ipaddress: 90,
  ipv4: 90,
  ipv6: 90,
  // Domain - "DomainName" is the classified type; "domain" is CrowdStrike's internal bucket key.
  domainname: 90,
  domain: 90,
  url: 365,
  // Hashes never expire.
  filemd5: null,
  md5: null,
  filesha1: null,
  sha1: null,
  filesha256: null,
  sha256: null,
  // A real IOC Workbench classification. Defender's buildDefenderCsv currently excludes
  // SenderEmailAddress rows from export (pre-existing, out of scope here) - this entry keeps the
  // policy correct for whichever export path does emit the type.
  senderemailaddress: 365,
}

function normalizeIndicatorTypeKey(indicatorType) {
  return String(indicatorType || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '')
}

// Returns the Best Practice retention period for an IOC type, in calendar days, or `null` if the
// type never expires. Returns `null` (not a default) for a type the policy table doesn't name.
export function getBestPracticeRetentionDays(indicatorType) {
  const key = normalizeIndicatorTypeKey(indicatorType)
  if (!Object.prototype.hasOwnProperty.call(BEST_PRACTICE_RETENTION_DAYS_BY_TYPE, key)) {
    return null
  }

  return BEST_PRACTICE_RETENTION_DAYS_BY_TYPE[key]
}

// Calculates the Best Practice expiration calendar date (YYYY-MM-DD) for one IOC type, or `null`
// for a type with no expiration. Kept separate from platform formatting so the calendar-day math
// and the end-of-day/platform-specific string format can be reasoned about independently.
export function getBestPracticeExpirationDate(indicatorType, referenceDate = new Date()) {
  const retentionDays = getBestPracticeRetentionDays(indicatorType)
  if (retentionDays === null || retentionDays === undefined) {
    return null
  }

  return getFutureCalendarDateString(retentionDays, referenceDate)
}

// Reuses the existing Defender end-of-day formatter (formatDefenderExpirationTime) by feeding it
// the Best-Practice-calculated date through the same EXPIRES_ON_DATE code path a manual selection
// would use - so end-of-day semantics and the ExpirationTime format stay identical either way.
export function formatDefenderBestPracticeExpirationTime(indicatorType, referenceDate = new Date()) {
  const date = getBestPracticeExpirationDate(indicatorType, referenceDate)
  if (!date) {
    return ''
  }

  return formatDefenderExpirationTime({ mode: EXPIRATION_MODE.EXPIRES_ON_DATE, date })
}

// Reuses the existing CrowdStrike expiration formatter (formatCrowdStrikeExpiration) the same way.
export function formatCrowdStrikeBestPracticeExpiration(indicatorType, referenceDate = new Date()) {
  const date = getBestPracticeExpirationDate(indicatorType, referenceDate)
  if (!date) {
    return ''
  }

  return formatCrowdStrikeExpiration({ mode: EXPIRATION_MODE.EXPIRES_ON_DATE, date })
}

// Turns a raw retention-day count into the short label shown in the Best Practice info tooltip
// (ControlPanel). Display-only - never used for date math, so it can round 365 days to "1 year"
// without affecting the calendar-day calculations above.
function formatBestPracticeRetentionLabel(days) {
  if (days === null || days === undefined) {
    return 'Never expires'
  }

  if (days === 365) {
    return '1 year'
  }

  return `${days} days`
}

// Rows for the Best Practice info tooltip's IOC type -> retention table. Text is derived from
// BEST_PRACTICE_RETENTION_DAYS_BY_TYPE (via getBestPracticeRetentionDays), the same source of
// truth the exporters read, so the tooltip can never drift from actual export behavior.
export const BEST_PRACTICE_SUMMARY_ROWS = [
  { label: 'IP Address', indicatorType: 'IpAddress' },
  { label: 'Domain', indicatorType: 'DomainName' },
  { label: 'URL', indicatorType: 'Url' },
  { label: 'Hash (MD5/SHA1/SHA256)', indicatorType: 'FileSha256' },
  { label: 'Sender Email Address', indicatorType: 'SenderEmailAddress' },
].map(({ label, indicatorType }) => ({
  label,
  indicatorType,
  text: formatBestPracticeRetentionLabel(getBestPracticeRetentionDays(indicatorType)),
}))

// Concise Best Practice recommendation sentence for a detected SenderEmailAddress IOC, appended to
// the existing email-detection advisory messages (see defenderExportNotice.js and
// additionalInvestigationGuidance.js) regardless of workflow. Derived from
// BEST_PRACTICE_RETENTION_DAYS_BY_TYPE (the same source of truth the exports use) so the stated
// duration can never silently drift from policy. This is advisory only - it never reads or writes
// expirationMode/expirationDate and never affects export/CSV behavior.
export function getSenderEmailAddressRecommendationText() {
  const retentionDays = getBestPracticeRetentionDays('SenderEmailAddress')
  if (!retentionDays) {
    return null
  }

  return `Best Practice: block the sender email address for ${retentionDays} days.`
}
