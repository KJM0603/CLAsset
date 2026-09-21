import { expect, it } from 'vitest';
import {
  readRedirectAfterLogin,
  redirectAfterLoginState,
} from './redirectAfterLogin';

it('보려던 경로와 검색 문자열을 함께 싣는다', () => {
  expect(
    redirectAfterLoginState({
      pathname: '/rehearsal/result/12/issues/3',
      search: '?issueDataVersion=v2',
    }),
  ).toEqual({
    redirectAfterLogin: '/rehearsal/result/12/issues/3?issueDataVersion=v2',
  });
});

it('실어 보낸 경로를 그대로 돌려준다', () => {
  const state = redirectAfterLoginState({
    pathname: '/rehearsal/result/12',
    search: '',
  });

  expect(readRedirectAfterLogin(state)).toBe('/rehearsal/result/12');
});

it('없거나 모양이 아니면 null이라 부르는 쪽이 홈으로 보낸다', () => {
  expect(readRedirectAfterLogin(null)).toBeNull();
  expect(readRedirectAfterLogin(undefined)).toBeNull();
  expect(readRedirectAfterLogin({})).toBeNull();
  expect(readRedirectAfterLogin({ redirectAfterLogin: 42 })).toBeNull();
  // 진단 회원가입 흐름이 쓰는 state와 섞여도 서로 건드리지 않는다.
  expect(
    readRedirectAfterLogin({
      diagnosisSignupIntent: { action: 'START_LEARNING' },
    }),
  ).toBeNull();
});

it('앱 밖을 가리키는 값은 받지 않는다', () => {
  // 브라우저가 //와 /\ 를 다른 사이트 주소로 읽는다.
  expect(
    readRedirectAfterLogin({ redirectAfterLogin: '//evil.test' }),
  ).toBeNull();
  expect(
    readRedirectAfterLogin({ redirectAfterLogin: '/\\evil.test' }),
  ).toBeNull();
  expect(
    readRedirectAfterLogin({ redirectAfterLogin: 'https://evil.test' }),
  ).toBeNull();
});
