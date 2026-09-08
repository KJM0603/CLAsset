import { Outlet } from 'react-router';

export default function AppLayout() {
  return (
    <main className="page-container py-10 md:py-16">
      <Outlet />
    </main>
  );
}
