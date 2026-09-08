import { Route, Routes } from 'react-router';
import AppLayout from '@/components/layout/AppLayout';
import DiagnosisPage from '@/pages/DiagnosisPage';
import DiagnosisResultPage from '@/pages/DiagnosisResultPage';
import LandingPage from '@/pages/LandingPage';
import NotFoundPage from '@/pages/NotFoundPage';

export default function App() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route index element={<LandingPage />} />
        <Route path="diagnosis" element={<DiagnosisPage />} />
        <Route path="diagnosis/result" element={<DiagnosisResultPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
