import { useCallback, useEffect, useRef, useState } from 'react'
import AboutDialog from './components/AboutDialog'
import AdditionalInvestigationCard from './components/AdditionalInvestigationCard'
import AppFooter from './components/AppFooter'
import ControlPanel from './components/ControlPanel'
import CrowdStrikeResults from './components/CrowdStrikeResults'
import ErrorBanner from './components/ErrorBanner'
import ExportSuccessBanner from './components/ExportSuccessBanner'
import FloatingExportBar from './components/FloatingExportBar'
import IndicatorResults from './components/IndicatorResults'
import InfrastructureWarningBanner from './components/InfrastructureWarningBanner'
import KqlCards from './components/KqlCards'
import LoadingSpinner from './components/LoadingSpinner'
import AnalystPlaybook from './components/AnalystPlaybook'
import SummaryCards from './components/SummaryCards'
import ThemedSelect from './components/ThemedSelect'
import ToastMessage from './components/ToastMessage'
import {
  BACKEND_CONNECTION_STATES,
  getBackendStatusContent,
  isBackendConnected,
  runRequestWithSingleHealthRecovery,
  shouldShowBackendRefreshAction,
  shouldShowBackendSpinner,
  shouldDisableBackendActions,
  waitForBackendAvailability,
} from './services/backendHealth.js'
import {
  checkBackendHealth,
  parseIocsWithMetadata,
} from './services/iocApi'
import { parseUploadedFiles } from './services/uploadParser.js'
import { DEFAULT_DEFENDER_CATEGORY, normalizeDefaultCategory } from './services/defenderCategories.js'
import { downloadDefenderCsv } from './services/defenderCsv.js'
import { getInitialRawText, resolveExportRequest } from './services/exportState'
import {
  applyLookbackRefreshResult,
  buildLookbackRefreshPayload,
  DEFAULT_LOOKBACK_DAYS,
  LOOKBACK_REFRESH_FAILURE_MESSAGE,
  shouldAttemptLookbackRefresh,
} from './services/lookbackRefresh.js'
import { getDetectedIndicators } from './services/indicatorPresentation.js'
import { getVisibleKqlCards } from './services/kqlCardsPresentation.js'
import {
  buildAdditionalInvestigationMessage,
} from './services/additionalInvestigationGuidance.js'
import {
  getWorkflowPresentation,
  WORKFLOW_MODE,
} from './services/workflowMode.js'
import { buildDefenderExportNotice } from './services/defenderExportNotice.js'
import {
  CROWDSTRIKE_DEFAULT_SEVERITY,
  exportCrowdStrikeBlockingCsv,
  getCrowdStrikeBlockingEligibleCount,
  normalizeCrowdStrikeSeverity,
} from './services/crowdstrikeBlockingExport.js'
import { exportQradarCsv, getQradarEligibleCount } from './services/qradarExport.js'
import {
  countExcludedByInfrastructureGuard,
  countOverriddenIncludedIndicators,
  filterIndicatorsForBlockingExport,
  getBlockingOverrideKey,
} from './services/blockingDecision.js'
import {
  buildAnalystPlaybook,
  shouldShowAnalystPlaybook,
} from './services/playbookBuilder.js'
import {
  EXPIRATION_EXPORT_BLOCKED_MESSAGE,
  EXPIRATION_MODE,
  formatCrowdStrikeExpiration,
  formatDefenderExpirationTime,
  getExpirationBlockedTitle,
  isExpirationConfigValid,
} from './services/exportExpiration.js'
import {
  INACTIVITY_TIMEOUT_MS,
  SESSION_ACTIVITY_EVENT_NAMES,
  SESSION_IDLE_MESSAGE,
  SESSION_IDLE_TITLE,
} from './services/sessionIdle.js'
import './styles/theme.css'
import './styles/app.css'

const TOAST_HIDE_MS = 2200
const EXPORT_BANNER_HIDE_MS = 6500
const EXPORT_BANNER_FADE_MS = 220
const WORKFLOW_TRANSITION_MS = 210
const TOTAL_UPLOAD_SIZE_LIMIT_BYTES = 25 * 1024 * 1024

function hasFilesInDataTransfer(dataTransfer) {
  if (!dataTransfer) {
    return false
  }

  if (dataTransfer.files && dataTransfer.files.length > 0) {
    return true
  }

  return Array.from(dataTransfer.types || []).includes('Files')
}

function getValidDetectedCount(parseData) {
  if (typeof parseData?.valid_count === 'number') {
    return parseData.valid_count
  }

  if (typeof parseData?.summary?.valid === 'number') {
    return parseData.summary.valid
  }

  if (typeof parseData?.summary?.valid_count === 'number') {
    return parseData.summary.valid_count
  }

  return (parseData?.indicators || []).filter((indicator) => indicator?.valid).length
}

function getInitialCrowdStrikeDescription() {
  const now = new Date()
  const day = now.getDate()
  const month = now.getMonth() + 1
  const year = String(now.getFullYear()).slice(-2)

  return `מזהים ${day}.${month}.${year}`
}

function App() {
  const [activeLoadingMessage, setActiveLoadingMessage] = useState('')
  const [activeLoadingAction, setActiveLoadingAction] = useState(null)
  const [rawText, setRawText] = useState(getInitialRawText())
  const [lookbackDays, setLookbackDays] = useState(DEFAULT_LOOKBACK_DAYS)
  const [parseResult, setParseResult] = useState(null)
  const [errorMessage, setErrorMessage] = useState('')
  const [campaignName, setCampaignName] = useState('')
  const [defaultCategory, setDefaultCategory] = useState(DEFAULT_DEFENDER_CATEGORY)
  const [detectedCampaignName, setDetectedCampaignName] = useState(null)
  const [queuedFiles, setQueuedFiles] = useState([])
  const [sessionManualRawText, setSessionManualRawText] = useState('')
  const [iocMetadata, setIocMetadata] = useState([])
  const [lastSuccessfulParsePayload, setLastSuccessfulParsePayload] = useState(null)
  const [lastSuccessfulParseResult, setLastSuccessfulParseResult] = useState(null)
  const [clearVersion, setClearVersion] = useState(0)
  const [backendConnectionState, setBackendConnectionState] = useState(BACKEND_CONNECTION_STATES.CHECKING)
  const [showConnectedBanner, setShowConnectedBanner] = useState(false)
  const [isLookbackRefreshing, setIsLookbackRefreshing] = useState(false)
  const [workflowMode, setWorkflowMode] = useState(WORKFLOW_MODE.DEFENDER)
  const [crowdStrikeSeverity, setCrowdStrikeSeverity] = useState(CROWDSTRIKE_DEFAULT_SEVERITY)
  const [crowdStrikeDescription, setCrowdStrikeDescription] = useState(() => getInitialCrowdStrikeDescription())
  const [includeDomainsInCrowdStrikeExport, setIncludeDomainsInCrowdStrikeExport] = useState(false)
  const [toast, setToast] = useState(null)
  const [exportSuccessBanner, setExportSuccessBanner] = useState(null)
  const [isExportBannerClosing, setIsExportBannerClosing] = useState(false)
  const [displayedWorkflowMode, setDisplayedWorkflowMode] = useState(WORKFLOW_MODE.DEFENDER)
  const [workflowTransitionPhase, setWorkflowTransitionPhase] = useState('in')
  const [aboutOpen, setAboutOpen] = useState(false)
  const [isGlobalFileDragActive, setIsGlobalFileDragActive] = useState(false)
  const [isControlPanelVisible, setIsControlPanelVisible] = useState(true)
  const [blockingOverrides, setBlockingOverrides] = useState({})
  const [defenderExpirationMode, setDefenderExpirationMode] = useState(EXPIRATION_MODE.NEVER)
  const [defenderExpirationDate, setDefenderExpirationDate] = useState('')
  const [crowdStrikeExpirationMode, setCrowdStrikeExpirationMode] = useState(EXPIRATION_MODE.NEVER)
  const [crowdStrikeExpirationDate, setCrowdStrikeExpirationDate] = useState('')
  const [isSessionIdle, setIsSessionIdle] = useState(false)
  const isMountedRef = useRef(true)
  const idleTimerRef = useRef(null)
  const connectedHideTimerRef = useRef(null)
  const lookbackRefreshInFlightRef = useRef(false)
  const toastHideTimerRef = useRef(null)
  const exportBannerHideTimerRef = useRef(null)
  const exportBannerFadeTimerRef = useRef(null)
  const workflowTransitionTimerRef = useRef(null)
  const openFilePickerRef = useRef(null)
  const globalFileDragDepthRef = useRef(0)
  const controlPanelRef = useRef(null)
  const scrollToFlaggedInfrastructureRef = useRef(null)

  const isProcessing = activeLoadingAction === 'processing'
  const isUploading = activeLoadingAction === 'uploading'
  const isDefenderExporting = activeLoadingAction === 'defender-export'
  const isProcessingInputs = isProcessing || isUploading

  const exportState = resolveExportRequest({
    lastSuccessfulParsePayload,
    lastSuccessfulParseResult,
  })

  const isDefenderExpirationValid = isExpirationConfigValid({ mode: defenderExpirationMode, date: defenderExpirationDate })
  const isCrowdStrikeExpirationValid = isExpirationConfigValid({ mode: crowdStrikeExpirationMode, date: crowdStrikeExpirationDate })

  const backendActionsDisabled = shouldDisableBackendActions(backendConnectionState, isProcessingInputs)
  const backendStatusContent = getBackendStatusContent(backendConnectionState)
  const showBackendStatusSpinner = shouldShowBackendSpinner(backendConnectionState)
  const showBackendRefreshAction = shouldShowBackendRefreshAction(backendConnectionState)
  const detectedIndicators = getDetectedIndicators(parseResult?.indicators)
  const showIndicatorResults = Boolean(parseResult) && detectedIndicators.length > 0 && !isProcessingInputs
  const crowdStrikeCampaignName = campaignName || detectedCampaignName || ''
  const blockingEligibleIndicators = filterIndicatorsForBlockingExport(
    parseResult?.indicators,
    parseResult?.infrastructure,
    blockingOverrides,
  )
  const crowdStrikeBlockingEligibleCount = getCrowdStrikeBlockingEligibleCount(blockingEligibleIndicators, {
    includeDomains: includeDomainsInCrowdStrikeExport,
  })
  const qradarEligibleCount = getQradarEligibleCount(blockingEligibleIndicators)
  const crowdStrikeExportDisabled = isDefenderExporting || crowdStrikeBlockingEligibleCount === 0 || !isCrowdStrikeExpirationValid
  const qradarExportDisabled = isDefenderExporting || qradarEligibleCount === 0
  const crowdStrikeExportTitle = !isDefenderExporting && crowdStrikeBlockingEligibleCount === 0
    ? 'No blockable IOCs detected.'
    : (!isDefenderExporting && crowdStrikeBlockingEligibleCount > 0 ? getExpirationBlockedTitle(isCrowdStrikeExpirationValid) : undefined)
  const qradarExportTitle = !isDefenderExporting && qradarEligibleCount === 0 ? 'No IPv4 indicators are available for QRadar export.' : undefined
  const validDetectedCount = getValidDetectedCount(parseResult)
  const queryCount = parseResult?.kqlQueries?.length || 0
  const hasVisibleKqlCards = getVisibleKqlCards(parseResult?.kqlQueries).length > 0
  const showAnalystPlaybook = shouldShowAnalystPlaybook(parseResult?.indicators)
  const flaggedInfrastructureCount = Object.values(parseResult?.infrastructure || {}).filter(
    (assessment) => assessment?.blocking_assessment === 'not_recommended',
  ).length
  const overriddenIncludedCount = countOverriddenIncludedIndicators(
    parseResult?.indicators,
    parseResult?.infrastructure,
    blockingOverrides,
  )
  const showInfrastructureWarningBanner = flaggedInfrastructureCount > 0 && !isProcessingInputs
  const displayedWorkflowPresentation = getWorkflowPresentation(displayedWorkflowMode)
  const additionalInvestigationMessage = displayedWorkflowPresentation.isCrowdStrike
    ? buildAdditionalInvestigationMessage(parseResult?.indicators)
    : null
  const defenderExportNotice = buildDefenderExportNotice({
    workflowMode: displayedWorkflowPresentation.mode,
    indicators: parseResult?.indicators,
  })
  const playbook = buildAnalystPlaybook({
    workflowMode: displayedWorkflowPresentation.mode,
    indicators: parseResult?.indicators,
    generatedOutputs: {
      advancedHuntingKql: Boolean(parseResult?.kqlQueries?.length),
      defenderIocCsv: getValidDetectedCount(parseResult) > 0,
      crowdStrikeAdvancedEventSearchQuery: getValidDetectedCount(parseResult) > 0,
      crowdStrikeBlockingCsv: getValidDetectedCount(parseResult) > 0,
      qradarCsv: qradarEligibleCount > 0,
    },
  })

  const onBackendStateChange = useCallback((nextState) => {
    if (!isMountedRef.current) {
      return
    }

    setBackendConnectionState(nextState)

    if (nextState === BACKEND_CONNECTION_STATES.CONNECTED) {
      setShowConnectedBanner(true)

      if (connectedHideTimerRef.current) {
        clearTimeout(connectedHideTimerRef.current)
      }

      connectedHideTimerRef.current = setTimeout(() => {
        if (isMountedRef.current) {
          setShowConnectedBanner(false)
        }
      }, 2200)

      return
    }

    setShowConnectedBanner(true)
  }, [])

  const runHealthCheck = useCallback(() => waitForBackendAvailability({
    checkBackendHealth,
    onStateChange: onBackendStateChange,
  }), [onBackendStateChange])

  const showSuccessToast = (message) => {
    if (toastHideTimerRef.current) {
      clearTimeout(toastHideTimerRef.current)
    }

    setToast({ tone: 'success', message })
    toastHideTimerRef.current = setTimeout(() => {
      setToast(null)
    }, TOAST_HIDE_MS)
  }

  const showExportSuccessBanner = ({ title, count, countLabel, filename, excludedCount = 0 }) => {
    if (exportBannerHideTimerRef.current) {
      clearTimeout(exportBannerHideTimerRef.current)
    }
    if (exportBannerFadeTimerRef.current) {
      clearTimeout(exportBannerFadeTimerRef.current)
    }

    const excludedSuffix = excludedCount > 0
      ? ` • ${excludedCount} shared-infrastructure IP${excludedCount === 1 ? '' : 's'} excluded`
      : ''

    setIsExportBannerClosing(false)
    setExportSuccessBanner({
      title,
      details: `${count} ${countLabel} • ${filename}${excludedSuffix}`,
    })

    exportBannerHideTimerRef.current = setTimeout(() => {
      setIsExportBannerClosing(true)
      exportBannerFadeTimerRef.current = setTimeout(() => {
        setExportSuccessBanner(null)
        setIsExportBannerClosing(false)
      }, EXPORT_BANNER_FADE_MS)
    }, EXPORT_BANNER_HIDE_MS)
  }

  const dismissExportSuccessBanner = () => {
    if (!exportSuccessBanner) {
      return
    }

    if (exportBannerHideTimerRef.current) {
      clearTimeout(exportBannerHideTimerRef.current)
    }
    if (exportBannerFadeTimerRef.current) {
      clearTimeout(exportBannerFadeTimerRef.current)
    }

    setIsExportBannerClosing(true)
    exportBannerFadeTimerRef.current = setTimeout(() => {
      setExportSuccessBanner(null)
      setIsExportBannerClosing(false)
    }, EXPORT_BANNER_FADE_MS)
  }

  useEffect(() => {
    isMountedRef.current = true
    runHealthCheck()

    return () => {
      isMountedRef.current = false
      if (connectedHideTimerRef.current) {
        clearTimeout(connectedHideTimerRef.current)
      }
      if (toastHideTimerRef.current) {
        clearTimeout(toastHideTimerRef.current)
      }
      if (exportBannerHideTimerRef.current) {
        clearTimeout(exportBannerHideTimerRef.current)
      }
      if (exportBannerFadeTimerRef.current) {
        clearTimeout(exportBannerFadeTimerRef.current)
      }
      if (workflowTransitionTimerRef.current) {
        clearTimeout(workflowTransitionTimerRef.current)
      }
    }
  }, [runHealthCheck])

  useEffect(() => {
    if (workflowMode === displayedWorkflowMode) {
      return
    }

    setWorkflowTransitionPhase('out')
    if (workflowTransitionTimerRef.current) {
      clearTimeout(workflowTransitionTimerRef.current)
    }

    workflowTransitionTimerRef.current = setTimeout(() => {
      setDisplayedWorkflowMode(workflowMode)
      setWorkflowTransitionPhase('in')
    }, WORKFLOW_TRANSITION_MS)
  }, [workflowMode, displayedWorkflowMode])

  const buildCombinedPayload = useCallback(({ nextManualRawText, nextQueuedFiles }) => {
    const combinedRawText = [nextManualRawText, ...nextQueuedFiles.map((fileEntry) => fileEntry.rawText)]
      .map((value) => String(value || '').trim())
      .filter(Boolean)
      .join('\n')

    const combinedMetadata = nextQueuedFiles.flatMap((fileEntry) => fileEntry.iocMetadata || [])

    return {
      rawText: combinedRawText,
      lookbackDays,
      campaignName: campaignName || null,
      defaultCategory: normalizeDefaultCategory(defaultCategory),
      iocMetadata: combinedMetadata.length ? combinedMetadata : null,
    }
  }, [lookbackDays, campaignName, defaultCategory])

  const handleProcess = useCallback(async () => {
    if (!isBackendConnected(backendConnectionState)) {
      setErrorMessage('Backend is currently unavailable. Please try again shortly.')
      return
    }

    setActiveLoadingAction('processing')
    setActiveLoadingMessage('Parsing indicators...')
    setErrorMessage('')
    setExportSuccessBanner(null)
    setIsExportBannerClosing(false)

    try {
      const nextManualRawText = [sessionManualRawText, rawText]
        .map((value) => String(value || '').trim())
        .filter(Boolean)
        .join('\n')
      const nextPayload = buildCombinedPayload({
        nextManualRawText,
        nextQueuedFiles: queuedFiles,
      })

      const nextResult = await runRequestWithSingleHealthRecovery(
        () => parseIocsWithMetadata(nextPayload),
        {
          checkBackendHealth,
          onStateChange: onBackendStateChange,
        },
      )

      setParseResult(nextResult)
      setLastSuccessfulParsePayload(nextPayload)
      setLastSuccessfulParseResult(nextResult)
      setIocMetadata(nextPayload.iocMetadata || [])
      setSessionManualRawText(nextManualRawText)
      setRawText('')
    } catch (error) {
      setErrorMessage(error.message)
    } finally {
      setActiveLoadingAction(null)
      setActiveLoadingMessage('')
    }
  }, [backendConnectionState, buildCombinedPayload, onBackendStateChange, queuedFiles, rawText, sessionManualRawText])

  const handleUpload = useCallback(async (files) => {
    if (!isBackendConnected(backendConnectionState)) {
      setErrorMessage('Backend is currently unavailable. Please try again shortly.')
      return
    }

    setActiveLoadingAction('uploading')
    setActiveLoadingMessage('Analyzing IOCs...')
    setErrorMessage('')

    try {
      const existingSignatures = new Set(queuedFiles.map((fileEntry) => fileEntry.signature))
      const dedupedFiles = []
      for (const file of files) {
        const signature = `${file.name}|${file.size}|${file.lastModified || 0}`
        if (existingSignatures.has(signature)) {
          continue
        }

        existingSignatures.add(signature)
        dedupedFiles.push(file)
      }

      if (!dedupedFiles.length) {
        return
      }

      const totalQueuedUploadBytes = queuedFiles.reduce((acc, fileEntry) => acc + fileEntry.size, 0)
      const dedupedSize = dedupedFiles.reduce((acc, file) => acc + (file.size || 0), 0)
      if (totalQueuedUploadBytes + dedupedSize > TOTAL_UPLOAD_SIZE_LIMIT_BYTES) {
        setErrorMessage('Total uploaded file size exceeds 25 MB. Remove one or more files before adding new uploads.')
        return
      }

      const nextFileEntries = []
      for (const file of dedupedFiles) {
        const parsed = await parseUploadedFiles([file])
        const entryId = `${Date.now()}-${Math.random().toString(16).slice(2)}`

        nextFileEntries.push({
          id: entryId,
          signature: `${file.name}|${file.size}|${file.lastModified || 0}`,
          name: file.name,
          size: file.size || 0,
          rawText: parsed.rawText,
          iocMetadata: (parsed.iocMetadata || []).map((row) => ({
            ...row,
            sourceFile: entryId,
          })),
          detectedCampaignName: parsed.summary.detectedCampaignName,
        })
      }

      const nextQueuedFiles = [...queuedFiles, ...nextFileEntries]
      const nextPayload = buildCombinedPayload({
        nextManualRawText: sessionManualRawText,
        nextQueuedFiles,
      })

      const nextResult = await runRequestWithSingleHealthRecovery(
        () => parseIocsWithMetadata(nextPayload),
        {
          checkBackendHealth,
          onStateChange: onBackendStateChange,
        },
      )

      const candidateCampaigns = nextQueuedFiles
        .map((entry) => entry.detectedCampaignName)
        .filter(Boolean)

      setQueuedFiles(nextQueuedFiles)
      setDetectedCampaignName(candidateCampaigns[0] || null)
      setIocMetadata(nextPayload.iocMetadata || [])
      setLastSuccessfulParsePayload(nextPayload)
      setLastSuccessfulParseResult(nextResult)
      setParseResult(nextResult)
      showSuccessToast(`✓ Files uploaded (${dedupedFiles.length})`)
    } catch (error) {
      setErrorMessage(error.message)
    } finally {
      setActiveLoadingAction(null)
      setActiveLoadingMessage('')
    }
  }, [backendConnectionState, buildCombinedPayload, onBackendStateChange, queuedFiles, sessionManualRawText])

  const handleDefenderExport = async () => {
    if (!isBackendConnected(backendConnectionState)) {
      setErrorMessage('Backend is currently unavailable. Please try again shortly.')
      return
    }

    const { payload, error } = exportState
    if (!payload) {
      setErrorMessage(error)
      return
    }

    const eligibleCount = getValidDetectedCount({ indicators: blockingEligibleIndicators })
    if (eligibleCount === 0 && getValidDetectedCount(parseResult) > 0) {
      setErrorMessage('All applicable indicators were excluded by Infrastructure Guard. Enable "Include anyway" for the relevant IPs to export them.')
      return
    }

    if (!isDefenderExpirationValid) {
      setErrorMessage(EXPIRATION_EXPORT_BLOCKED_MESSAGE)
      return
    }

    setActiveLoadingAction('defender-export')
    setActiveLoadingMessage('Exporting CSV...')
    setErrorMessage('')

    try {
      const exported = downloadDefenderCsv({
        indicators: blockingEligibleIndicators,
        iocMetadata: payload.iocMetadata,
        campaignName: payload.campaignName,
        defaultCategory: payload.defaultCategory,
        expirationTime: formatDefenderExpirationTime({ mode: defenderExpirationMode, date: defenderExpirationDate }),
      })

      const excludedCount = countExcludedByInfrastructureGuard(parseResult?.indicators, parseResult?.infrastructure, blockingOverrides)
      showExportSuccessBanner({
        title: 'Microsoft Defender IOC CSV exported successfully',
        count: eligibleCount,
        countLabel: 'indicators exported',
        filename: exported.filename,
        excludedCount,
      })
    } catch (error) {
      setErrorMessage(error.message)
    } finally {
      setActiveLoadingAction(null)
      setActiveLoadingMessage('')
    }
  }

  const handleCrowdStrikeExport = () => {
    if (!isCrowdStrikeExpirationValid) {
      setErrorMessage(EXPIRATION_EXPORT_BLOCKED_MESSAGE)
      return
    }

    const preFilterEligibleCount = getCrowdStrikeBlockingEligibleCount(parseResult?.indicators, {
      includeDomains: includeDomainsInCrowdStrikeExport,
    })
    const exported = exportCrowdStrikeBlockingCsv(blockingEligibleIndicators, {
      severity: crowdStrikeSeverity,
      description: crowdStrikeDescription,
      includeDomains: includeDomainsInCrowdStrikeExport,
      campaignName: crowdStrikeCampaignName,
      expiration: formatCrowdStrikeExpiration({ mode: crowdStrikeExpirationMode, date: crowdStrikeExpirationDate }),
    })

    if (!exported) {
      setErrorMessage(preFilterEligibleCount > 0
        ? 'All eligible indicators were excluded by Infrastructure Guard. Enable "Include anyway" for the relevant IPs to export them.'
        : 'No blockable IOCs detected.')
      return
    }

    const excludedCount = countExcludedByInfrastructureGuard(parseResult?.indicators, parseResult?.infrastructure, blockingOverrides)
    showExportSuccessBanner({
      title: 'CrowdStrike IOC CSV exported successfully',
      count: exported.count,
      countLabel: 'indicators exported',
      filename: exported.filename,
      excludedCount,
    })
  }

  const handleQradarExport = () => {
    const preFilterEligibleCount = getQradarEligibleCount(parseResult?.indicators)
    const exported = exportQradarCsv(blockingEligibleIndicators, {
      campaignName: crowdStrikeCampaignName,
    })

    if (!exported) {
      setErrorMessage(preFilterEligibleCount > 0
        ? 'All eligible IPv4 indicators were excluded by Infrastructure Guard. Enable "Include anyway" for the relevant IPs to export them.'
        : 'No IPv4 indicators are available for QRadar export.')
      return
    }

    const excludedCount = countExcludedByInfrastructureGuard(parseResult?.indicators, parseResult?.infrastructure, blockingOverrides)
    showExportSuccessBanner({
      title: 'QRadar IOC CSV exported successfully',
      count: exported.count,
      countLabel: 'IP addresses exported',
      filename: exported.filename,
      excludedCount,
    })
  }

  const handleClear = () => {
    setRawText('')
    setSessionManualRawText('')
    setLookbackDays(DEFAULT_LOOKBACK_DAYS)
    setParseResult(null)
    setActiveLoadingAction(null)
    setActiveLoadingMessage('')
    setErrorMessage('')
    setCampaignName('')
    setDefaultCategory(DEFAULT_DEFENDER_CATEGORY)
    setDetectedCampaignName(null)
    setQueuedFiles([])
    setIocMetadata([])
    setLastSuccessfulParsePayload(null)
    setLastSuccessfulParseResult(null)
    lookbackRefreshInFlightRef.current = false
    setIsLookbackRefreshing(false)
    setCrowdStrikeSeverity(CROWDSTRIKE_DEFAULT_SEVERITY)
    setIncludeDomainsInCrowdStrikeExport(false)
    setDefenderExpirationMode(EXPIRATION_MODE.NEVER)
    setDefenderExpirationDate('')
    setCrowdStrikeExpirationMode(EXPIRATION_MODE.NEVER)
    setCrowdStrikeExpirationDate('')
    setWorkflowMode(WORKFLOW_MODE.DEFENDER)
    setDisplayedWorkflowMode(WORKFLOW_MODE.DEFENDER)
    setWorkflowTransitionPhase('in')
    setExportSuccessBanner(null)
    setIsExportBannerClosing(false)
    setToast(null)
    setBlockingOverrides({})
    setClearVersion((current) => current + 1)
  }

  const handleRemoveQueuedFile = async (fileId) => {
    const nextQueuedFiles = queuedFiles.filter((fileEntry) => fileEntry.id !== fileId)
    setQueuedFiles(nextQueuedFiles)

    if (!isBackendConnected(backendConnectionState)) {
      return
    }

    const nextPayload = buildCombinedPayload({
      nextManualRawText: sessionManualRawText,
      nextQueuedFiles,
    })

    if (!String(nextPayload.rawText || '').trim()) {
      setParseResult(null)
      setLastSuccessfulParsePayload(null)
      setLastSuccessfulParseResult(null)
      setIocMetadata([])
      return
    }

    setActiveLoadingAction('uploading')
    setActiveLoadingMessage('Recomputing analysis...')

    try {
      const nextResult = await runRequestWithSingleHealthRecovery(
        () => parseIocsWithMetadata(nextPayload),
        {
          checkBackendHealth,
          onStateChange: onBackendStateChange,
        },
      )

      setParseResult(nextResult)
      setLastSuccessfulParsePayload(nextPayload)
      setLastSuccessfulParseResult(nextResult)
      setIocMetadata(nextPayload.iocMetadata || [])
    } catch (error) {
      setErrorMessage(error.message)
    } finally {
      setActiveLoadingAction(null)
      setActiveLoadingMessage('')
    }
  }

  const handleCrowdStrikeSeverityChange = (nextSeverity) => {
    setCrowdStrikeSeverity(normalizeCrowdStrikeSeverity(nextSeverity))
  }

  const handleLookbackChange = async (nextLookbackDays) => {
    const normalizedLookbackDays = Number(nextLookbackDays)
    setLookbackDays(normalizedLookbackDays)

    const backendConnected = isBackendConnected(backendConnectionState)
    if (!shouldAttemptLookbackRefresh({
      nextLookbackDays: normalizedLookbackDays,
      backendConnected,
      canExport: exportState.canExport,
      lastSuccessfulParsePayload,
      refreshInFlight: lookbackRefreshInFlightRef.current,
    })) {
      return
    }

    const refreshPayload = buildLookbackRefreshPayload(lastSuccessfulParsePayload, normalizedLookbackDays)
    if (!refreshPayload) {
      return
    }

    lookbackRefreshInFlightRef.current = true
    setIsLookbackRefreshing(true)
    setErrorMessage('')

    try {
      const refreshedData = await runRequestWithSingleHealthRecovery(
        () => parseIocsWithMetadata(refreshPayload),
        {
          checkBackendHealth,
          onStateChange: onBackendStateChange,
        },
      )

      const nextParseResult = applyLookbackRefreshResult(lastSuccessfulParseResult, refreshedData)
      setParseResult(nextParseResult)
      setLastSuccessfulParseResult(nextParseResult)
      setLastSuccessfulParsePayload(refreshPayload)
    } catch {
      setErrorMessage(LOOKBACK_REFRESH_FAILURE_MESSAGE)
    } finally {
      lookbackRefreshInFlightRef.current = false
      setIsLookbackRefreshing(false)
    }
  }

  const defenderExportDisabled = !isBackendConnected(backendConnectionState) || isDefenderExporting || !exportState.canExport || !isDefenderExpirationValid
  const defenderExportTitle = isBackendConnected(backendConnectionState) && !isDefenderExporting && !exportState.canExport
    ? exportState.error
    : (isBackendConnected(backendConnectionState) && !isDefenderExporting && exportState.canExport
      ? getExpirationBlockedTitle(isDefenderExpirationValid)
      : undefined)
  const hasDefenderQuickExport = displayedWorkflowPresentation.isDefender && exportState.canExport && validDetectedCount > 0
  const hasCrowdStrikeQuickExport = displayedWorkflowPresentation.isCrowdStrike
    && (crowdStrikeBlockingEligibleCount > 0 || qradarEligibleCount > 0)
  const hasQuickExportReady = Boolean(parseResult) && !isProcessingInputs && (hasDefenderQuickExport || hasCrowdStrikeQuickExport)
  const shouldReserveFloatingExportSpace = hasQuickExportReady
  const showFloatingExportBar = hasQuickExportReady && !isControlPanelVisible

  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.defaultPrevented) {
        return
      }

      if (event.key === 'Escape') {
        if (aboutOpen) {
          event.preventDefault()
          setAboutOpen(false)
          return
        }

        // Editable targets (text fields, contenteditable) own their own Escape behavior -
        // the global Clear shortcut must not fire, and this handler must not intervene
        // (no preventDefault, no forced blur) so native/editor Escape handling still applies.
        const targetTagName = event.target?.tagName
        const isEditableTarget = targetTagName === 'INPUT'
          || targetTagName === 'TEXTAREA'
          || Boolean(event.target?.isContentEditable)
        if (isEditableTarget) {
          return
        }

        event.preventDefault()
        handleClear()
        return
      }

      if (event.ctrlKey && event.shiftKey && event.key.toLowerCase() === 'u') {
        event.preventDefault()
        openFilePickerRef.current?.()
        return
      }

      if (event.ctrlKey && !event.shiftKey && event.key === 'Enter') {
        event.preventDefault()
        handleProcess()
      }
    }

    window.addEventListener('keydown', handleKeyDown)

    return () => {
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [aboutOpen, backendConnectionState, rawText, lookbackDays, campaignName, defaultCategory, iocMetadata, lastSuccessfulParsePayload, lastSuccessfulParseResult, parseResult, workflowMode, crowdStrikeSeverity, crowdStrikeDescription, handleProcess])

  useEffect(() => {
    const observedElement = controlPanelRef.current
    if (!observedElement || typeof IntersectionObserver === 'undefined') {
      setIsControlPanelVisible(true)
      return undefined
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const [entry] = entries
        const nextVisible = Boolean(entry?.isIntersecting)
        setIsControlPanelVisible((current) => (current === nextVisible ? current : nextVisible))
      },
      {
        root: null,
        rootMargin: '0px 0px -72px 0px',
        threshold: [0, 0.01],
      },
    )

    observer.observe(observedElement)

    return () => {
      observer.disconnect()
    }
  }, [clearVersion])

  const handleBackToTop = () => {
    const target = controlPanelRef.current
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' })
      return
    }

    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const handleReviewFlaggedInfrastructure = () => {
    scrollToFlaggedInfrastructureRef.current?.()
  }

  const handleToggleBlockingOverride = (ioc) => {
    const key = getBlockingOverrideKey(ioc)
    if (!key) {
      return
    }

    setBlockingOverrides((current) => {
      const next = { ...current }
      if (next[key]) {
        delete next[key]
      } else {
        next[key] = true
      }
      return next
    })
  }

  useEffect(() => {
    const currentKeys = new Set(
      (parseResult?.indicators || []).map((ioc) => getBlockingOverrideKey(ioc)).filter(Boolean),
    )

    setBlockingOverrides((current) => {
      let changed = false
      const next = {}

      for (const [key, value] of Object.entries(current)) {
        if (currentKeys.has(key)) {
          next[key] = value
        } else {
          changed = true
        }
      }

      return changed ? next : current
    })
  }, [parseResult?.indicators])

  useEffect(() => {
    const resetGlobalFileDrag = () => {
      globalFileDragDepthRef.current = 0
      setIsGlobalFileDragActive(false)
    }

    const handleWindowDragEnter = (event) => {
      if (!hasFilesInDataTransfer(event.dataTransfer)) {
        return
      }

      event.preventDefault()
      globalFileDragDepthRef.current += 1
      setIsGlobalFileDragActive(true)
    }

    const handleWindowDragOver = (event) => {
      if (!hasFilesInDataTransfer(event.dataTransfer)) {
        return
      }

      event.preventDefault()
      event.dataTransfer.dropEffect = 'copy'

      if (!isGlobalFileDragActive) {
        setIsGlobalFileDragActive(true)
      }
    }

    const handleWindowDragLeave = (event) => {
      if (!hasFilesInDataTransfer(event.dataTransfer)) {
        return
      }

      event.preventDefault()
      globalFileDragDepthRef.current = Math.max(0, globalFileDragDepthRef.current - 1)

      const leftWindow = event.clientX <= 0
        || event.clientY <= 0
        || event.clientX >= window.innerWidth
        || event.clientY >= window.innerHeight

      if (globalFileDragDepthRef.current === 0 || leftWindow) {
        resetGlobalFileDrag()
      }
    }

    const handleWindowDrop = async (event) => {
      if (!hasFilesInDataTransfer(event.dataTransfer)) {
        return
      }

      event.preventDefault()
      event.stopPropagation()
      const files = Array.from(event.dataTransfer?.files || [])

      resetGlobalFileDrag()

      if (files.length) {
        await handleUpload(files)
      }
    }

    const handleWindowBlur = () => {
      resetGlobalFileDrag()
    }

    window.addEventListener('dragenter', handleWindowDragEnter, true)
    window.addEventListener('dragover', handleWindowDragOver, true)
    window.addEventListener('dragleave', handleWindowDragLeave, true)
    window.addEventListener('drop', handleWindowDrop, true)
    window.addEventListener('blur', handleWindowBlur)

    return () => {
      window.removeEventListener('dragenter', handleWindowDragEnter, true)
      window.removeEventListener('dragover', handleWindowDragOver, true)
      window.removeEventListener('dragleave', handleWindowDragLeave, true)
      window.removeEventListener('drop', handleWindowDrop, true)
      window.removeEventListener('blur', handleWindowBlur)
    }
  }, [handleUpload, isGlobalFileDragActive])

  useEffect(() => {
    const clearIdleTimer = () => {
      if (idleTimerRef.current) {
        clearTimeout(idleTimerRef.current)
        idleTimerRef.current = null
      }
    }

    const scheduleIdleTimer = () => {
      clearIdleTimer()
      idleTimerRef.current = setTimeout(() => {
        setIsSessionIdle(true)
      }, INACTIVITY_TIMEOUT_MS)
    }

    // A single centralized activity handler for the whole app - never calls preventDefault or
    // stopPropagation, never touches the backend, and only ever schedules a local timer.
    const handleSessionActivity = () => {
      setIsSessionIdle((current) => (current ? false : current))
      scheduleIdleTimer()
    }

    scheduleIdleTimer()

    SESSION_ACTIVITY_EVENT_NAMES.forEach((eventName) => {
      window.addEventListener(eventName, handleSessionActivity, { passive: true })
    })

    return () => {
      clearIdleTimer()
      SESSION_ACTIVITY_EVENT_NAMES.forEach((eventName) => {
        window.removeEventListener(eventName, handleSessionActivity)
      })
    }
  }, [])

  return (
    <div className={`app-shell${shouldReserveFloatingExportSpace ? ' app-shell-with-floating-export' : ''}`}>
      <header className="top-header">
        <div>
          <p className="eyebrow">Built for SOC Operations</p>
          <h1>IOC Workbench</h1>
        </div>
      </header>

      {(backendConnectionState !== BACKEND_CONNECTION_STATES.CONNECTED || showConnectedBanner) && (
        <section className={`card backend-status backend-status-${backendStatusContent.tone}`} aria-live="polite">
          <p className="backend-status-title">
            {showBackendStatusSpinner && <span className="backend-status-spinner" aria-hidden="true" />}
            <span>{backendStatusContent.title}</span>
          </p>
          {backendStatusContent.description && (
            <p className="muted backend-status-description">{backendStatusContent.description}</p>
          )}
          {showBackendRefreshAction && (
            <button type="button" className="backend-status-refresh-button" onClick={() => window.location.reload()}>
              Refresh page
            </button>
          )}
        </section>
      )}

      {backendConnectionState === BACKEND_CONNECTION_STATES.CONNECTED && isSessionIdle && (
        <section className="card session-idle-banner" role="status" aria-live="polite">
          <p className="session-idle-banner-title">{SESSION_IDLE_TITLE}</p>
          <p className="muted session-idle-banner-body">{SESSION_IDLE_MESSAGE}</p>
        </section>
      )}

      <ControlPanel
        rawText={rawText}
        campaignName={campaignName}
        defaultCategory={defaultCategory}
        workflowMode={workflowMode}
        processingInFlight={isProcessing}
        uploadingInFlight={isUploading}
        exportInFlight={isDefenderExporting}
        onRawTextChange={setRawText}
        onCampaignNameChange={setCampaignName}
        onDefaultCategoryChange={setDefaultCategory}
        onWorkflowModeChange={setWorkflowMode}
        onProcess={handleProcess}
        onUpload={handleUpload}
        queuedFiles={queuedFiles}
        onRemoveQueuedFile={handleRemoveQueuedFile}
        onExport={handleDefenderExport}
        onSecondaryExport={handleQradarExport}
        onCrowdStrikeExport={handleCrowdStrikeExport}
        onClear={handleClear}
        exportButtonLabel="Export Defender CSV"
        exportDisabled={defenderExportDisabled}
        exportTitle={defenderExportTitle}
        secondaryExportButtonLabel="Export QRadar CSV"
        secondaryExportDisabled={qradarExportDisabled}
        secondaryExportTitle={qradarExportTitle}
        backendConnected={isBackendConnected(backendConnectionState)}
        backendActionsDisabled={backendActionsDisabled}
        showDefenderControls={displayedWorkflowPresentation.isDefender}
        crowdStrikeSeverity={crowdStrikeSeverity}
        crowdStrikeDescription={crowdStrikeDescription}
        includeDomainsInCrowdStrikeExport={includeDomainsInCrowdStrikeExport}
        onCrowdStrikeSeverityChange={handleCrowdStrikeSeverityChange}
        onCrowdStrikeDescriptionChange={setCrowdStrikeDescription}
        onIncludeDomainsInCrowdStrikeExportChange={setIncludeDomainsInCrowdStrikeExport}
        crowdStrikeExportDisabled={crowdStrikeExportDisabled}
        crowdStrikeExportTitle={crowdStrikeExportTitle}
        defenderExportNotice={defenderExportNotice}
        workflowTransitionPhase={workflowTransitionPhase}
        clearVersion={clearVersion}
        onRegisterOpenFilePicker={(opener) => {
          openFilePickerRef.current = opener
        }}
        panelRef={controlPanelRef}
        defenderExpirationMode={defenderExpirationMode}
        defenderExpirationDate={defenderExpirationDate}
        onDefenderExpirationModeChange={setDefenderExpirationMode}
        onDefenderExpirationDateChange={setDefenderExpirationDate}
        crowdStrikeExpirationMode={crowdStrikeExpirationMode}
        crowdStrikeExpirationDate={crowdStrikeExpirationDate}
        onCrowdStrikeExpirationModeChange={setCrowdStrikeExpirationMode}
        onCrowdStrikeExpirationDateChange={setCrowdStrikeExpirationDate}
      />

      <ExportSuccessBanner
        banner={exportSuccessBanner}
        isClosing={isExportBannerClosing}
        onClose={dismissExportSuccessBanner}
      />

      <ErrorBanner message={errorMessage} />

      {activeLoadingAction && <LoadingSpinner message={activeLoadingMessage} />}

      {!activeLoadingAction && isLookbackRefreshing && (
        <LoadingSpinner message="Refreshing KQL queries for the selected lookback..." subtle />
      )}

      {parseResult && !isProcessingInputs && (
        <>
          <InfrastructureWarningBanner
            count={showInfrastructureWarningBanner ? flaggedInfrastructureCount : 0}
            overriddenCount={overriddenIncludedCount}
            onReview={handleReviewFlaggedInfrastructure}
          />
          <SummaryCards
            summary={parseResult.summary}
            exportEligibility={!displayedWorkflowPresentation.isDefender ? {
              crowdStrikeBlockingEligible: crowdStrikeBlockingEligibleCount,
              qradarEligibleIps: qradarEligibleCount,
              crowdStrikeIncludesDomains: includeDomainsInCrowdStrikeExport,
            } : null}
          />
          {showIndicatorResults && (
            <IndicatorResults
              indicators={parseResult.indicators}
              workflowMode={displayedWorkflowPresentation.mode}
              infrastructure={parseResult.infrastructure}
              blockingOverrides={blockingOverrides}
              onToggleBlockingOverride={handleToggleBlockingOverride}
              onRegisterScrollToFlaggedInfrastructure={(fn) => {
                scrollToFlaggedInfrastructureRef.current = fn
              }}
            />
          )}
        </>
      )}

      {!isProcessingInputs && (
        <div key={displayedWorkflowPresentation.mode} className={`workflow-content-transition workflow-content-transition-${workflowTransitionPhase}`}>
          {displayedWorkflowPresentation.isDefender ? (
            parseResult && (
              <>
                <section className="card defender-lookback-panel">
                  <div className="section-header">
                    <h2>Sweep Queries</h2>
                  </div>
                  <div className="control-row analysis-option-row">
                    <label className="field-label" htmlFor="lookbackSelect">Lookback</label>
                    <ThemedSelect
                      id="lookbackSelect"
                      label="Lookback"
                      value={lookbackDays}
                      onValueChange={(nextValue) => handleLookbackChange(Number(nextValue))}
                      disabled={isProcessingInputs || isLookbackRefreshing}
                      options={[
                        { value: 7, label: 'Last 7 days' },
                        { value: 30, label: 'Last 30 days' },
                        { value: 90, label: 'Last 90 days' },
                        { value: 180, label: 'Last 180 days' },
                        { value: 365, label: 'Last 365 days' },
                      ]}
                    />
                  </div>
                  <p className="muted defender-lookback-note">
                    Determines how far back Microsoft Defender searches for activity related to
                    the detected indicators. This setting affects the generated sweep queries only.
                  </p>
                </section>
                {hasVisibleKqlCards ? (
                  <KqlCards queries={parseResult.kqlQueries} />
                ) : (
                  <p className="muted defender-sweep-queries-empty-state">Analyze IOCs to generate Defender sweep queries.</p>
                )}
              </>
            )
          ) : (
            parseResult && (
              <>
                <CrowdStrikeResults indicators={parseResult.indicators} />
                <AdditionalInvestigationCard message={additionalInvestigationMessage} />
              </>
            )
          )}
          {showAnalystPlaybook && <AnalystPlaybook playbook={playbook} />}
        </div>
      )}

      <AppFooter onOpenShortcuts={() => setAboutOpen(true)} />

      <AboutDialog open={aboutOpen} onClose={() => setAboutOpen(false)} />

      <FloatingExportBar
        visible={showFloatingExportBar}
        isDefenderMode={displayedWorkflowPresentation.isDefender}
        totalIndicators={validDetectedCount}
        queryCount={queryCount}
        crowdStrikeEligibleCount={crowdStrikeBlockingEligibleCount}
        qradarEligibleCount={qradarEligibleCount}
        onDefenderExport={handleDefenderExport}
        onCrowdStrikeExport={handleCrowdStrikeExport}
        onQradarExport={handleQradarExport}
        onBackToTop={handleBackToTop}
        defenderExportDisabled={defenderExportDisabled}
        crowdStrikeExportDisabled={crowdStrikeExportDisabled}
        qradarExportDisabled={qradarExportDisabled}
        crowdStrikeExportTitle={crowdStrikeExportTitle}
        qradarExportTitle={qradarExportTitle}
        defenderExportLabel="Export Defender CSV"
        qradarExportLabel="Export QRadar CSV"
      />

      <ToastMessage toast={toast} />

      {isGlobalFileDragActive && (
        <div className="global-file-drop-overlay" aria-hidden="true">
          <section className="global-file-drop-panel">
            <p className="global-file-drop-title">DROP FILES ANYWHERE</p>
            <p className="global-file-drop-subtitle">Drop files to add them to the current analysis</p>
          </section>
        </div>
      )}
    </div>
  )
}

export default App
