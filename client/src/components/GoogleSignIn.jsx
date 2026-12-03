import { useEffect, useRef, useState } from 'react';
import { request } from '../services/httpClient';
import { useAuth } from '../context/AuthContext';
import styles from './GoogleSignIn.module.css';

let sdk;
function loadGoogle() {
  if (window.google?.accounts?.id) return Promise.resolve(window.google.accounts.id);
  if (!sdk) sdk = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    const fail = () => {
      window.clearTimeout(timer);
      script.remove();
      reject(new Error('Could not reach Google sign-in. Check your connection and try again.'));
    };
    const timer = window.setTimeout(fail, 15000);
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.onload = () => {
      window.clearTimeout(timer);
      if (window.google?.accounts?.id) resolve(window.google.accounts.id);
      else fail();
    };
    script.onerror = fail;
    document.head.appendChild(script);
  }).catch(error => { sdk = undefined; throw error; });
  return sdk;
}

export default function GoogleSignIn({ link = false, separator = false, onSuccess }) {
  const { signInGoogle } = useAuth();
  const actions = useRef();
  actions.current = { signInGoogle, onSuccess };
  const target = useRef(null);
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    let resize;
    let buttonTimer;
    const element = target.current;
    async function start() {
      const config = await request('/auth/google/config', { refresh: false });
      if (!active) return;
      if (!config.enabled) { setLoading(false); return; }
      const google = await loadGoogle();
      if (!active) return;
      const { clientId, nonce } = await request('/auth/google/challenge', { method: 'POST', refresh: false });
      if (!active) return;
      google.initialize({ client_id: clientId, nonce, callback: async ({ credential }) => {
        if (!active) return;
        try {
          if (link) await request('/auth/google/link', { method: 'POST', body: JSON.stringify({ credential }) });
          else await actions.current.signInGoogle(credential);
          if (active) {
            resize?.disconnect();
            window.clearTimeout(buttonTimer);
            element.replaceChildren();
            setReady(false);
            setError('');
            setMessage(link ? 'Google account linked.' : 'Signed in.');
            actions.current.onSuccess?.();
          }
        } catch (err) { if (active) setError(err.message); }
      } });
      let renderedWidth = 0;
      const render = () => {
        const width = Math.min(element.clientWidth, 400);
        if (!active || !width || width === renderedWidth) return;
        renderedWidth = width;
        element.replaceChildren();
        google.renderButton(element, {
          type: 'standard', text: 'continue_with', size: 'large', theme: 'outline',
          shape: 'pill', logo_alignment: 'left', width: String(width),
        });
        window.clearTimeout(buttonTimer);
        buttonTimer = window.setTimeout(() => {
          if (active && !element.querySelector('iframe, button, [role="button"]')) {
            setReady(false);
            setError('Google sign-in is unavailable. Please try again.');
          }
        }, 10000);
      };
      render();
      resize = new ResizeObserver(render);
      resize.observe(element);
      setReady(true);
      setLoading(false);
    }
    start().catch(err => {
      if (!active) return;
      setLoading(false);
      setError(navigator.onLine ? err.message : 'You’re offline. Reconnect to use Google sign-in.');
    });
    return () => { active = false; window.clearTimeout(buttonTimer); resize?.disconnect(); element.replaceChildren(); };
  }, [attempt, link]);
  return <div className={styles.signIn}>
    {separator && (loading || ready || error) && <div className={styles.separator}>or</div>}
    {loading && <p className={styles.status} role="status">Loading Google sign-in…</p>}
    <div className={styles.buttonSlot} ref={target} />{message && <p role="status">{message}</p>}
    {error && <div className={styles.status} role="alert">{error}
      <button type="button" onClick={() => { setError(''); setReady(false); setLoading(true); setAttempt(n => n + 1); }}>Retry Google sign-in</button>
    </div>}
  </div>;
}
