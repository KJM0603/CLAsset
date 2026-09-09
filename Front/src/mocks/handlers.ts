import type { RequestHandler } from 'msw';
import { testHandlers } from '@/mocks/handlers/test';

export const handlers: RequestHandler[] = [...testHandlers];
