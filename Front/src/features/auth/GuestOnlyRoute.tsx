import { Navigate, Outlet } from 'react-router';
import { useAuth } from '@/features/auth/AuthProvider';

export default function GuestOnlyRoute() {
  const { session } = useAuth();
  return session ? <Navigate to="/diagnosis" replace /> : <Outlet />;
}
