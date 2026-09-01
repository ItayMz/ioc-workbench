export const EXPIRATION_MODE = {
  BEST_PRACTICE: 'best_practice',
  NEVER: 'never',
  EXPIRES_ON_DATE: 'expires_on_date',
}

export const EXPIRATION_MODE_OPTIONS = [
  { value: EXPIRATION_MODE.BEST_PRACTICE, label: 'Best Practice' },
  { value: EXPIRATION_MODE.NEVER, label: 'Never expires' },
  { value: EXPIRATION_MODE.EXPIRES_ON_DATE, label: 'Expires on date' },
]

export const EXPIRATION_EXPORT_BLOCKED_MESSAGE = 'Select a valid future expiration date, or choose Never expires.'

export const BEST_PRACTICE_EXPIRATION_HELPER_TEXT = 'Automatically applies the recommended expiration based on IOC type.'

const DATE_STRING_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/

const MONTH_ABBREVIATIONS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
]

// Parses a native <input type="date"> value (always YYYY-MM-DD) as plain integers -
// deliberately avoids the Date constructor so the selected calendar day can never shift
// because of local-timezone/UTC conversion.
function parseCalendarDateString(dateString) {
  const match = DATE_STRING_PATTERN.exec(String(dateString || ''))
  if (!match) {
    return null
  }

  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])

  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return null
  }

  return { year, month, day }
}

// Formats a Date using its LOCAL getters (not UTC) into a YYYY-MM-DD calendar-date string,
// matching what a native date input produces for the analyst's own local calendar date.
function getLocalCalendarDateString(referenceDate) {
  const year = referenceDate.getFullYear()
  const month = String(referenceDate.getMonth() + 1).padStart(2, '0')
  const day = String(referenceDate.getDate()).padStart(2, '0')

  return `${year}-${month}-${day}`
}

export function getMinimumExpirationDate(referenceDate = new Date()) {
  const tomorrow = new Date(referenceDate.getFullYear(), referenceDate.getMonth(), referenceDate.getDate() + 1)
  return getLocalCalendarDateString(tomorrow)
}

// Adds a number of calendar days to a reference date and returns the result as a YYYY-MM-DD
// calendar-date string, using local Date getters/constructor fields only (never UTC parsing or
// ISO round-tripping) so the calculated calendar day can never shift due to timezone conversion.
// Used by the Best Practice expiration policy to project a retention period forward from the
// export date.
export function getFutureCalendarDateString(daysFromReference, referenceDate = new Date()) {
  const future = new Date(referenceDate.getFullYear(), referenceDate.getMonth(), referenceDate.getDate() + daysFromReference)
  return getLocalCalendarDateString(future)
}

export function isValidExpirationDate(dateString, referenceDate = new Date()) {
  if (!DATE_STRING_PATTERN.test(String(dateString || ''))) {
    return false
  }

  // YYYY-MM-DD strings compare correctly with plain string comparison.
  return String(dateString) >= getMinimumExpirationDate(referenceDate)
}

export function isExpirationConfigValid({ mode, date } = {}, referenceDate = new Date()) {
  if (mode !== EXPIRATION_MODE.EXPIRES_ON_DATE) {
    return true
  }

  return isValidExpirationDate(date, referenceDate)
}

export function getExpirationBlockedTitle(isExpirationValid) {
  return isExpirationValid ? undefined : EXPIRATION_EXPORT_BLOCKED_MESSAGE
}

// The IOC remains active throughout the entire selected calendar date and expires at the end
// of that date. Required format: YYYY-MM-DDTHH:MM:SS.0000000 at a fixed 23:59:59 end-of-day time.
// Returns '' for Never expires (or any unparseable date) - never a literal like "Never"/"null".
export function formatDefenderExpirationTime({ mode, date } = {}) {
  if (mode !== EXPIRATION_MODE.EXPIRES_ON_DATE) {
    return ''
  }

  if (!DATE_STRING_PATTERN.test(String(date || ''))) {
    return ''
  }

  return `${date}T23:59:59.0000000`
}

// The IOC remains active throughout the entire selected calendar date and expires at the end
// of that date. Required format: "DD Mon YY 23:59 UTC" using fixed English month abbreviations -
// never the browser/OS locale, and never a Date object (which could otherwise shift the day via
// timezone conversion).
export function formatCrowdStrikeExpiration({ mode, date } = {}) {
  if (mode !== EXPIRATION_MODE.EXPIRES_ON_DATE) {
    return ''
  }

  const parsed = parseCalendarDateString(date)
  if (!parsed) {
    return ''
  }

  const twoDigitDay = String(parsed.day).padStart(2, '0')
  const monthAbbreviation = MONTH_ABBREVIATIONS[parsed.month - 1]
  const twoDigitYear = String(parsed.year).padStart(4, '0').slice(-2)

  return `${twoDigitDay} ${monthAbbreviation} ${twoDigitYear} 23:59 UTC`
}
