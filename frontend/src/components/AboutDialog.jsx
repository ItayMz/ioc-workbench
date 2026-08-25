import { useEffect, useRef } from 'react'
import Icon from './Icon.jsx'

const FOCUSABLE_SELECTOR = 'a[href], button:not([disabled]), textarea, input, select, [tabindex]:not([tabindex="-1"])'

function AboutDialog({ open, onClose }) {
  const dialogRef = useRef(null)
  const closeButtonRef = useRef(null)
  const previouslyFocusedElementRef = useRef(null)

  useEffect(() => {
    if (!open) {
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

  return (
    <div className="about-overlay" role="presentation" onClick={onClose}>
      <section
        className="about-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="aboutTitle"
        ref={dialogRef}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="about-header-row">
          <div>
            <p className="eyebrow">Built for SOC Operations</p>
            <h2 id="aboutTitle"><Icon name="about" className="inline-icon" /> IOC Workbench</h2>
            <p className="muted">Version 1.3</p>
          </div>
          <button type="button" className="about-close-button" onClick={onClose} aria-label="Close" ref={closeButtonRef}>
            <Icon name="close" className="inline-icon" />
          </button>
        </div>

        <div className="about-section">
          <h3>Supported Platforms</h3>
          <p>✓ <Icon name="defender" className="inline-icon" /> Microsoft Defender</p>
          <p>✓ <Icon name="crowdstrike" className="inline-icon" /> CrowdStrike Falcon</p>
          <p>✓ <Icon name="qradar" className="inline-icon" /> IBM QRadar</p>
        </div>

        <div className="about-section">
          <h3><Icon name="keyboard" className="inline-icon" /> Keyboard Shortcuts</h3>
          <p><strong>Ctrl + Enter</strong> Analyze IOCs</p>
          <p><strong>Ctrl + Shift + U</strong> Open File Picker</p>
          <p><strong>Esc</strong> Clear</p>
        </div>

        <div className="about-section">
          <h3>Developed by</h3>
          <p>Itay Mazor</p>
        </div>

        <div className="about-section">
          <h3>About the Author</h3>
          <p>Designed and built by Itay Mazor.</p>
          <p>SOC Analyst focused on practical Security Operations, workflow automation, and analyst-first tooling.</p>
          <p className="muted">Explore the complete project case study, engineering decisions, and additional Security Operations projects.</p>
          <a
            className="footer-link-button about-author-link"
            href="https://itay-portfolio-tau.vercel.app/"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Explore Itay Mazor's portfolio"
          >
            Explore Portfolio ↗
          </a>
        </div>
      </section>
    </div>
  )
}

export default AboutDialog
