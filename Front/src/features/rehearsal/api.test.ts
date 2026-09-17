import { afterEach, describe, expect, it, vi } from 'vitest';
import { getRehearsalAssets } from './api';

const fetchMock = vi.fn<typeof fetch>();

afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
});

describe('rehearsal API', () => {
  it('종목 조회에 유형과 분석 시작일·종료일을 모두 전송한다', async () => {
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockResolvedValue(Response.json([]));
    const controller = new AbortController();

    await getRehearsalAssets(
      'ETF',
      '2020-01-01',
      '2025-01-01',
      controller.signal,
    );

    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      '/api/rehearsal/asset?type=ETF&startDate=2020-01-01&endDate=2025-01-01',
    );
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({
      signal: controller.signal,
    });
  });
});
