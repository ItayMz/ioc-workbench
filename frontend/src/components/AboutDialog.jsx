import Icon from './Icon.jsx'

function AboutDialog({ open, onClose }) {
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
        onClick={(event) => event.stopPropagation()}
      >
        <div className="about-header-row">
          <div>
            <p className="eyebrow">Built for SOC Operations</p>
            <h2 id="aboutTitle"><Icon name="about" className="inline-icon" /> IOC Workbench</h2>
            <p className="muted">Version 1.3</p>
          </div>
          <button type="button" className="about-close-button" onClick={onClose} aria-label="Close">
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
