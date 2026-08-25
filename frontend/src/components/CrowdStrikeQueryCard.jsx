import { useEffect, useRef, useState } from 'react'
import Icon from './Icon.jsx'

const COPY_RESET_MS = 1800
const COPY_ERROR_HIDE_MS = 2200
const COPY_ERROR_MESSAGE = 'Unable to copy query. Please try again.'

function CrowdStrikeQueryCard({ queryData, onCopySuccess }) {
  const [copied, setCopied] = useState(false)
  const [copyErrorVisible, setCopyErrorVisible] = useState(false)
  const resetTimerRef = useRef(null)
  const copyErrorTimerRef = useRef(null)

  useEffect(() => () => {
    if (resetTimerRef.current) {
      clearTimeout(resetTimerRef.current)
    }
    if (copyErrorTimerRef.current) {
      clearTimeout(copyErrorTimerRef.current)
    }
  }, [])

  const copyQuery = async () => {
    try {
      await navigator.clipboard.writeText(queryData.query)
      setCopied(true)
      onCopySuccess?.()

      if (resetTimerRef.current) {
        clearTimeout(resetTimerRef.current)
      }

      resetTimerRef.current = setTimeout(() => {
        setCopied(false)
      }, COPY_RESET_MS)
    } catch {
      setCopyErrorVisible(true)

      if (copyErrorTimerRef.current) {
        clearTimeout(copyErrorTimerRef.current)
      }

      copyErrorTimerRef.current = setTimeout(() => {
        setCopyErrorVisible(false)
      }, COPY_ERROR_HIDE_MS)
    }
  }

  return (
    <article className="card kql-card" aria-live="polite">
      <div className="section-header">
        <h2>Advanced Event Search Query</h2>
        <div className="kql-copy-actions">
          {copied && <span className="kql-copy-confirmation">Copied!</span>}
          <button type="button" onClick={copyQuery}>
            <Icon name="copy" className="inline-icon" /> {copied ? 'Copied ✓' : 'Copy Query'}
          </button>
        </div>
      </div>
      <p className="muted">Search all detected indicators in CrowdStrike Advanced Event Search.</p>
      <pre className="query-block query-block-single-line">{queryData.query}</pre>
      {copyErrorVisible && (
        <div className="copy-toast copy-toast-error" role="status" aria-live="polite">
          {COPY_ERROR_MESSAGE}
        </div>
      )}
    </article>
  )
}

export default CrowdStrikeQueryCard