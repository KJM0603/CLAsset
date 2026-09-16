import { Suspense } from 'react';
import { Outlet, useLocation } from 'react-router';
import AppHeader from '@/components/layout/AppHeader';
import AppBottomNav from '@/components/layout/AppBottomNav';
import Spinner from '@/components/ui/Spinner';
import { useAuth } from '@/features/auth/AuthProvider';

export default function AppLayout() {
  const { pathname } = useLocation();
  const { session } = useAuth();
  const showBottomNav =
    Boolean(session) &&
    ['/home', '/learning', '/rehearsal', '/mypage'].some(
      (path) => pathname === path || pathname.startsWith(`${path}/`),
    );
  return (
    <div className="flex min-h-svh flex-col">
      <AppHeader />
      <main
        className={`page-container flex-1 py-6 ${showBottomNav ? 'pb-[calc(5rem+env(safe-area-inset-bottom))] lg:pb-6' : ''}`}
      >
        {/* 라우트 조각을 받아오는 동안 헤더·하단 내비는 남기고 본문만 바꾼다. */}
        <Suspense
          fallback={
            <div className="py-20 text-center">
              <Spinner
                size="lg"
                label="화면을 불러오는 중"
                className="mx-auto"
              />
            </div>
          }
        >
          <Outlet />
        </Suspense>
      </main>
      {showBottomNav && <AppBottomNav />}
    </div>
  );
}
