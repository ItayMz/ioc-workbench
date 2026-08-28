import { parseUploadedFiles, resolveCampaignName } from './uploadParser.js'

const API_BASE_URL = (import.meta.env && import.meta.env.VITE_API_BASE_URL) || 'http://localhost:8000'

// Bounds how long a hung connection can block the UI before it is treated as a
// connectivity failure and routed into the existing backend health recovery flow.
const HEALTH_CHECK_TIMEOUT_MS = 8000
const REQUEST_TIMEOUT_MS = 30000

async function parseJsonResponse(response) {
  let payload = null

  try {
    payload = await response.json()
  } catch {
    payload = null
  }

  if (!response.ok) {
    const detail = payload?.detail || 'Request failed. Check backend logs for details.'
    throw new Error(typeof detail === 'string' ? detail : JSON.stringify(detail))
  }

  return payload
}

export async function parseIocs(rawText, lookbackDays, campaignName = null) {
  const resolvedCampaignName = resolveCampaignName(campaignName, null)

  const response = await fetch(`${API_BASE_URL}/parse`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      raw_text: rawText,
      lookbackDays,
      campaignName: resolvedCampaignName,
    }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  })

  return parseJsonResponse(response)
}

export async function checkBackendHealth() {
  const response = await fetch(`${API_BASE_URL}/`, {
    method: 'GET',
    signal: AbortSignal.timeout(HEALTH_CHECK_TIMEOUT_MS),
  })

  const payload = await parseJsonResponse(response)
  return payload?.status === 'ok'
}

export async function parseIocsWithMetadata({ rawText, lookbackDays, campaignName = null, defaultCategory = null, iocMetadata = null }) {
  const resolvedCampaignName = resolveCampaignName(campaignName, null)

  const response = await fetch(`${API_BASE_URL}/parse`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      raw_text: rawText,
      lookbackDays,
      campaignName: resolvedCampaignName,
      defaultCategory,
      iocMetadata,
    }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  })

  return parseJsonResponse(response)
}

export async function uploadFiles(files, lookbackDays, manualCampaignName = null, defaultCategory = null) {
  const parsedUploads = await parseUploadedFiles(files)
  const manualOverrideCampaignName = resolveCampaignName(manualCampaignName, null)
  const effectiveCampaignName = resolveCampaignName(
    manualCampaignName,
    parsedUploads.summary.detectedCampaignName,
  )

  const requestPayload = {
    rawText: parsedUploads.rawText,
    lookbackDays,
    campaignName: manualOverrideCampaignName,
    defaultCategory,
    iocMetadata: parsedUploads.iocMetadata,
  }

  const data = await parseIocsWithMetadata(requestPayload)

  return {
    data,
    iocMetadata: parsedUploads.iocMetadata,
    requestPayload,
    summary: {
      ...parsedUploads.summary,
      effectiveCampaignName,
    },
  }
}

