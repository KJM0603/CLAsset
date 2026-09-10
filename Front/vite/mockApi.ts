import type { IncomingMessage } from 'node:http';
import type { Plugin, ViteDevServer } from 'vite';

const HANDLERS_MODULE = '/src/mocks/handlers.ts';

type HandleMockRequest = (
  request: Request,
  pageSearch: string,
) => Promise<Response | null>;

async function readBody(req: IncomingMessage) {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks).toString('utf8');
}

async function toRequest(req: IncomingMessage) {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const method = req.method ?? 'GET';
  const hasBody = method !== 'GET' && method !== 'HEAD';

  return new Request(url, {
    method,
    headers: { 'Content-Type': req.headers['content-type'] ?? '' },
    body: hasBody ? await readBody(req) : undefined,
  });
}

/** 시나리오는 API 요청이 아니라 요청을 보낸 페이지 URL에 붙는다. */
function pageSearchOf(req: IncomingMessage) {
  const referer = req.headers.referer;
  if (!referer) {
    return '';
  }

  try {
    return new URL(referer).search;
  } catch {
    return '';
  }
}

/**
 * `--mode mock`에서 `/api` 요청을 개발 서버가 직접 응답한다.
 * service worker를 쓰지 않아 브라우저 상태와 무관하게 동작한다.
 */
export function mockApi(): Plugin {
  return {
    name: 'classet-mock-api',
    // 내부 proxy 미들웨어보다 먼저 등록되어야 목이 우선한다.
    configureServer(server: ViteDevServer) {
      if (server.config.mode !== 'mock') {
        return;
      }

      server.middlewares.use((req, res, next) => {
        if (!req.url?.startsWith('/api/')) {
          next();
          return;
        }

        void (async () => {
          try {
            const { handleMockRequest } = (await server.ssrLoadModule(
              HANDLERS_MODULE,
            )) as { handleMockRequest: HandleMockRequest };

            const response = await handleMockRequest(
              await toRequest(req),
              pageSearchOf(req),
            );

            if (!response) {
              next();
              return;
            }

            res.statusCode = response.status;
            response.headers.forEach((value, key) => {
              res.setHeader(key, value);
            });
            // 목 데이터를 고쳐도 브라우저가 이전 응답을 재사용하지 않게 한다.
            res.setHeader('Cache-Control', 'no-store');
            res.end(Buffer.from(await response.arrayBuffer()));
          } catch (error) {
            next(error);
          }
        })();
      });
    },
  };
}
