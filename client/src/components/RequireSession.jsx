import { Navigate, useLocation } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { signInState } from '../utils/authNavigation';
import SiteHeader from './SiteHeader';

export default function RequireSession({ children, allowGuest = false }) {
  const location = useLocation();
  const { loading, user, sessionError, retrySession, retryAt } = useAuth();
  const [retryReady, setRetryReady] = useState(0);
  useEffect(() => {
    if (!retryAt) return;
    const timer = window.setTimeout(() => setRetryReady(retryAt), Math.max(0, retryAt - Date.now()));
    return () => window.clearTimeout(timer);
  }, [retryAt]);
  if (loading) return <main><p role="status">Checking your session…</p></main>;
  if (sessionError) return <><SiteHeader /><main>
    <p role="alert">{sessionError}</p>
    {retryAt > retryReady && <p>Retry available at {new Date(retryAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.</p>}
    <button disabled={retryAt > retryReady} onClick={retrySession}>Retry session check</button>
  </main></>;
  if (!user && !allowGuest) return <Navigate to="/login" replace state={signInState(location)} />;
  return children;
}
