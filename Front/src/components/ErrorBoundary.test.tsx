// @vitest-environment jsdom
import { Suspense, lazy } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import ErrorBoundary from './ErrorBoundary';

afterEach(cleanup);

function Boom({ throws }: { throws: boolean }) {
  if (throws) throw new Error('Failed to fetch dynamically imported module');
  return <p>정상 화면</p>;
}

/** React가 잡힌 오류를 콘솔에 남긴다. 테스트 출력만 조용히 한다. */
function silenceReact() {
  return vi.spyOn(console, 'error').mockImplementation(() => {});
}

it('자식이 멀쩡하면 그대로 보여 준다', () => {
  render(
    <ErrorBoundary>
      <Boom throws={false} />
    </ErrorBoundary>,
  );

  expect(screen.getByText('정상 화면')).toBeTruthy();
});

it('자식이 터지면 흰 화면 대신 새로고침 버튼을 준다', () => {
  const consoleError = silenceReact();
  render(
    <ErrorBoundary>
      <Boom throws />
    </ErrorBoundary>,
  );

  expect(screen.getByRole('alert')).toBeTruthy();
  expect(screen.getByRole('button', { name: '새로고침' })).toBeTruthy();
  consoleError.mockRestore();
});

/** 배포 직후의 실제 실패 경로. lazy 청크가 404면 Suspense를 뚫고 여기까지 올라온다. */
it('청크를 받지 못한 lazy 화면도 받아 낸다', async () => {
  const consoleError = silenceReact();
  const Missing = lazy(() =>
    Promise.reject(new Error('Failed to fetch dynamically imported module')),
  );
  render(
    <ErrorBoundary>
      <Suspense fallback={<p>불러오는 중</p>}>
        <Missing />
      </Suspense>
    </ErrorBoundary>,
  );

  expect(await screen.findByRole('alert')).toBeTruthy();
  consoleError.mockRestore();
});
