import { afterEach, expect, it, vi } from 'vitest';
import { runChapter3Backtest } from '@/features/learning/api';
import { mockChapter3Backtest } from '@/mocks/data/chapter3';
import { handleLearningRequest } from '@/mocks/handlers/learning';
import { postLearningTutorTurn } from './learningApi';

afterEach(() => vi.unstubAllGlobals());

it('keeps the original backtest response and adds the opaque server token', async () => {
  const fetch = vi.fn().mockResolvedValue(
    Response.json({
      execution: mockChapter3Backtest,
      tutorToken: 'owned-token',
    }),
  );
  vi.stubGlobal('fetch', fetch);
  const allocation = {
    etf: [],
    stocks: [],
    bondAmount: 0,
    goldAmount: 0,
    cashAmount: 10000000,
  };
  const result = await runChapter3Backtest('SCENARIO_01', allocation);
  expect(result.result).toEqual(mockChapter3Backtest.result);
  expect(result.tutorToken).toBe('owned-token');
  expect(fetch.mock.calls[0]![0]).toBe(
    '/api/tutor/learning/backtests/SCENARIO_01',
  );
  expect(JSON.parse(fetch.mock.calls[0]![1].body)).toEqual(allocation);
});

it('sends the C3 result handle instead of browser result numbers', async () => {
  const fetch = vi.fn().mockResolvedValue(Response.json({}));
  vi.stubGlobal('fetch', fetch);
  await postLearningTutorTurn(
    {
      mode: 'C3_RESULT',
      scenarioId: 'SCENARIO_01',
      resultToken: 'owned-token',
    },
    '수익률은 어떤 뜻인가요?',
    [],
    new AbortController().signal,
  );
  expect(JSON.parse(fetch.mock.calls[0]![1].body)).toEqual({
    mode: 'C3_RESULT',
    scenarioId: 'SCENARIO_01',
    resultToken: 'owned-token',
    message: '수익률은 어떤 뜻인가요?',
    prior: [],
  });
});

it('supports the new backtest envelope in local mock mode without pretending AI is live', async () => {
  const capability = await handleLearningRequest(
    new Request('http://localhost/api/tutor/learning/capabilities'),
    null,
  );
  expect(await capability!.json()).toEqual({ tutorAvailable: false });
  const result = await handleLearningRequest(
    new Request('http://localhost/api/tutor/learning/backtests/SCENARIO_01', {
      method: 'POST',
    }),
    null,
  );
  expect(await result!.json()).toEqual({
    execution: mockChapter3Backtest,
    tutorToken: null,
  });
});

it('roundtrips an optional search topic without adding facts to the request', async () => {
  const fetch = vi.fn().mockResolvedValue(Response.json({}));
  vi.stubGlobal('fetch', fetch);
  await postLearningTutorTurn(
    { mode: 'C1', pageId: 'C1-01' },
    '왜요?',
    [],
    new AbortController().signal,
    '채권 원금 보장',
  );
  expect(JSON.parse(fetch.mock.calls[0]![1].body)).toEqual({
    mode: 'C1',
    pageId: 'C1-01',
    message: '왜요?',
    prior: [],
    searchTopic: '채권 원금 보장',
  });
});
