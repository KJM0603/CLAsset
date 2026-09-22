// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { mockResultInterpretation } from '@/mocks/handlers/interpretation';
import { getResultInterpretation } from './api';
import { useResultInterpretation } from './useResultInterpretation';

vi.mock('./api');

afterEach(() => vi.resetAllMocks());

it('열기 전에는 조회하지 않고, 처음 열 때 한 번만 조회한다', async () => {
  vi.mocked(getResultInterpretation).mockResolvedValue(
    mockResultInterpretation,
  );
  const { result, rerender } = renderHook(
    ({ open }) => useResultInterpretation(1, open),
    { initialProps: { open: false } },
  );

  expect(result.current.state.status).toBe('idle');
  expect(getResultInterpretation).not.toHaveBeenCalled();

  rerender({ open: true });
  expect(result.current.state.status).toBe('loading');
  await waitFor(() => expect(result.current.state.status).toBe('success'));

  // 닫았다 다시 열어도 받은 해석을 그대로 쓴다.
  rerender({ open: false });
  rerender({ open: true });
  expect(result.current.state).toEqual({
    status: 'success',
    data: mockResultInterpretation,
  });
  expect(getResultInterpretation).toHaveBeenCalledTimes(1);
  expect(getResultInterpretation).toHaveBeenCalledWith(
    1,
    expect.any(AbortSignal),
  );
});

it('실패하면 오류를 알리고 retry로 다시 조회한다', async () => {
  vi.mocked(getResultInterpretation)
    .mockRejectedValueOnce(new Error('해석 연결 실패'))
    .mockResolvedValueOnce(mockResultInterpretation);
  const { result } = renderHook(() => useResultInterpretation(1, true));

  await waitFor(() =>
    expect(result.current.state).toEqual({
      status: 'error',
      error: '해석 연결 실패',
    }),
  );
  act(() => result.current.retry());
  await waitFor(() => expect(result.current.state.status).toBe('success'));
  expect(getResultInterpretation).toHaveBeenCalledTimes(2);
});

it('다른 포트폴리오의 해석이 오면 보여주지 않는다', async () => {
  vi.mocked(getResultInterpretation).mockResolvedValue({
    ...mockResultInterpretation,
    portfolioId: 2,
  });
  const { result } = renderHook(() => useResultInterpretation(1, true));

  await waitFor(() => expect(result.current.state.status).toBe('error'));
});

it('화면을 떠나면 진행 중인 조회를 취소한다', () => {
  vi.mocked(getResultInterpretation).mockReturnValue(new Promise(() => {}));
  const { unmount } = renderHook(() => useResultInterpretation(1, true));
  const signal = vi.mocked(getResultInterpretation).mock.calls[0]?.[1];

  expect(signal?.aborted).toBe(false);
  unmount();
  expect(signal?.aborted).toBe(true);
});
