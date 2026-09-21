import { Navigate, Outlet, useLocation } from 'react-router';
import { useAuth } from '@/features/auth/AuthProvider';
import { readRedirectAfterLogin } from '@/features/auth/redirectAfterLogin';
import {
  diagnosisSignupState,
  readDiagnosisSignupIntent,
} from '@/features/diagnosis/signupIntent';

/**
 * 로그인에 성공하면 세션이 먼저 들어오고 주소는 아직 /login이라, 로그인 화면이 스스로 옮겨 가기 전에
 * 여기가 한 번 돌아 목적지를 정한다. 그래서 돌아갈 자리를 로그인 화면과 같은 규칙으로 읽어야 한다.
 */
export default function GuestOnlyRoute() {
  const { session } = useAuth();
  const { state } = useLocation();

  if (!session) return <Outlet />;

  const diagnosisIntent = readDiagnosisSignupIntent(state);
  if (diagnosisIntent) {
    return (
      <Navigate
        to="/auth/continue"
        replace
        state={diagnosisSignupState(diagnosisIntent)}
      />
    );
  }
  return <Navigate to={readRedirectAfterLogin(state) ?? '/home'} replace />;
}
