import { Route, Routes } from 'react-router';
import AppLayout from '@/components/layout/AppLayout';
import GuestOnlyRoute from '@/features/auth/GuestOnlyRoute';
import AuthenticatedRoute from '@/features/auth/AuthenticatedRoute';
import HomePage from '@/pages/HomePage';
import LearningPage from '@/pages/LearningPage';
import LearningOverviewPage from '@/pages/LearningOverviewPage';
import Chapter2AllocationPage from '@/pages/Chapter2AllocationPage';
import Chapter2ComparePage from '@/pages/Chapter2ComparePage';
import Chapter3StrategyPage from '@/pages/Chapter3StrategyPage';
import RehearsalPage from '@/pages/RehearsalPage';
import RehearsalResultPage from '@/pages/RehearsalResultPage';
import IssueDetailPage from '@/pages/IssueDetailPage';
import FeaturePendingPage from '@/pages/FeaturePendingPage';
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
        <Route element={<AuthenticatedRoute />}>
          <Route path="home" element={<HomePage />} />
          <Route path="learning" element={<LearningOverviewPage />} />
          <Route
            path="learning/chapters/1/:pageId?"
            element={<LearningPage />}
          />
          <Route
            path="learning/chapters/2"
            element={<Chapter2AllocationPage />}
          />
          <Route
            path="learning/chapters/2/compare"
            element={<Chapter2ComparePage />}
          />
          <Route
            path="learning/chapters/3"
            element={<Chapter3StrategyPage />}
          />
          <Route
            path="learning/chapters/3/result/:portfolioId"
            element={<RehearsalResultPage mode="learning" />}
          />
          <Route path="rehearsal" element={<RehearsalPage />} />
          <Route
            path="rehearsal/result/:portfolioId"
            element={<RehearsalResultPage />}
          />
          <Route
            path="rehearsal/result/:portfolioId/issues/:issueId"
            element={<IssueDetailPage />}
          />
          <Route
            path="mypage"
            element={<FeaturePendingPage title="마이페이지" />}
          />
        </Route>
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
