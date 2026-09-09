import type { AuthResponse } from '@/features/auth/types';

const AUTH_SESSION_KEY = 'classet.auth';
export const AUTH_SESSION_CHANGE_EVENT = 'classet-auth-session-change';

type AuthStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function browserStorage(): AuthStorage | null {
  if (typeof window === 'undefined') {
    return null;
  }

  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function notifySessionChange() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(AUTH_SESSION_CHANGE_EVENT));
  }
}

function isAuthSession(value: unknown): value is AuthResponse {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const session = value as Partial<AuthResponse>;
  return (
    typeof session.userId === 'number' &&
    typeof session.nickname === 'string' &&
    typeof session.accessToken === 'string' &&
    session.accessToken.length > 0
  );
}

export function loadAuthSession(
  storage: AuthStorage | null = browserStorage(),
): AuthResponse | null {
  if (!storage) {
    return null;
  }

  try {
    const stored = storage.getItem(AUTH_SESSION_KEY);
    if (!stored) {
      return null;
    }

    const session: unknown = JSON.parse(stored);
    return isAuthSession(session) ? session : null;
  } catch {
    return null;
  }
}

export function saveAuthSession(
  session: AuthResponse,
  storage: AuthStorage | null = browserStorage(),
) {
  try {
    storage?.setItem(AUTH_SESSION_KEY, JSON.stringify(session));
    notifySessionChange();
  } catch {
    // 브라우저가 저장소 사용을 막아도 현재 탭 로그인은 유지한다.
  }
}

export function clearAuthSession(
  storage: AuthStorage | null = browserStorage(),
) {
  try {
    storage?.removeItem(AUTH_SESSION_KEY);
    notifySessionChange();
  } catch {
    // 저장소 접근 실패가 로그아웃 처리를 막지 않게 한다.
  }
}
