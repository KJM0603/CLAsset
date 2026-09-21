import { Navigate, Outlet, useLocation } from 'react-router';
import { useAuth } from '@/features/auth/AuthProvider';
import { redirectAfterLoginState } from '@/features/auth/redirectAfterLogin';

export default function AuthenticatedRoute() {
  const { session } = useAuth();
  const location = useLocation();
  return session ? (
    <Outlet />
  ) : (
    // 보려던 자리를 실어 보낸다. 로그인만 하고 홈으로 떨어지면 공유받은 링크를 다시 찾아야 한다.
    <Navigate to="/login" replace state={redirectAfterLoginState(location)} />
  );
}
