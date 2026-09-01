import { Component } from 'react'
import Icon from './Icon.jsx'

// React only supports error boundaries as class components - there is no hook equivalent
// (useEffect/try-catch cannot catch errors thrown during rendering).
class ErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { hasError: false }
    this.handleReload = this.handleReload.bind(this)
  }

  static getDerivedStateFromError() {
    return { hasError: true }
  }

  componentDidCatch(error, errorInfo) {
    // Preserve the existing "log real errors, never swallow them" pattern used elsewhere in
    // the app (see App.jsx's catch blocks) - this is the last line of defense, so it must not
    // go silent.
    console.error('IOC Workbench crashed:', error, errorInfo)
  }

  handleReload() {
    window.location.reload()
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children
    }

    return (
      <div className="app-shell">
        <section className="card error-banner" role="alert" aria-live="assertive">
          <h2><Icon name="info" className="inline-icon" /> Something went wrong</h2>
          <p>
            IOC Workbench hit an unexpected error and couldn&apos;t continue. Your pasted IOCs and
            uploaded files were not sent anywhere - reloading the page will return you to a clean
            session.
          </p>
          <button type="button" className="primary" onClick={this.handleReload}>
            Reload page
          </button>
        </section>
      </div>
    )
  }
}

export default ErrorBoundary
