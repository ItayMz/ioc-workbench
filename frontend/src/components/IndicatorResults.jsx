import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  buildSelectedIndicatorCopyPayload,
  DETECTED_EMPTY_MESSAGE,
  getDefaultSelectedIndicatorCopyKeys,
  getCopyFilterKeyForGroupLabel,
  getDetectedIndicators,
  getInitialExpandedGroups,
  getIndicatorDisplayValue,
  getVisibleIndicatorCopyFilters,
  INDICATOR_WORKFLOW_MODE,
  INDICATOR_COPY_ERROR_MESSAGE,
  groupDetectedIndicatorsByType,
  INDICATOR_DISPLAY_MODE,
  syncExpandedGroups,
  toggleGroupExpanded,
} from '../services/indicatorPresentation.js'
import { findFlaggedIndicatorGroupLabel, getInfrastructureAssessment, shouldShowInfrastructureWarning } from '../services/infrastructureGuard.js'
import { resolveBlockingInclusion } from '../services/blockingDecision.js'
import Icon from './Icon.jsx'

const TOAST_AUTO_HIDE_MS = 2200
const GROUP_PANEL_TRANSITION_MS = 160
const COPY_FEEDBACK_RESET_MS = 1800

function toGroupElementId(label) {
  return `group-${String(label).toLowerCase().replace(/[^a-z0-9]+/g, '-')}`
}

function IndicatorResults({
  indicators,
  workflowMode = INDICATOR_WORKFLOW_MODE.DEFENDER,
  infrastructure = {},
  blockingOverrides = {},
  onToggleBlockingOverride,
  onRegisterScrollToFlaggedInfrastructure,
}) {
  const detected = useMemo(() => getDetectedIndicators(indicators), [indicators])
  const groupedIndicators = useMemo(() => groupDetectedIndicatorsByType(detected), [detected])
  const visibleCopyFilters = useMemo(() => getVisibleIndicatorCopyFilters(groupedIndicators), [groupedIndicators])
  const [displayMode, setDisplayMode] = useState(INDICATOR_DISPLAY_MODE.DEFANGED)
  const [expandedGroups, setExpandedGroups] = useState(() => getInitialExpandedGroups(groupedIndicators))
  const [selectedCopyFilterKeys, setSelectedCopyFilterKeys] = useState(() => getDefaultSelectedIndicatorCopyKeys(workflowMode, visibleCopyFilters))
  const [selectedCopyButtonCopied, setSelectedCopyButtonCopied] = useState(false)
  const [groupCopiedByLabel, setGroupCopiedByLabel] = useState({})
  const [copyToast, setCopyToast] = useState(null)
  const [groupPanelPresence, setGroupPanelPresence] = useState({})
  const [groupPanelVisible, setGroupPanelVisible] = useState({})
  const [expandedInfrastructureKeys, setExpandedInfrastructureKeys] = useState({})
  const [pendingScrollGroupLabel, setPendingScrollGroupLabel] = useState(null)
  const toastTimerRef = useRef(null)
  const selectedCopyResetTimerRef = useRef(null)
  const groupCopyResetTimersRef = useRef({})
  const groupPanelExitTimersRef = useRef({})
  const groupPanelEnterFramesRef = useRef({})
  const scrollFrameRef = useRef(null)

  const toggleInfrastructureDetails = (itemKey) => {
    setExpandedInfrastructureKeys((current) => ({
      ...current,
      [itemKey]: !current[itemKey],
    }))
  }

  // Only schedules expansion + a pending scroll target here; the actual scroll runs in an
  // effect after React commits the expanded state, so it never races the DOM update.
  const scrollToFlaggedInfrastructure = useCallback(() => {
    const flaggedGroupLabel = findFlaggedIndicatorGroupLabel(groupedIndicators, infrastructure)

    if (!flaggedGroupLabel) {
      return
    }

    setExpandedGroups((current) => ({
      ...current,
      [flaggedGroupLabel]: true,
    }))
    setPendingScrollGroupLabel(flaggedGroupLabel)
  }, [groupedIndicators, infrastructure])

  useEffect(() => {
    onRegisterScrollToFlaggedInfrastructure?.(scrollToFlaggedInfrastructure)

    return () => {
      onRegisterScrollToFlaggedInfrastructure?.(null)
    }
  }, [onRegisterScrollToFlaggedInfrastructure, scrollToFlaggedInfrastructure])

  useEffect(() => {
    if (!pendingScrollGroupLabel) {
      return undefined
    }

    if (typeof document === 'undefined' || typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') {
      setPendingScrollGroupLabel(null)
      return undefined
    }

    // Wait one frame past the commit so the newly expanded group has been laid out before measuring/scrolling.
    scrollFrameRef.current = window.requestAnimationFrame(() => {
      const target = document.getElementById(toGroupElementId(pendingScrollGroupLabel))
      target?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      setPendingScrollGroupLabel(null)
    })

    return () => {
      if (scrollFrameRef.current !== null && typeof window.cancelAnimationFrame === 'function') {
        window.cancelAnimationFrame(scrollFrameRef.current)
      }
    }
  }, [pendingScrollGroupLabel])

  useEffect(() => {
    setExpandedGroups((current) => syncExpandedGroups(current, groupedIndicators))
  }, [groupedIndicators])


  useEffect(() => {
    setSelectedCopyFilterKeys(getDefaultSelectedIndicatorCopyKeys(workflowMode, visibleCopyFilters))
  }, [workflowMode, visibleCopyFilters])

  useEffect(() => {
    setSelectedCopyButtonCopied(false)
  }, [displayMode, selectedCopyFilterKeys])

  useEffect(() => {
    const visibleLabels = new Set(groupedIndicators.map((group) => group.label))

    setGroupCopiedByLabel((current) => {
      const next = {}
      let changed = false

      for (const [label, copied] of Object.entries(current)) {
        if (visibleLabels.has(label)) {
          next[label] = copied
        } else {
          changed = true

          if (groupCopyResetTimersRef.current[label]) {
            clearTimeout(groupCopyResetTimersRef.current[label])
            delete groupCopyResetTimersRef.current[label]
          }
        }
      }

      return changed ? next : current
    })

    setGroupPanelPresence((current) => {
      const next = {}
      let changed = false

      for (const [label, present] of Object.entries(current)) {
        if (visibleLabels.has(label)) {
          next[label] = present
        } else {
          changed = true

          if (groupPanelExitTimersRef.current[label]) {
            clearTimeout(groupPanelExitTimersRef.current[label])
            delete groupPanelExitTimersRef.current[label]
          }
          if (groupPanelEnterFramesRef.current[label]) {
            cancelAnimationFrame(groupPanelEnterFramesRef.current[label])
            delete groupPanelEnterFramesRef.current[label]
          }
        }
      }

      return changed ? next : current
    })

    setGroupPanelVisible((current) => {
      const next = {}
      let changed = false

      for (const [label, visible] of Object.entries(current)) {
        if (visibleLabels.has(label)) {
          next[label] = visible
        } else {
          changed = true
        }
      }

      return changed ? next : current
    })
  }, [groupedIndicators])

  useEffect(() => () => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current)
    }
    if (selectedCopyResetTimerRef.current) {
      clearTimeout(selectedCopyResetTimerRef.current)
    }
    Object.values(groupCopyResetTimersRef.current).forEach((timerId) => {
      clearTimeout(timerId)
    })

    Object.values(groupPanelExitTimersRef.current).forEach((timerId) => {
      clearTimeout(timerId)
    })
    Object.values(groupPanelEnterFramesRef.current).forEach((frameId) => {
      cancelAnimationFrame(frameId)
    })
  }, [])

  useEffect(() => {
    const transitionMs = typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
      ? 0
      : GROUP_PANEL_TRANSITION_MS

    for (const group of groupedIndicators) {
      const label = group.label
      const isExpanded = Boolean(expandedGroups[label])

      if (isExpanded) {
        if (groupPanelExitTimersRef.current[label]) {
          clearTimeout(groupPanelExitTimersRef.current[label])
          delete groupPanelExitTimersRef.current[label]
        }

        setGroupPanelPresence((current) => {
          if (current[label]) {
            return current
          }

          return {
            ...current,
            [label]: true,
          }
        })

        if (groupPanelEnterFramesRef.current[label]) {
          cancelAnimationFrame(groupPanelEnterFramesRef.current[label])
        }

        groupPanelEnterFramesRef.current[label] = requestAnimationFrame(() => {
          setGroupPanelVisible((current) => {
            if (current[label]) {
              return current
            }

            return {
              ...current,
              [label]: true,
            }
          })

          delete groupPanelEnterFramesRef.current[label]
        })

        continue
      }

      if (groupPanelEnterFramesRef.current[label]) {
        cancelAnimationFrame(groupPanelEnterFramesRef.current[label])
        delete groupPanelEnterFramesRef.current[label]
      }

      setGroupPanelVisible((current) => {
        if (!current[label]) {
          return current
        }

        return {
          ...current,
          [label]: false,
        }
      })

      if (groupPanelExitTimersRef.current[label]) {
        clearTimeout(groupPanelExitTimersRef.current[label])
      }

      groupPanelExitTimersRef.current[label] = setTimeout(() => {
        setGroupPanelPresence((current) => {
          if (!current[label]) {
            return current
          }

          const next = { ...current }
          delete next[label]
          return next
        })

        setGroupPanelVisible((current) => {
          if (!Object.hasOwn(current, label)) {
            return current
          }

          const next = { ...current }
          delete next[label]
          return next
        })

        delete groupPanelExitTimersRef.current[label]
      }, transitionMs)
    }
  }, [groupedIndicators, expandedGroups])

  const showToast = (message, tone) => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current)
    }

    setCopyToast({ message, tone })
    toastTimerRef.current = setTimeout(() => {
      setCopyToast(null)
    }, TOAST_AUTO_HIDE_MS)
  }

  const copyText = async (text) => {
    if (!text) {
      return false
    }

    try {
      await navigator.clipboard.writeText(text)
      return true
    } catch {
      return false
    }
  }

  const toggleSelectedCopyFilter = (filterKey) => {
    setSelectedCopyFilterKeys((current) => {
      const nextKeys = new Set(current)

      if (nextKeys.has(filterKey)) {
        nextKeys.delete(filterKey)
      } else {
        nextKeys.add(filterKey)
      }

      return visibleCopyFilters.map((filterDefinition) => filterDefinition.key).filter((key) => nextKeys.has(key))
    })
  }

  const copySelectedIndicators = async () => {
    const payload = buildSelectedIndicatorCopyPayload(groupedIndicators, displayMode, selectedCopyFilterKeys)
    const copied = await copyText(payload)

    if (!copied) {
      showToast(INDICATOR_COPY_ERROR_MESSAGE, 'error')
      return
    }

    setSelectedCopyButtonCopied(true)

    if (selectedCopyResetTimerRef.current) {
      clearTimeout(selectedCopyResetTimerRef.current)
    }

    selectedCopyResetTimerRef.current = setTimeout(() => {
      setSelectedCopyButtonCopied(false)
    }, COPY_FEEDBACK_RESET_MS)
  }

  const copySingleGroup = async (groupLabel) => {
    const filterKey = getCopyFilterKeyForGroupLabel(groupLabel)
    if (!filterKey) {
      return
    }

    const payload = buildSelectedIndicatorCopyPayload(groupedIndicators, displayMode, [filterKey])
    const copied = await copyText(payload)

    if (!copied) {
      showToast(INDICATOR_COPY_ERROR_MESSAGE, 'error')
      return
    }

    setGroupCopiedByLabel((current) => ({
      ...current,
      [groupLabel]: true,
    }))

    if (groupCopyResetTimersRef.current[groupLabel]) {
      clearTimeout(groupCopyResetTimersRef.current[groupLabel])
    }

    groupCopyResetTimersRef.current[groupLabel] = setTimeout(() => {
      setGroupCopiedByLabel((current) => ({
        ...current,
        [groupLabel]: false,
      }))
      delete groupCopyResetTimersRef.current[groupLabel]
    }, COPY_FEEDBACK_RESET_MS)
  }

  const groupedCount = groupedIndicators.reduce((acc, group) => acc + group.items.length, 0)
  const hasSelectedCopyFilters = selectedCopyFilterKeys.length > 0

  return (
    <section className="card">
      <div className="section-header">
        <h2>Detected Indicators</h2>
        <span className="chip">{groupedCount} indicators</span>
      </div>

      <div className="indicator-controls">
        <div className="indicator-mode-toggle" role="group" aria-label="Detected indicator view mode">
          <button
            type="button"
            className={`mode-toggle-button${displayMode === INDICATOR_DISPLAY_MODE.DEFANGED ? ' active' : ''}`}
            onClick={() => setDisplayMode(INDICATOR_DISPLAY_MODE.DEFANGED)}
          >
            Show Defanged
          </button>
          <button
            type="button"
            className={`mode-toggle-button${displayMode === INDICATOR_DISPLAY_MODE.REFANGED ? ' active' : ''}`}
            onClick={() => setDisplayMode(INDICATOR_DISPLAY_MODE.REFANGED)}
          >
            Show Refanged
          </button>
        </div>

        <div className="indicator-copy-controls">
          <div className="indicator-copy-chip-row" role="group" aria-label="Filter IOC types to copy">
            {visibleCopyFilters.map((filterDefinition) => {
              const isSelected = selectedCopyFilterKeys.includes(filterDefinition.key)

              return (
                <button
                  key={filterDefinition.key}
                  type="button"
                  className={`ioc-filter-chip${isSelected ? ' active' : ''}`}
                  aria-pressed={isSelected}
                  onClick={() => toggleSelectedCopyFilter(filterDefinition.key)}
                >
                  <span className={`ioc-filter-chip-check${isSelected ? ' visible' : ''}`} aria-hidden="true">
                    {isSelected && <Icon name="check" className="ioc-filter-chip-check-icon" />}
                  </span>
                  <span>{filterDefinition.label}</span>
                </button>
              )
            })}
          </div>

          <button
            type="button"
            className="copy-selected-button"
            onClick={copySelectedIndicators}
            disabled={!hasSelectedCopyFilters}
            title={!hasSelectedCopyFilters ? 'Select at least one IOC type' : undefined}
          >
            <Icon name={selectedCopyButtonCopied ? 'check' : 'copy'} className="inline-icon" />
            {selectedCopyButtonCopied ? '✓ Copied' : 'Copy Selected IOCs'}
          </button>
        </div>
      </div>

      {groupedIndicators.length ? (
        <div className="indicator-group-grid">
          {groupedIndicators.map((group) => {
            const groupElementId = toGroupElementId(group.label)
            const isExpanded = Boolean(expandedGroups[group.label])
            const shouldRenderPanel = Boolean(groupPanelPresence[group.label]) || isExpanded
            const isPanelVisible = Boolean(groupPanelVisible[group.label])
            const groupCopied = Boolean(groupCopiedByLabel[group.label])

            return (
              <section className={`indicator-group${isExpanded ? ' expanded' : ''}`} key={group.label}>
                <div className="indicator-group-header">
                  <button
                    type="button"
                    className={`indicator-group-toggle${isExpanded ? ' expanded' : ''}`}
                    onClick={() => setExpandedGroups((current) => toggleGroupExpanded(current, group.label))}
                    aria-expanded={isExpanded}
                    aria-controls={groupElementId}
                  >
                    <span className={`indicator-chevron${isExpanded ? ' expanded' : ''}`} aria-hidden="true">
                      <Icon name="chevron-down" className="inline-icon" />
                    </span>
                    <span className="indicator-group-title">{group.label}</span>
                    <span className="chip indicator-group-count">{group.items.length}</span>
                  </button>
                  <button
                    type="button"
                    className={`group-copy-button${groupCopied ? ' copied' : ''}`}
                    aria-label={`Copy ${group.label} indicators`}
                    onClick={(event) => {
                      event.stopPropagation()
                      void copySingleGroup(group.label)
                    }}
                  >
                    <Icon name={groupCopied ? 'check' : 'copy'} className="inline-icon" />
                  </button>
                </div>

                {shouldRenderPanel && (
                  <div
                    id={groupElementId}
                    className={`indicator-group-panel${isPanelVisible ? ' visible' : ''}`}
                    aria-hidden={!isExpanded}
                  >
                    <div className="indicator-group-panel-inner">
                      <ul className="indicator-group-list">
                        {group.items.map((ioc, index) => {
                          const itemKey = `${ioc.refanged_value || ioc.original_value || group.label}-${index}`
                          const assessment = getInfrastructureAssessment(ioc, infrastructure)
                          const showWarning = shouldShowInfrastructureWarning(assessment)
                          const isDetailsOpen = showWarning && Boolean(expandedInfrastructureKeys[itemKey])
                          const isIncludedInBlockingExports = showWarning
                            ? resolveBlockingInclusion(ioc, infrastructure, blockingOverrides)
                            : true

                          return (
                            <li key={itemKey}>
                              <span className="indicator-value">{getIndicatorDisplayValue(ioc, displayMode)}</span>
                              {showWarning && (
                                <>
                                  {' '}
                                  <button
                                    type="button"
                                    className="infrastructure-warning-toggle"
                                    onClick={() => toggleInfrastructureDetails(itemKey)}
                                    aria-expanded={isDetailsOpen}
                                  >
                                    <Icon name="info" className="inline-icon" /> Shared Infrastructure
                                  </button>
                                  {isDetailsOpen && (
                                    <div className="infrastructure-details">
                                      <p><strong>Provider:</strong> {assessment.provider}</p>
                                      <p><strong>Service:</strong> {assessment.service}</p>
                                      <p><strong>Infrastructure type:</strong> {assessment.infrastructure_type}</p>
                                      <p><strong>Blocking assessment:</strong> {assessment.blocking_assessment}</p>
                                      <p><strong>Reason:</strong> {assessment.reason}</p>
                                      <p><strong>Matched prefix:</strong> {assessment.matched_prefix}</p>
                                      <p><strong>Source:</strong> {assessment.source}</p>
                                      <p><strong>Data timestamp:</strong> {assessment.data_timestamp}</p>
                                      <p className="infrastructure-blocking-status">
                                        {isIncludedInBlockingExports
                                          ? 'Included in blocking exports (override active)'
                                          : 'Excluded from blocking exports'}
                                      </p>
                                      <label className="infrastructure-override-control">
                                        <input
                                          type="checkbox"
                                          checked={isIncludedInBlockingExports}
                                          onChange={() => onToggleBlockingOverride?.(ioc)}
                                        />
                                        <span>
                                          Include anyway in blocking exports
                                          <span className="infrastructure-override-hint">
                                            Overrides the Infrastructure Guard recommendation for this IOC.
                                          </span>
                                        </span>
                                      </label>
                                    </div>
                                  )}
                                </>
                              )}
                            </li>
                          )
                        })}
                      </ul>
                    </div>
                  </div>
                )}
              </section>
            )
          })}
        </div>
      ) : (
        <p className="muted indicator-empty-state">{DETECTED_EMPTY_MESSAGE}</p>
      )}

      {copyToast && (
        <div className={`copy-toast copy-toast-${copyToast.tone}`} role="status" aria-live="polite">
          {copyToast.message}
        </div>
      )}
    </section>
  )
}

export default IndicatorResults
