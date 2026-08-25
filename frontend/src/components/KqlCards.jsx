import { useEffect, useRef, useState } from 'react'

import { getVisibleKqlCards } from '../services/kqlCardsPresentation.js'
import Icon from './Icon.jsx'

const KQL_COPY_RESET_MS = 1800
const KQL_COPY_ERROR_HIDE_MS = 2200
const KQL_COPY_ERROR_MESSAGE = 'Unable to copy query. Please try again.'

function KqlCards({ queries, onQueryCopied }) {
  const [copiedByCard, setCopiedByCard] = useState({})
  const [copyErrorVisible, setCopyErrorVisible] = useState(false)
  const copyResetTimersRef = useRef({})
  const copyErrorTimerRef = useRef(null)
  const queryCards = queries ? getVisibleKqlCards(queries) : []

  useEffect(() => {
    const timers = copyResetTimersRef.current

    return () => {
      Object.values(timers).forEach(clearTimeout)
      if (copyErrorTimerRef.current) {
        clearTimeout(copyErrorTimerRef.current)
      }
    }
  }, [])

  if (!queryCards.length) {
    return null
  }

  const copyQuery = async (cardKey, queryText) => {
    try {
      await navigator.clipboard.writeText(queryText)
      onQueryCopied?.()
      setCopiedByCard((current) => ({
        ...current,
        [cardKey]: true,
      }))

      if (copyResetTimersRef.current[cardKey]) {
        clearTimeout(copyResetTimersRef.current[cardKey])
      }

      copyResetTimersRef.current[cardKey] = setTimeout(() => {
        setCopiedByCard((current) => ({
          ...current,
          [cardKey]: false,
        }))
      }, KQL_COPY_RESET_MS)
    } catch {
      setCopyErrorVisible(true)

      if (copyErrorTimerRef.current) {
        clearTimeout(copyErrorTimerRef.current)
      }

      copyErrorTimerRef.current = setTimeout(() => {
        setCopyErrorVisible(false)
      }, KQL_COPY_ERROR_HIDE_MS)
    }
  }

  return (
    <section className="kql-grid">
      {queryCards.map((card) => (
        <article key={card.key} className="card kql-card">
          <div className="section-header">
            <h2>{card.title}</h2>
            <div className="kql-copy-actions">
              {copiedByCard[card.key] && <span className="kql-copy-confirmation">Copied!</span>}
              <button type="button" onClick={() => copyQuery(card.key, card.query)}>
                <Icon name="copy" className="inline-icon" /> {copiedByCard[card.key] ? 'Copied ✓' : 'Copy KQL'}
              </button>
            </div>
          </div>
          <pre className="query-block">{card.query}</pre>
        </article>
      ))}
      {copyErrorVisible && (
        <div className="copy-toast copy-toast-error" role="status" aria-live="polite">
          {KQL_COPY_ERROR_MESSAGE}
        </div>
      )}
    </section>
  )
}

export default KqlCards
