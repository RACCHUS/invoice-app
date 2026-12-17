import React from 'react';

// Shows a recoverable message instead of a blank page when a screen crashes.
export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error('Screen crashed:', error, info.componentStack);
  }

  componentDidUpdate(previous) {
    if (this.state.error && previous.resetKey !== this.props.resetKey) this.setState({ error: null });
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="container">
        <div className="card">
          <h2 className="section-title">Something went wrong on this screen</h2>
          <p className="form-help">Your saved data is safe. Try reloading the page; if it keeps happening, note what you clicked just before.</p>
          <p className="form-help">Details: {String(this.state.error.message || this.state.error)}</p>
          <div className="form-actions">
            <button type="button" className="btn-primary" onClick={() => window.location.reload()}>Reload</button>
            <a className="btn-secondary" href="/dashboard">Go to dashboard</a>
          </div>
        </div>
      </div>
    );
  }
}
