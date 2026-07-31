import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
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
import Icon from './Icon.jsx'

const TOAST_AUTO_HIDE_MS = 2200
const INDICATOR_PANEL_FAST_PATH_THRESHOLD = 48
const LARGE_PANEL_TRANSITION_MS = 160
const COPY_FEEDBACK_RESET_MS = 1000

function toGroupElementId(label) {
  return `group-${String(label).toLowerCase().replace(/[^a-z0-9]+/g, '-')}`
}

function IndicatorResults({ indicators, workflowMode = INDICATOR_WORKFLOW_MODE.DEFENDER }) {
  const detected = useMemo(() => getDetectedIndicators(indicators), [indicators])
  const groupedIndicators = useMemo(() => groupDetectedIndicatorsByType(detected), [detected])
  const visibleCopyFilters = useMemo(() => getVisibleIndicatorCopyFilters(groupedIndicators), [groupedIndicators])
  const [displayMode, setDisplayMode] = useState(INDICATOR_DISPLAY_MODE.ORIGINAL)
  const [expandedGroups, setExpandedGroups] = useState(() => getInitialExpandedGroups(groupedIndicators))
  const [selectedCopyFilterKeys, setSelectedCopyFilterKeys] = useState(() => getDefaultSelectedIndicatorCopyKeys(workflowMode, visibleCopyFilters))
  const [selectedCopyButtonCopied, setSelectedCopyButtonCopied] = useState(false)
  const [groupCopiedByLabel, setGroupCopiedByLabel] = useState({})
  const [copyToast, setCopyToast] = useState(null)
  const [largePanelPresence, setLargePanelPresence] = useState({})
  const [largePanelVisible, setLargePanelVisible] = useState({})
  const [smallPanelHeights, setSmallPanelHeights] = useState({})
  const toastTimerRef = useRef(null)
  const selectedCopyResetTimerRef = useRef(null)
  const groupCopyResetTimersRef = useRef({})
  const largePanelExitTimersRef = useRef({})
  const largePanelEnterFramesRef = useRef({})
  const smallPanelInnerRefs = useRef({})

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

    setSmallPanelHeights((current) => {
      const next = {}
      let changed = false

      for (const [label, height] of Object.entries(current)) {
        if (visibleLabels.has(label)) {
          next[label] = height
        } else {
          changed = true
          delete smallPanelInnerRefs.current[label]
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

    Object.values(largePanelExitTimersRef.current).forEach((timerId) => {
      clearTimeout(timerId)
    })
    Object.values(largePanelEnterFramesRef.current).forEach((frameId) => {
      cancelAnimationFrame(frameId)
    })
  }, [])

  useEffect(() => {
    const largeGroupLabels = new Set(
      groupedIndicators
        .filter((group) => group.items.length > INDICATOR_PANEL_FAST_PATH_THRESHOLD)
        .map((group) => group.label),
    )

    setLargePanelPresence((current) => {
      const next = {}
      let changed = false

      for (const [label, present] of Object.entries(current)) {
        if (largeGroupLabels.has(label)) {
          next[label] = present
        } else {
          changed = true

          if (largePanelExitTimersRef.current[label]) {
            clearTimeout(largePanelExitTimersRef.current[label])
            delete largePanelExitTimersRef.current[label]
          }
          if (largePanelEnterFramesRef.current[label]) {
            cancelAnimationFrame(largePanelEnterFramesRef.current[label])
            delete largePanelEnterFramesRef.current[label]
          }
        }
      }

      return changed ? next : current
    })

    setLargePanelVisible((current) => {
      const next = {}
      let changed = false

      for (const [label, visible] of Object.entries(current)) {
        if (largeGroupLabels.has(label)) {
          next[label] = visible
        } else {
          changed = true
        }
      }

      return changed ? next : current
    })

    for (const group of groupedIndicators) {
      const isLargeGroup = group.items.length > INDICATOR_PANEL_FAST_PATH_THRESHOLD
      if (!isLargeGroup) {
        continue
      }

      const label = group.label
      const isExpanded = Boolean(expandedGroups[label])

      if (isExpanded) {
        if (largePanelExitTimersRef.current[label]) {
          clearTimeout(largePanelExitTimersRef.current[label])
          delete largePanelExitTimersRef.current[label]
        }

        setLargePanelPresence((current) => {
          if (current[label]) {
            return current
          }

          return {
            ...current,
            [label]: true,
          }
        })

        if (largePanelEnterFramesRef.current[label]) {
          cancelAnimationFrame(largePanelEnterFramesRef.current[label])
        }

        largePanelEnterFramesRef.current[label] = requestAnimationFrame(() => {
          setLargePanelVisible((current) => {
            if (current[label]) {
              return current
            }

            return {
              ...current,
              [label]: true,
            }
          })

          delete largePanelEnterFramesRef.current[label]
        })

        continue
      }

      setLargePanelVisible((current) => {
        if (!current[label]) {
          return current
        }

        return {
          ...current,
          [label]: false,
        }
      })

      if (largePanelExitTimersRef.current[label]) {
        clearTimeout(largePanelExitTimersRef.current[label])
      }

      largePanelExitTimersRef.current[label] = setTimeout(() => {
        setLargePanelPresence((current) => {
          if (!current[label]) {
            return current
          }

          const next = { ...current }
          delete next[label]
          return next
        })

        setLargePanelVisible((current) => {
          if (!Object.hasOwn(current, label)) {
            return current
          }

          const next = { ...current }
          delete next[label]
          return next
        })

        delete largePanelExitTimersRef.current[label]
      }, LARGE_PANEL_TRANSITION_MS)
    }
  }, [groupedIndicators, expandedGroups])

  useLayoutEffect(() => {
    for (const group of groupedIndicators) {
      if (group.items.length > INDICATOR_PANEL_FAST_PATH_THRESHOLD) {
        continue
      }

      const node = smallPanelInnerRefs.current[group.label]
      if (!node) {
        continue
      }

      const measuredHeight = Math.ceil(node.scrollHeight)
      setSmallPanelHeights((current) => {
        if (current[group.label] === measuredHeight) {
          return current
        }

        return {
          ...current,
          [group.label]: measuredHeight,
        }
      })
    }
  }, [groupedIndicators, displayMode])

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

  const bindSmallPanelInnerRef = (groupLabel, node) => {
    if (!node) {
      return
    }

    smallPanelInnerRefs.current[groupLabel] = node

    const measuredHeight = Math.ceil(node.scrollHeight)
    setSmallPanelHeights((current) => {
      if (current[groupLabel] === measuredHeight) {
        return current
      }

      return {
        ...current,
        [groupLabel]: measuredHeight,
      }
    })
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
            className={`mode-toggle-button${displayMode === INDICATOR_DISPLAY_MODE.ORIGINAL ? ' active' : ''}`}
            onClick={() => setDisplayMode(INDICATOR_DISPLAY_MODE.ORIGINAL)}
          >
            Show Original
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
            const useFastPanelPath = group.items.length > INDICATOR_PANEL_FAST_PATH_THRESHOLD
            const shouldRenderFastPanel = Boolean(largePanelPresence[group.label]) || isExpanded
            const isFastPanelVisible = Boolean(largePanelVisible[group.label])
            const groupCopied = Boolean(groupCopiedByLabel[group.label])
            const smallPanelMaxHeight = smallPanelHeights[group.label] || 0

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
                    <span className={`indicator-chevron${isExpanded ? ' expanded' : ''}`} aria-hidden="true">▸</span>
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

                {(!useFastPanelPath || shouldRenderFastPanel) && (
                  <div
                    id={groupElementId}
                    className={`indicator-group-panel${useFastPanelPath ? ' indicator-group-panel-large' : ''}${!useFastPanelPath && isExpanded ? ' expanded' : ''}${useFastPanelPath && isFastPanelVisible ? ' indicator-group-panel-large-visible' : ''}`}
                    aria-hidden={!isExpanded}
                    style={!useFastPanelPath ? { '--indicator-panel-max-height': `${smallPanelMaxHeight}px` } : undefined}
                  >
                    <div
                      className="indicator-group-panel-inner"
                      ref={!useFastPanelPath ? (node) => bindSmallPanelInnerRef(group.label, node) : undefined}
                    >
                      <ul className="indicator-group-list">
                        {group.items.map((ioc, index) => (
                          <li key={`${ioc.refanged_value || ioc.original_value || group.label}-${index}`}>
                            {getIndicatorDisplayValue(ioc, displayMode)}
                          </li>
                        ))}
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
