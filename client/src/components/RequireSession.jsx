import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { signInState } from '../utils/authNavigation';
import SiteHeader from './SiteHeader';

export default function RequireSession({ children, allowGuest = false }) {
  const location = useLocation();
  const { loading, user, sessionError, retrySession } = useAuth();
  if (loading) return <main><p role="status">Checking your session…</p></main>;
  if (sessionError) return <><SiteHeader /><main>
    <p role="alert">{sessionError}</p>
    <button onClick={retrySession}>Retry session check</button>
  </main></>;
  if (!user && !allowGuest) return <Navigate to="/login" replace state={signInState(location)} />;
  return children;
}
