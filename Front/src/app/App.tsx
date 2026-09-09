import { Route, Routes } from 'react-router';
import AppLayout from '@/components/layout/AppLayout';
import GuestOnlyRoute from '@/features/auth/GuestOnlyRoute';
import DiagnosisPage from '@/pages/DiagnosisPage';
import DiagnosisResultPage from '@/pages/DiagnosisResultPage';
import LandingPage from '@/pages/LandingPage';
import LoginPage from '@/pages/LoginPage';
import NotFoundPage from '@/pages/NotFoundPage';
import SignupPage from '@/pages/SignupPage';
import UiDemoPage from '@/pages/UiDemoPage';

export default function App() {
  return (
    <Routes>
      <Route index element={<LandingPage />} />
      <Route element={<AppLayout />}>
        <Route element={<GuestOnlyRoute />}>
          <Route path="login" element={<LoginPage />} />
          <Route path="signup" element={<SignupPage />} />
        </Route>
        <Route path="diagnosis" element={<DiagnosisPage />} />
        <Route path="diagnosis/result" element={<DiagnosisResultPage />} />
        {import.meta.env.DEV && (
          <Route path="dev/ui" element={<UiDemoPage />} />
        )}
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
