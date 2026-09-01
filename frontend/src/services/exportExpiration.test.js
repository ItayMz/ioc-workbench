import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

import {
  EXPIRATION_EXPORT_BLOCKED_MESSAGE,
  EXPIRATION_MODE,
  EXPIRATION_MODE_OPTIONS,
  formatCrowdStrikeExpiration,
  formatDefenderExpirationTime,
  getExpirationBlockedTitle,
  getFutureCalendarDateString,
  getMinimumExpirationDate,
  isExpirationConfigValid,
  isValidExpirationDate,
} from './exportExpiration.js'

test('EXPIRATION_MODE and EXPIRATION_MODE_OPTIONS expose exactly Best Practice, Never expires, and Expires on date, with Best Practice listed first', () => {
  assert.deepEqual(EXPIRATION_MODE, { BEST_PRACTICE: 'best_practice', NEVER: 'never', EXPIRES_ON_DATE: 'expires_on_date' })
  assert.deepEqual(EXPIRATION_MODE_OPTIONS, [
    { value: 'best_practice', label: 'Best Practice' },
    { value: 'never', label: 'Never expires' },
    { value: 'expires_on_date', label: 'Expires on date' },
  ])
})

test('isExpirationConfigValid: Best Practice is always valid regardless of any stored date', () => {
  const referenceDate = new Date(2026, 10, 29, 10, 0, 0)

  assert.equal(isExpirationConfigValid({ mode: EXPIRATION_MODE.BEST_PRACTICE, date: '' }, referenceDate), true)
  assert.equal(isExpirationConfigValid({ mode: EXPIRATION_MODE.BEST_PRACTICE, date: '2020-01-01' }, referenceDate), true)
})

test('formatDefenderExpirationTime and formatCrowdStrikeExpiration: Best Practice mode produces an empty string (Best Practice never calls these with a raw mode/date pair)', () => {
  assert.equal(formatDefenderExpirationTime({ mode: EXPIRATION_MODE.BEST_PRACTICE, date: '' }), '')
  assert.equal(formatCrowdStrikeExpiration({ mode: EXPIRATION_MODE.BEST_PRACTICE, date: '' }), '')
})

test('getMinimumExpirationDate returns tomorrow using the LOCAL calendar date, not UTC', () => {
  // A reference date deep inside a day (not midnight) to make any accidental UTC/local
  // conversion bug visible - if this shifted via UTC it could land on a different day.
  const referenceDate = new Date(2026, 10, 29, 23, 30, 0) // 2026-11-29 23:30 local time
  assert.equal(getMinimumExpirationDate(referenceDate), '2026-11-30')

  const midMonthReference = new Date(2027, 0, 5, 8, 15, 0) // 2027-01-05 local time
  assert.equal(getMinimumExpirationDate(midMonthReference), '2027-01-06')

  // Year rollover.
  const newYearsEveReference = new Date(2026, 11, 31, 12, 0, 0)
  assert.equal(getMinimumExpirationDate(newYearsEveReference), '2027-01-01')
})

test('isValidExpirationDate: past and today are invalid, tomorrow and later are valid', () => {
  const referenceDate = new Date(2026, 10, 29, 10, 0, 0) // "today" = 2026-11-29

  assert.equal(isValidExpirationDate('2026-11-28', referenceDate), false) // yesterday
  assert.equal(isValidExpirationDate('2026-11-29', referenceDate), false) // today
  assert.equal(isValidExpirationDate('2026-11-30', referenceDate), true) // tomorrow
  assert.equal(isValidExpirationDate('2028-05-29', referenceDate), true) // far future
})

test('isValidExpirationDate rejects malformed or missing input', () => {
  const referenceDate = new Date(2026, 10, 29, 10, 0, 0)

  assert.equal(isValidExpirationDate('', referenceDate), false)
  assert.equal(isValidExpirationDate(null, referenceDate), false)
  assert.equal(isValidExpirationDate(undefined, referenceDate), false)
  assert.equal(isValidExpirationDate('not-a-date', referenceDate), false)
  assert.equal(isValidExpirationDate('11/30/2026', referenceDate), false)
})

test('isExpirationConfigValid: Never expires is always valid regardless of any stored date', () => {
  const referenceDate = new Date(2026, 10, 29, 10, 0, 0)

  assert.equal(isExpirationConfigValid({ mode: EXPIRATION_MODE.NEVER, date: '' }, referenceDate), true)
  assert.equal(isExpirationConfigValid({ mode: EXPIRATION_MODE.NEVER, date: '2020-01-01' }, referenceDate), true)
  assert.equal(isExpirationConfigValid({ mode: EXPIRATION_MODE.NEVER, date: '2028-05-29' }, referenceDate), true)
})

test('isExpirationConfigValid: Expires on date requires a valid future date', () => {
  const referenceDate = new Date(2026, 10, 29, 10, 0, 0)

  assert.equal(isExpirationConfigValid({ mode: EXPIRATION_MODE.EXPIRES_ON_DATE, date: '' }, referenceDate), false)
  assert.equal(isExpirationConfigValid({ mode: EXPIRATION_MODE.EXPIRES_ON_DATE, date: '2026-11-29' }, referenceDate), false)
  assert.equal(isExpirationConfigValid({ mode: EXPIRATION_MODE.EXPIRES_ON_DATE, date: '2026-11-30' }, referenceDate), true)
})

test('getExpirationBlockedTitle returns the exact blocked message only when invalid', () => {
  assert.equal(getExpirationBlockedTitle(true), undefined)
  assert.equal(getExpirationBlockedTitle(false), EXPIRATION_EXPORT_BLOCKED_MESSAGE)
  assert.equal(EXPIRATION_EXPORT_BLOCKED_MESSAGE, 'Select a valid future expiration date, or choose Never expires.')
})

test('formatDefenderExpirationTime: Never expires produces an empty string, never a literal placeholder', () => {
  assert.equal(formatDefenderExpirationTime({ mode: EXPIRATION_MODE.NEVER, date: '' }), '')
  assert.equal(formatDefenderExpirationTime({ mode: EXPIRATION_MODE.NEVER, date: '2028-05-29' }), '')
  assert.equal(formatDefenderExpirationTime(), '')
  assert.equal(formatDefenderExpirationTime({}), '')
})

test('formatDefenderExpirationTime: Expires on date produces YYYY-MM-DDTHH:MM:SS.0000000 at a fixed end-of-day 23:59:59', () => {
  assert.equal(
    formatDefenderExpirationTime({ mode: EXPIRATION_MODE.EXPIRES_ON_DATE, date: '2028-05-29' }),
    '2028-05-29T23:59:59.0000000',
  )
  assert.equal(
    formatDefenderExpirationTime({ mode: EXPIRATION_MODE.EXPIRES_ON_DATE, date: '2027-01-05' }),
    '2027-01-05T23:59:59.0000000',
  )
  assert.equal(
    formatDefenderExpirationTime({ mode: EXPIRATION_MODE.EXPIRES_ON_DATE, date: '2026-11-29' }),
    '2026-11-29T23:59:59.0000000',
  )
  assert.equal(
    formatDefenderExpirationTime({ mode: EXPIRATION_MODE.EXPIRES_ON_DATE, date: '2026-09-30' }),
    '2026-09-30T23:59:59.0000000',
  )
  assert.equal(
    formatDefenderExpirationTime({ mode: EXPIRATION_MODE.EXPIRES_ON_DATE, date: '2030-11-29' }),
    '2030-11-29T23:59:59.0000000',
  )
})

test('formatDefenderExpirationTime never shifts the selected calendar day (no Date object involved)', () => {
  // A day that is especially sensitive to UTC-minus/UTC-plus timezone bugs.
  assert.equal(
    formatDefenderExpirationTime({ mode: EXPIRATION_MODE.EXPIRES_ON_DATE, date: '2028-05-29' }).startsWith('2028-05-29T'),
    true,
  )
  assert.equal(
    formatDefenderExpirationTime({ mode: EXPIRATION_MODE.EXPIRES_ON_DATE, date: '2028-05-29' }).includes('2028-05-28'),
    false,
  )
  assert.equal(
    formatDefenderExpirationTime({ mode: EXPIRATION_MODE.EXPIRES_ON_DATE, date: '2028-05-29' }).includes('2028-05-30'),
    false,
  )
})

test('formatCrowdStrikeExpiration: Never expires produces an empty string, never a literal placeholder', () => {
  assert.equal(formatCrowdStrikeExpiration({ mode: EXPIRATION_MODE.NEVER, date: '' }), '')
  assert.equal(formatCrowdStrikeExpiration({ mode: EXPIRATION_MODE.NEVER, date: '2026-11-29' }), '')
  assert.equal(formatCrowdStrikeExpiration(), '')
  assert.equal(formatCrowdStrikeExpiration({}), '')
})

test('formatCrowdStrikeExpiration: Expires on date produces "DD Mon YY 23:59 UTC" (end-of-day) with fixed English month abbreviations', () => {
  assert.equal(
    formatCrowdStrikeExpiration({ mode: EXPIRATION_MODE.EXPIRES_ON_DATE, date: '2026-11-29' }),
    '29 Nov 26 23:59 UTC',
  )
  assert.equal(
    formatCrowdStrikeExpiration({ mode: EXPIRATION_MODE.EXPIRES_ON_DATE, date: '2027-01-05' }),
    '05 Jan 27 23:59 UTC',
  )
  assert.equal(
    formatCrowdStrikeExpiration({ mode: EXPIRATION_MODE.EXPIRES_ON_DATE, date: '2028-05-29' }),
    '29 May 28 23:59 UTC',
  )
  assert.equal(
    formatCrowdStrikeExpiration({ mode: EXPIRATION_MODE.EXPIRES_ON_DATE, date: '2026-09-30' }),
    '30 Sep 26 23:59 UTC',
  )
  assert.equal(
    formatCrowdStrikeExpiration({ mode: EXPIRATION_MODE.EXPIRES_ON_DATE, date: '2030-11-29' }),
    '29 Nov 30 23:59 UTC',
  )
})

test('formatCrowdStrikeExpiration: every month abbreviation is a deterministic, fixed English lookup', () => {
  const expectedByMonth = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

  expectedByMonth.forEach((abbreviation, index) => {
    const month = String(index + 1).padStart(2, '0')
    const result = formatCrowdStrikeExpiration({ mode: EXPIRATION_MODE.EXPIRES_ON_DATE, date: `2027-${month}-15` })
    assert.equal(result, `15 ${abbreviation} 27 23:59 UTC`)
  })
})

test('formatCrowdStrikeExpiration: underlying value never contains quote characters', () => {
  const result = formatCrowdStrikeExpiration({ mode: EXPIRATION_MODE.EXPIRES_ON_DATE, date: '2026-11-29' })

  assert.equal(result.includes('"'), false)
  assert.equal(result.includes("'"), false)
  assert.equal(result, '29 Nov 26 23:59 UTC')
})

test('formatCrowdStrikeExpiration: no comma, no seconds, no +00:00 offset - literal "UTC" suffix only', () => {
  const result = formatCrowdStrikeExpiration({ mode: EXPIRATION_MODE.EXPIRES_ON_DATE, date: '2026-11-29' })

  assert.equal(result.includes(','), false)
  assert.equal(/\d{2}:\d{2}:\d{2}/.test(result), false)
  assert.equal(result.includes('+00:00'), false)
  assert.equal(result.endsWith('UTC'), true)
})

test('formatCrowdStrikeExpiration never shifts the selected calendar day (no Date object involved)', () => {
  const result = formatCrowdStrikeExpiration({ mode: EXPIRATION_MODE.EXPIRES_ON_DATE, date: '2026-11-29' })

  assert.equal(result.startsWith('29 Nov'), true)
  assert.equal(result.startsWith('28 Nov'), false)
  assert.equal(result.startsWith('30 Nov'), false)
})

test('getFutureCalendarDateString adds calendar days using local Date fields, with correct month/year rollover', () => {
  const referenceDate = new Date(2026, 8, 1, 23, 30, 0) // 2026-09-01 23:30 local time

  assert.equal(getFutureCalendarDateString(90, referenceDate), '2026-11-30')
  assert.equal(getFutureCalendarDateString(365, referenceDate), '2027-09-01')
  assert.equal(getFutureCalendarDateString(30, referenceDate), '2026-10-01')
  assert.equal(getFutureCalendarDateString(0, referenceDate), '2026-09-01')
})

test('getFutureCalendarDateString never shifts the calendar day via UTC/timezone conversion', () => {
  const lateNightReference = new Date(2026, 8, 1, 23, 59, 59)
  assert.equal(getFutureCalendarDateString(90, lateNightReference), '2026-11-30')

  const source = readFileSync(new URL('./exportExpiration.js', import.meta.url), 'utf8')
  const functionStart = source.indexOf('export function getFutureCalendarDateString')
  const functionEnd = source.indexOf('}', functionStart)
  const functionBody = source.slice(functionStart, functionEnd)
  assert.equal(functionBody.includes('toISOString'), false)
  assert.equal(functionBody.includes('Intl.'), false)
  assert.equal(functionBody.includes('getUTC'), false)
})

test('formatting functions never use Date, Intl, or other locale/timezone-dependent APIs', () => {
  const source = readFileSync(new URL('./exportExpiration.js', import.meta.url), 'utf8')
  const formatterSection = source.slice(
    source.indexOf('export function formatDefenderExpirationTime'),
    source.length,
  )

  assert.equal(formatterSection.includes('new Date('), false)
  assert.equal(formatterSection.includes('Intl.'), false)
  assert.equal(formatterSection.includes('toLocaleDateString'), false)
  assert.equal(formatterSection.includes('toISOString'), false)
})
