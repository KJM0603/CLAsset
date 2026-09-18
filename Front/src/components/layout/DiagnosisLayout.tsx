import { Suspense } from 'react';
import { Outlet } from 'react-router';

import Spinner from '@/components/ui/Spinner';
import '@/components/layout/DiagnosisLayout.css';

export default function DiagnosisLayout() {
  return (
    <div className="min-h-svh bg-tint-weak">
      <Suspense
        fallback={
          <div className="grid min-h-svh place-items-center">
            <Spinner size="lg" label="화면을 불러오는 중" />
          </div>
        }
      >
        <Outlet />
      </Suspense>
    </div>
  );
}
