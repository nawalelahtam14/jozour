// سياق المصادقة (JSX) — مفصول عن api.js لأن Vite لا يسمح بـ JSX داخل ملفات .js
import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { api, getToken, setToken } from './api.js';

const AuthCtx = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(false);

  const refresh = useCallback(async () => {
    if (!getToken()) { setUser(null); setReady(true); return null; }
    try {
      const d = await api('/auth/me');
      setUser(d.user);
      return d.user;
    } catch {
      setToken(''); setUser(null); return null;
    } finally { setReady(true); }
  }, []);
  useEffect(() => { refresh(); }, [refresh]);

  const login = async (identifier, password) => {
    const d = await api('/auth/login', { method: 'POST', body: { identifier, password }, auth: false });
    setToken(d.token); setUser(d.user); setReady(true); return d.user;
  };
  const register = async (payload) => {
    const d = await api('/auth/register', { method: 'POST', body: payload, auth: false });
    setToken(d.token); setUser(d.user); setReady(true); return d.user;
  };
  const logout = () => { setToken(''); setUser(null); };

  return <AuthCtx.Provider value={{ user, setUser, ready, login, register, logout, refresh }}>{children}</AuthCtx.Provider>;
}

export const useAuth = () => useContext(AuthCtx);
