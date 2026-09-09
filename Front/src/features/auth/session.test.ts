import { describe, expect, it } from 'vitest';
import {
  clearAuthSession,
  loadAuthSession,
  saveAuthSession,
} from '@/features/auth/session';

function memoryStorage() {
  const values = new Map<string, string>();

  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  };
}

describe('auth session', () => {
  it('인증 응답을 저장하고 복원한 뒤 삭제한다', () => {
    const storage = memoryStorage();
    const session = {
      userId: 1,
      nickname: '사용자',
      accessToken: 'access-token',
    };

    saveAuthSession(session, storage);
    expect(loadAuthSession(storage)).toEqual(session);

    clearAuthSession(storage);
    expect(loadAuthSession(storage)).toBeNull();
  });

  it('손상된 저장값은 로그인 상태로 복원하지 않는다', () => {
    const storage = memoryStorage();
    storage.setItem('classet.auth', '{invalid-json');

    expect(loadAuthSession(storage)).toBeNull();
  });
});
