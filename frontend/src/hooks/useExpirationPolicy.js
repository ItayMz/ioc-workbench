import { useState } from 'react'
import {
  EXPIRATION_MODE,
  formatCrowdStrikeExpiration,
  formatDefenderExpirationTime,
  isExpirationConfigValid,
} from '../services/exportExpiration.js'
import {
  formatCrowdStrikeBestPracticeExpiration,
  formatDefenderBestPracticeExpirationTime,
} from '../services/expirationPolicy.js'

// Owns the single shared Expiration selection (mode + date) used by BOTH the Defender and
// CrowdStrike export settings (see App.jsx's exact wiring of these into ControlPanel), and
// derives everything downstream from it: validity, and a per-row expiration resolver for each
// platform's CSV builder.
//
// Best Practice mode resolves a per-row expiration from each indicator's own IOC type (see
// expirationPolicy.js); Never expires / Expires on date apply the same single value to every
// exported row via the existing platform-specific formatters (exportExpiration.js) - unchanged.
export function useExpirationPolicy() {
  const [expirationMode, setExpirationMode] = useState(EXPIRATION_MODE.BEST_PRACTICE)
  const [expirationDate, setExpirationDate] = useState('')

  const isExpirationValid = isExpirationConfigValid({ mode: expirationMode, date: expirationDate })

  const resolveDefenderExpirationTime = expirationMode === EXPIRATION_MODE.BEST_PRACTICE
    ? (indicator) => formatDefenderBestPracticeExpirationTime(indicator.indicator_type)
    : formatDefenderExpirationTime({ mode: expirationMode, date: expirationDate })

  const resolveCrowdStrikeExpiration = expirationMode === EXPIRATION_MODE.BEST_PRACTICE
    ? (type) => formatCrowdStrikeBestPracticeExpiration(type)
    : formatCrowdStrikeExpiration({ mode: expirationMode, date: expirationDate })

  return {
    expirationMode,
    expirationDate,
    setExpirationMode,
    setExpirationDate,
    isExpirationValid,
    resolveDefenderExpirationTime,
    resolveCrowdStrikeExpiration,
  }
}
