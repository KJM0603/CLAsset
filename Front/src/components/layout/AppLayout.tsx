import { Outlet } from 'react-router';
import AppHeader from '@/components/layout/AppHeader';

export default function AppLayout() {
  return (
    <div className="flex min-h-svh flex-col">
      <AppHeader />
      <main className="page-container flex-1 py-6">
        <Outlet />
      </main>
    </div>
  );
}
