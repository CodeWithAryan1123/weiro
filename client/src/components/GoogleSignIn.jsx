import { useEffect, useRef, useState } from 'react';
import { request } from '../services/httpClient';
import { useAuth } from '../context/AuthContext';

let sdk;
function loadGoogle() {
  if (window.google?.accounts?.id) return Promise.resolve(window.google.accounts.id);
  if (!sdk) sdk = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    const fail = () => {
      window.clearTimeout(timer);
      script.remove();
      reject(new Error('Google sign-in could not load.'));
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

export default function GoogleSignIn({ link = false, onSuccess }) {
  const { signInGoogle } = useAuth();
  const actions = useRef();
  actions.current = { signInGoogle, onSuccess };
  const target = useRef(null);
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  useEffect(() => {
    let active = true;
    const element = target.current;
    async function start() {
      const config = await request('/auth/google/config', { refresh: false });
      if (!active || !config.enabled) return;
      const google = await loadGoogle();
      if (!active) return;
      const { clientId, nonce } = await request('/auth/google/challenge', { method: 'POST', refresh: false });
      if (!active) return;
      google.initialize({ client_id: clientId, nonce, callback: async ({ credential }) => {
        if (!active) return;
        try {
          if (link) await request('/auth/google/link', { method: 'POST', body: JSON.stringify({ credential }) });
          else await actions.current.signInGoogle(credential);
          if (active) { element.replaceChildren(); setMessage(link ? 'Google account linked.' : 'Signed in.'); actions.current.onSuccess?.(); }
        } catch (err) { if (active) setError(err.message); }
      } });
      google.renderButton(element, { type: 'standard', text: 'continue_with', size: 'large' });
    }
    start().catch(err => { if (active) setError(err.message); });
    return () => { active = false; element.replaceChildren(); };
  }, [attempt, link]);
  return <div><div ref={target} />{message && <p role="status">{message}</p>}
    {error && <p role="alert">{error} <button type="button" onClick={() => { setError(''); setAttempt(n => n + 1); }}>Retry Google sign-in</button></p>}
  </div>;
}
