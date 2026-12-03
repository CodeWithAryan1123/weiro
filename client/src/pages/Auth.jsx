import GoogleSignIn from '../components/GoogleSignIn';
import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import styles from './Auth.module.css';
import SiteHeader from '../components/SiteHeader';
import { safeReturnTo } from '../utils/authNavigation';

export default function Auth() {
  const { pathname, state } = useLocation();
  const isRegister = pathname === '/register';
  const returnTo = safeReturnTo(state?.returnTo);
  const [form, setForm] = useState({ email: '', password: '', firstName: '', lastName: '' });
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const { signIn, signUp, loading, expired } = useAuth();
  const navigate = useNavigate();
  const submit = async (event) => {
    event.preventDefault(); setError(''); setBusy(true);
    try {
      if (isRegister) {
        await signUp(form);
        if (returnTo) navigate(returnTo, { replace: true });
        else setMessage('Check your email to verify your account.');
      } else {
        const credentials = { email: form.email, password: form.password };
        const user = await signIn(credentials);
        navigate(user.role === 'ADMIN' ? '/admin' : returnTo || '/account', { replace: true });
      }
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  };
  return <main className={styles.page}><SiteHeader /><section className={styles.card}><p className={styles.eyebrow}>Your WEIRO account</p><h1>{isRegister ? 'Create account' : 'Welcome back'}</h1><p className={styles.intro}>{isRegister ? 'Save your favourites and keep every order close.' : 'Sign in to view your orders and saved pieces.'}</p>{expired && <p role="status">Your session expired. Sign in again to continue.</p>}<form onSubmit={submit}>{isRegister && <div className={styles.row}><label>First name<input autoComplete="given-name" required value={form.firstName} onChange={(event) => setForm({ ...form, firstName: event.target.value })} /></label><label>Last name<input autoComplete="family-name" required value={form.lastName} onChange={(event) => setForm({ ...form, lastName: event.target.value })} /></label></div>}<label>Email address<input autoComplete="email" required type="email" placeholder="you@example.com" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} /></label><label>Password<input autoComplete={isRegister ? "new-password" : "current-password"} required minLength="8" type="password" placeholder={isRegister ? "At least 8 characters" : undefined} value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} /></label>{error && <p className={styles.error} role="alert">{error}</p>}{message && <p className={styles.message}>{message}</p>}<button disabled={busy || loading}>{busy ? 'Please wait...' : isRegister ? 'Create account' : 'Sign in'}</button></form>{isRegister && <Link to="/verify-email">Request a verification link</Link>}{!isRegister && <Link className={styles.forgot} to="/forgot-password">Forgot password?</Link>}<GoogleSignIn separator onSuccess={() => navigate(returnTo || '/account', { replace: true })} /><p className={styles.switch}>{isRegister ? 'Already a member?' : 'New to WEIRO?'} <Link to={isRegister ? '/login' : '/register'} state={state}>{isRegister ? 'Sign in' : 'Create an account'}</Link></p></section></main>;
}
