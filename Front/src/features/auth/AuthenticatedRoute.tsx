import { Navigate, Outlet } from 'react-router';
import { useAuth } from '@/features/auth/AuthProvider';

export default function AuthenticatedRoute() {
  const { session } = useAuth();
  return session ? <Outlet /> : <Navigate to="/login" replace />;
}
