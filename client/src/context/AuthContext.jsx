import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import * as authApi from '../services/authApi';
import { sessionChanged } from '../services/httpClient';

const AuthContext = createContext(null);
const pending = { user: null, loading: true, sessionError: null, expired: false, retryAt: 0 };

export function AuthProvider({ children }) {
  const [session, setSession] = useState(pending);
  const [attempt, setAttempt] = useState(0);
  const version = useRef(0);
  const tryAgainAt = useRef(0);

  useEffect(() => {
    let active = true;
    const current = version.current;
    const settle = next => {
      if (active && current === version.current) setSession({ ...pending, loading: false, ...next });
    };
    authApi.getCurrentUser()
      .then(user => settle({ user }))
      .catch(error => {
        if (error.status === 401) settle({ expired: error.session !== 'guest' });
        else if (error.status === 429) {
          const seconds = Math.max(1, error.retryAfter || 60);
          tryAgainAt.current = Date.now() + seconds * 1000;
          settle({ sessionError: 'Too many session checks. Please wait before trying again.', retryAt: tryAgainAt.current });
        }
        else settle({ sessionError: 'Unable to check your session. Check your connection and try again.' });
      });
    return () => { active = false; };
  }, [attempt]);

  useEffect(() => {
    const expire = () => setSession(previous => previous.user
      ? { ...pending, loading: false, expired: true }
      : previous);
    window.addEventListener('session-expired', expire);
    return () => window.removeEventListener('session-expired', expire);
  }, []);

  const value = useMemo(() => {
    const setIdentity = user => {
      version.current += 1;
      sessionChanged();
      setSession({ ...pending, user, loading: false });
      return user;
    };
    return {
      ...session,
      retrySession: () => {
        if (Date.now() < tryAgainAt.current) return;
        setSession(pending);
        setAttempt(previous => previous + 1);
      },
      signIn: async data => setIdentity((await authApi.login(data)).user),
      signInGoogle: async credential => setIdentity((await authApi.googleLogin(credential)).user),
      signUp: async data => setIdentity((await authApi.register(data)).user),
      signOut: async () => { await authApi.logout(); setIdentity(null); },
      saveProfile: async data => {
        const user = await authApi.updateProfile(data);
        setSession(previous => previous.user?.id === user.id ? { ...previous, user } : previous);
        return user;
      },
    };
  }, [session]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider');
  return context;
}
