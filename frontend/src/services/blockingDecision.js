import { getIndicatorKey } from './accumulation.js'
import { getInfrastructureAssessment } from './infrastructureGuard.js'

// Blocking Decision is a separate concept from InfrastructureAssessment: the assessment is
// enrichment truth from the backend, this layer is a session-scoped analyst decision on top of it.

export function getBlockingOverrideKey(ioc) {
  return getIndicatorKey(ioc)
}

export function isBlockingOverrideEligible(assessment) {
  return Boolean(assessment) && assessment.blocking_assessment === 'not_recommended'
}

export function getDefaultBlockingInclusion(assessment) {
  return !isBlockingOverrideEligible(assessment)
}

export function resolveBlockingInclusion(ioc, infrastructure, overrides = {}) {
  const assessment = getInfrastructureAssessment(ioc, infrastructure)
  if (getDefaultBlockingInclusion(assessment)) {
    return true
  }

  const key = getBlockingOverrideKey(ioc)
  return Boolean(key && overrides[key])
}

export function filterIndicatorsForBlockingExport(indicators, infrastructure, overrides = {}) {
  return (indicators || []).filter((ioc) => resolveBlockingInclusion(ioc, infrastructure, overrides))
}

export function countExcludedByInfrastructureGuard(indicators, infrastructure, overrides = {}) {
  let count = 0

  for (const ioc of indicators || []) {
    const assessment = getInfrastructureAssessment(ioc, infrastructure)
    if (isBlockingOverrideEligible(assessment) && !resolveBlockingInclusion(ioc, infrastructure, overrides)) {
      count += 1
    }
  }

  return count
}

export function countOverriddenIncludedIndicators(indicators, infrastructure, overrides = {}) {
  let count = 0

  for (const ioc of indicators || []) {
    const assessment = getInfrastructureAssessment(ioc, infrastructure)
    if (isBlockingOverrideEligible(assessment) && resolveBlockingInclusion(ioc, infrastructure, overrides)) {
      count += 1
    }
  }

  return count
}
