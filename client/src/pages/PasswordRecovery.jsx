import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { forgotPassword, resendVerification, resetPassword, verifyEmail } from '../services/authApi';
import styles from './Auth.module.css';
import SiteHeader from '../components/SiteHeader';

export default function PasswordRecovery() {
  const { pathname, hash } = useLocation();
  const verifying = pathname === '/verify-email';
  const resetting = pathname === '/reset-password';
  const token = new URLSearchParams(hash.slice(1)).get('token');
  const needsToken = resetting || (verifying && token);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const label = resetting ? 'Set new password' : verifying ? (token ? 'Verify email' : 'Send verification link') : 'Send reset link';
  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      let result;
      if (resetting) result = await resetPassword({ token, password });
      else if (verifying && token) result = await verifyEmail(token);
      else result = await (verifying ? resendVerification(email) : forgotPassword(email));
      setMessage(result.message);
      setPassword('');
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }
  return <main className={styles.page}><SiteHeader /><section className={styles.card}>
    <p className={styles.eyebrow}>Account security</p>
    <h1>{resetting ? 'Reset password' : verifying ? 'Email verification' : 'Forgot password?'}</h1>
    {message ? <p role="status">{message}</p> : resetting && !token ? <p>Open your reset email or request another link.</p> :
      <form onSubmit={submit}>
        {resetting && <label>New password<input required minLength={8} type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} /></label>}
        {!needsToken && <label>Email address<input required type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} /></label>}
        {error && <p role="alert" className={styles.error}>{error}</p>}
        <button disabled={busy}>{busy ? 'Please wait...' : label}</button>
      </form>}
    {needsToken && !message && <Link to={verifying ? '/verify-email' : '/forgot-password'}>Request another link</Link>}
    <p className={styles.switch}><a href="/account">My account</a> | <Link to="/login">Sign in</Link></p>
  </section></main>;
}

