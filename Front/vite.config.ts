import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath, URL } from 'node:url';
import { mockApi } from './vite/mockApi';

export default defineConfig({
  plugins: [react(), tailwindcss(), mockApi()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  test: {
    setupFiles: ['./src/test/setup.ts'],
    // jsdom에서 ApexCharts는 그릴 수 없다. 래퍼만 스텁으로 바꿔 화면 테스트를 살린다.
    alias: [
      {
        find: '@/components/ui/chart/ApexChart',
        replacement: fileURLToPath(
          new URL('./src/test/apexChartStub.tsx', import.meta.url),
        ),
      },
    ],
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': {
        target: 'http://localhost:8080',
        changeOrigin: true,
        proxyTimeout: 35_000,
      },
    },
  },
});
