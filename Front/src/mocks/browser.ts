import { setupWorker } from 'msw/browser';
import { handlers } from '@/mocks/handlers';

const worker = setupWorker(...handlers);

export function startMockWorker() {
  return worker.start({ onUnhandledRequest: 'bypass' });
}
