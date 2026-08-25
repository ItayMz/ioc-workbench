import Icon from './Icon.jsx'

function InfrastructureWarningBanner({ count, overriddenCount = 0, onReview }) {
  if (!count) {
    return null
  }

  const countLabel = count === 1 ? 'IP address' : 'IP addresses'
  const excludedCount = count - overriddenCount

  return (
    <section className="card infrastructure-warning-banner" role="status" aria-live="polite">
      <p className="infrastructure-warning-banner-title">
        <Icon name="info" className="inline-icon" /> Shared infrastructure detected
      </p>
      <p className="muted infrastructure-warning-banner-body">
        {count} {countLabel} were identified as shared infrastructure and are excluded from blocking exports by default. Review the flagged indicators before exporting.
      </p>
      {overriddenCount > 0 && (
        <p className="muted infrastructure-warning-banner-status">
          {excludedCount} excluded · {overriddenCount} manually included
        </p>
      )}
      <button type="button" className="infrastructure-warning-banner-action" onClick={onReview}>
        Review flagged IPs
      </button>
    </section>
  )
}

export default InfrastructureWarningBanner

