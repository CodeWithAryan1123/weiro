import { Component } from 'react';
import { Link } from 'react-router-dom';

export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    console.error('ErrorBoundary caught:', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <main style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: '60vh', textAlign: 'center', padding: '2rem', fontFamily: 'var(--font-body, sans-serif)' }}>
          <h1 style={{ fontSize: '1.5rem', marginBottom: '0.75rem' }}>Something went wrong</h1>
          <p style={{ color: '#888', marginBottom: '1.5rem', maxWidth: '400px' }}>
            We encountered an unexpected error. Please try refreshing the page.
          </p>
          <div style={{ display: 'flex', gap: '1rem' }}>
            <button onClick={() => { this.setState({ hasError: false, error: null }); window.location.reload(); }} style={{ padding: '0.6rem 1.5rem', background: '#252522', color: '#fff', border: 'none', cursor: 'pointer' }}>
              Refresh page
            </button>
            <Link to="/" style={{ padding: '0.6rem 1.5rem', border: '1px solid #252522', color: '#252522', textDecoration: 'none' }} onClick={() => this.setState({ hasError: false, error: null })}>
              Go home
            </Link>
          </div>
        </main>
      );
    }
    return this.props.children;
  }
}
