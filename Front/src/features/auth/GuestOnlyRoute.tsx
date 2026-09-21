import { Navigate, Outlet, useLocation } from 'react-router';
import { useAuth } from '@/features/auth/AuthProvider';
import {
  diagnosisSignupState,
  readDiagnosisSignupIntent,
} from '@/features/diagnosis/signupIntent';

export default function GuestOnlyRoute() {
  const { session } = useAuth();
  const { state } = useLocation();

  if (!session) return <Outlet />;

  const diagnosisIntent = readDiagnosisSignupIntent(state);
  return diagnosisIntent ? (
    <Navigate
      to="/auth/continue"
      replace
      state={diagnosisSignupState(diagnosisIntent)}
    />
  ) : (
    <Navigate to="/home" replace />
  );
}
