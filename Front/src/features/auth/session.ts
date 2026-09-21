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

/*
 * 로그인 시간이 지나 끊겼다는 표시. 로그인 화면이 한 번 읽고 지운다.
 * 이 탭에서만 쓰고 끝나는 값이라 저장소에 남기지 않는다. 남기면 새로고침한 뒤나
 * 다른 탭에서 엉뚱하게 뜨고, 저장소가 막힌 브라우저 예외 처리까지 따라붙는다.
 */
let sessionExpired = false;

/** 401로 세션을 지울 때만 부른다. 로그아웃 버튼으로 나갈 때는 안내할 것이 없다. */
export function markSessionExpired() {
  sessionExpired = true;
}

export function wasSessionExpired() {
  return sessionExpired;
}

export function clearSessionExpired() {
  sessionExpired = false;
}
