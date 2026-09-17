import { useEffect, useRef, useState } from 'react'
import Icon from './Icon.jsx'
import {
  analyzeCrowdStrikeDuplicateValues,
  shouldWarnDifferentCrowdStrikeImport,
} from '../services/crowdstrikeDuplicateReport.js'

const FOCUSABLE_SELECTOR = 'a[href], button:not([disabled]), textarea, input, select, [tabindex]:not([tabindex="-1"])'

// Snapshot-driven CrowdStrike duplicate cleanup: operates only on the rows captured from the last
// successful normal CrowdStrike export (see App.jsx's crowdStrikeExportSnapshot) - never on
// whatever the live Detected Indicators state happens to contain when this modal is opened.
function CrowdStrikeDuplicateCleanupModal({ open, onClose, snapshot, onRetryExport }) {
  const [reportText, setReportText] = useState('')
  const [analysis, setAnalysis] = useState(null)
  const dialogRef = useRef(null)
  const closeButtonRef = useRef(null)
  const previouslyFocusedElementRef = useRef(null)

  useEffect(() => {
    if (!open) {
      setReportText('')
      setAnalysis(null)
      return undefined
    }

    previouslyFocusedElementRef.current = document.activeElement
    closeButtonRef.current?.focus()

    const handleKeyDown = (event) => {
      if (event.key !== 'Tab' || !dialogRef.current) {
        return
      }

      const focusableElements = Array.from(dialogRef.current.querySelectorAll(FOCUSABLE_SELECTOR))
      if (!focusableElements.length) {
        return
      }

      const firstElement = focusableElements[0]
      const lastElement = focusableElements[focusableElements.length - 1]

      if (event.shiftKey && document.activeElement === firstElement) {
        event.preventDefault()
        lastElement.focus()
      } else if (!event.shiftKey && document.activeElement === lastElement) {
        event.preventDefault()
        firstElement.focus()
      }
    }

    document.addEventListener('keydown', handleKeyDown)

    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      previouslyFocusedElementRef.current?.focus?.()
    }
  }, [open])

  if (!open) {
    return null
  }

  const hasSnapshot = Boolean(snapshot?.rows?.length)

  const handleReportTextChange = (event) => {
    setReportText(event.target.value)
    setAnalysis(null)
  }

  const handleAnalyze = () => {
    if (!hasSnapshot || !reportText.trim()) {
      return
    }

    setAnalysis(analyzeCrowdStrikeDuplicateValues(reportText, snapshot.rows))
  }

  const handleRetryExport = () => {
    if (!analysis || analysis.remainingRows.length === 0) {
      return
    }

    onRetryExport(analysis.remainingRows, analysis.matchedCount)
    onClose()
  }

  const breakdownEntries = analysis ? Object.entries(analysis.breakdownByType) : []
  const noRemainingRows = Boolean(analysis && analysis.matchedCount > 0 && analysis.remainingRows.length === 0)

  return (
    <div className="crowdstrike-duplicate-overlay" role="presentation" onClick={onClose}>
      <section
        className="card crowdstrike-duplicate-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="crowdStrikeDuplicateTitle"
        ref={dialogRef}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="crowdstrike-duplicate-header-row">
          <h2 id="crowdStrikeDuplicateTitle">Remove CrowdStrike Duplicates</h2>
          <button type="button" className="about-close-button" onClick={onClose} aria-label="Close" ref={closeButtonRef}>
            <Icon name="close" className="inline-icon" />
          </button>
        </div>

        {!hasSnapshot && (
          <p className="muted">
            No CrowdStrike export has been generated yet in this session. Export a CrowdStrike CSV
            first, then return here if CrowdStrike reports duplicates.
          </p>
        )}

        {hasSnapshot && (
          <>
            <p className="muted">
              Paste the CrowdStrike Error Report or the duplicate indicator values below.
              Indicators matching your last CrowdStrike export will be removed from the retry CSV.
            </p>

            <textarea
              className="ioc-textarea crowdstrike-duplicate-textarea"
              value={reportText}
              onChange={handleReportTextChange}
              placeholder="Paste CrowdStrike error report here..."
              aria-label="CrowdStrike error report"
            />

            <div className="button-row">
              <button type="button" className="primary" onClick={handleAnalyze} disabled={!reportText.trim()}>
                Analyze Report
              </button>
            </div>

            {analysis && (
              <div className="info-message crowdstrike-duplicate-analysis" role="status" aria-live="polite">
                {analysis.totalDetected === 0 ? (
                  <p>No indicator values were found in the pasted text.</p>
                ) : (
                  <>
                    <p>{analysis.totalDetected} indicator {analysis.totalDetected === 1 ? 'value' : 'values'} detected</p>
                    <p>{analysis.matchedCount} matched the previous export</p>
                    <p>{analysis.unmatchedCount} unmatched</p>

                    {breakdownEntries.length > 0 && (
                      <ul className="crowdstrike-duplicate-breakdown">
                        {breakdownEntries.map(([type, count]) => (
                          <li key={type}>{type.toUpperCase()}: {count}</li>
                        ))}
                      </ul>
                    )}

                    {shouldWarnDifferentCrowdStrikeImport(analysis) && (
                      <p className="crowdstrike-duplicate-warning">
                        This error report may belong to a different CrowdStrike import.
                      </p>
                    )}

                    {noRemainingRows && (
                      <p className="crowdstrike-duplicate-warning">
                        Every indicator in the previous export matched the pasted text - there is nothing left to re-export.
                      </p>
                    )}
                  </>
                )}
              </div>
            )}

            {analysis && analysis.matchedCount > 0 && analysis.remainingRows.length > 0 && (
              <div className="button-row">
                <button type="button" onClick={handleRetryExport}>
                  <Icon name="export" className="inline-icon" /> Re-export without {analysis.matchedCount} duplicates
                </button>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  )
}

export default CrowdStrikeDuplicateCleanupModal
