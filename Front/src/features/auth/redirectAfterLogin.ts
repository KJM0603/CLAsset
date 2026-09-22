export interface RedirectAfterLoginState {
  redirectAfterLogin: string;
}

/**
 * 로그인 화면으로 보낼 때 어디서 왔는지 같이 싣는다.
 * 결과 공유 링크처럼 깊은 주소로 바로 들어온 사람을 로그인 뒤 그 화면으로 돌려보내기 위한 것이다.
 */
export function redirectAfterLoginState(location: {
  pathname: string;
  search: string;
}): RedirectAfterLoginState {
  return { redirectAfterLogin: `${location.pathname}${location.search}` };
}

/**
 * 로그인 뒤 돌아갈 자리. 없거나 앱 밖을 가리키면 null이라 부르는 쪽이 기본 화면으로 보낸다.
 * //evil.test 와 /\evil.test 는 브라우저가 다른 사이트 주소로 읽으므로 걸러 낸다.
 */
export function readRedirectAfterLogin(state: unknown): string | null {
  if (typeof state !== 'object' || state === null) return null;
  const target = (state as Partial<RedirectAfterLoginState>).redirectAfterLogin;
  if (typeof target !== 'string' || !target.startsWith('/')) return null;
  return target.startsWith('//') || target.startsWith('/\\') ? null : target;
}
