import { WORKFLOW_MODE } from './workflowMode.js'
import { getDetectedSenderEmailAddresses } from './senderEmailWorkflow.js'
import { getSenderEmailAddressRecommendationText } from './expirationPolicy.js'

function countValidIndicators(indicators) {
  return (indicators || []).filter((indicator) => Boolean(indicator?.valid)).length
}

function countDefenderExportableIndicators(indicators) {
  return (indicators || []).filter((indicator) => {
    if (!indicator?.valid) {
      return false
    }

    return String(indicator?.indicator_type || '').trim().toLowerCase() !== 'senderemailaddress'
  }).length
}

function formatNoticeMessage(emailCount) {
  const detectionSentence = emailCount === 1
    ? '1 sender email indicator was detected. Use the Sender Email KQL sweep query for investigation; sender email blocking is not included in the Defender CSV export.'
    : `${emailCount} sender email indicators were detected. Use the Sender Email KQL sweep query for investigation; sender email blocking is not included in the Defender CSV export.`

  // Advisory only, derived from the centralized Best Practice policy - never hardcoded here, so
  // this can't drift from the retention duration the CSV exports actually use.
  const recommendation = getSenderEmailAddressRecommendationText()

  return recommendation ? `${detectionSentence} ${recommendation}` : detectionSentence
}

export function buildDefenderExportNotice({ workflowMode, indicators } = {}) {
  const normalizedWorkflowMode = String(workflowMode || '').trim().toLowerCase()
  if (normalizedWorkflowMode !== WORKFLOW_MODE.DEFENDER) {
    return null
  }

  const emailCount = getDetectedSenderEmailAddresses(indicators).length
  if (emailCount === 0) {
    return null
  }

  const totalDetected = countValidIndicators(indicators)
  const exportableCount = countDefenderExportableIndicators(indicators)

  return {
    totalDetected,
    exportableCount,
    emailCount,
    message: formatNoticeMessage(emailCount),
    countsText: `Detected indicators: ${totalDetected} · Exportable to Defender: ${exportableCount} · Excluded email addresses: ${emailCount}`,
  }
}