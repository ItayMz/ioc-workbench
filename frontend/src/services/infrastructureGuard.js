export function getInfrastructureAssessment(ioc, infrastructure) {
  if (!ioc || !infrastructure) {
    return null
  }

  const key = String(ioc.refanged_value || ioc.original_value || '').trim()
  if (!key) {
    return null
  }

  return infrastructure[key] || null
}

export function shouldShowInfrastructureWarning(assessment) {
  return Boolean(assessment) && assessment.blocking_assessment === 'not_recommended'
}
