import { beforeEach, expect, it, vi } from 'vitest';

const { start } = vi.hoisted(() => ({
  start: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('msw/browser', () => ({
  setupWorker: () => ({ start }),
}));

import { startMockWorker } from '@/mocks/browser';

beforeEach(() => start.mockClear());

it('bypasses requests without a mock handler', async () => {
  await startMockWorker();

  expect(start).toHaveBeenCalledWith({ onUnhandledRequest: 'bypass' });
});
