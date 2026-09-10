import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import {
  AUTH_SESSION_CHANGE_EVENT,
  clearAuthSession,
  loadAuthSession,
  saveAuthSession,
} from '@/features/auth/session';
import type { AuthResponse } from '@/features/auth/types';

interface AuthContextValue {
  session: AuthResponse | null;
  authenticate: (session: AuthResponse) => void;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState(loadAuthSession);

  useEffect(() => {
    const syncSession = () => setSession(loadAuthSession());
    window.addEventListener('storage', syncSession);
    window.addEventListener(AUTH_SESSION_CHANGE_EVENT, syncSession);

    return () => {
      window.removeEventListener('storage', syncSession);
      window.removeEventListener(AUTH_SESSION_CHANGE_EVENT, syncSession);
    };
  }, []);

  const authenticate = (nextSession: AuthResponse) => {
    saveAuthSession(nextSession);
    setSession(nextSession);
  };

  const logout = () => {
    clearAuthSession();
    setSession(null);
  };

  return (
    <AuthContext value={{ session, authenticate, logout }}>
      {children}
    </AuthContext>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth는 AuthProvider 안에서 사용해야 합니다.');
  }
  return context;
}
