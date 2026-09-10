import { Outlet, useLocation } from 'react-router';
import AppHeader from '@/components/layout/AppHeader';
import AppBottomNav from '@/components/layout/AppBottomNav';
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
        <Outlet />
      </main>
      {showBottomNav && <AppBottomNav />}
    </div>
  );
}
