import { lazy } from 'react';
import { Route, Routes } from 'react-router';
import AppLayout from '@/components/layout/AppLayout';
import DiagnosisLayout from '@/components/layout/DiagnosisLayout';
import GuestOnlyRoute from '@/features/auth/GuestOnlyRoute';
import AuthenticatedRoute from '@/features/auth/AuthenticatedRoute';
import HomePage from '@/pages/HomePage';
import LandingPage from '@/pages/LandingPage';

/**
 * 진입 화면(랜딩·홈)만 초기 번들에 두고 나머지는 라우트에 들어갈 때 받아온다.
 * 차트를 쓰는 화면이 일곱 곳이라 하나라도 정적으로 남기면 ApexCharts가 초기 번들에 딸려온다.
 * UiDemoPage는 DEV에서만 받아온다. 정적 import로 두면 화면 코드는 가드로 빠지지만
 * 차트 라이브러리의 부수효과 import가 초기 번들에 남는다.
 */
const UiDemoPage = import.meta.env.DEV
  ? lazy(() => import('@/pages/UiDemoPage'))
  : null;
const LoginPage = lazy(() => import('@/pages/LoginPage'));
const SignupPage = lazy(() => import('@/pages/SignupPage'));
const LearningOverviewPage = lazy(() => import('@/pages/LearningOverviewPage'));
const LearningPage = lazy(() => import('@/pages/LearningPage'));
const Chapter2AllocationPage = lazy(
  () => import('@/pages/Chapter2AllocationPage'),
);
const Chapter2ComparePage = lazy(() => import('@/pages/Chapter2ComparePage'));
const Chapter3StrategyPage = lazy(() => import('@/pages/Chapter3StrategyPage'));
const Chapter3ResultPage = lazy(() => import('@/pages/Chapter3ResultPage'));
const RehearsalPage = lazy(() => import('@/pages/RehearsalPage'));
const RehearsalResultPage = lazy(() => import('@/pages/RehearsalResultPage'));
const IssueDetailPage = lazy(() => import('@/pages/IssueDetailPage'));
const MyPage = lazy(() => import('@/pages/MyPage'));
const DiagnosisPage = lazy(() => import('@/pages/DiagnosisPage'));
const DiagnosisResultPage = lazy(() => import('@/pages/DiagnosisResultPage'));
const AuthContinuePage = lazy(() => import('@/pages/AuthContinuePage'));
const NotFoundPage = lazy(() => import('@/pages/NotFoundPage'));

export default function App() {
  return (
    <Routes>
      <Route index element={<LandingPage />} />
      <Route path="diagnosis" element={<DiagnosisLayout />}>
        <Route index element={<DiagnosisPage />} />
        <Route path="result" element={<DiagnosisResultPage />} />
      </Route>
      <Route element={<AppLayout />}>
        <Route element={<AuthenticatedRoute />}>
          <Route path="home" element={<HomePage />} />
          <Route path="learning" element={<LearningOverviewPage />} />
          <Route
            path="learning/chapters/1/:pageId?"
            element={<LearningPage />}
          />
          <Route
            path="learning/chapters/2/:situationCode?"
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
            path="learning/chapter3/:scenarioId/result"
            element={<Chapter3ResultPage />}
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
          <Route path="mypage" element={<MyPage />} />
          <Route path="auth/continue" element={<AuthContinuePage />} />
        </Route>
        <Route element={<GuestOnlyRoute />}>
          <Route path="login" element={<LoginPage />} />
          <Route path="signup" element={<SignupPage />} />
        </Route>
        {UiDemoPage && <Route path="dev/ui" element={<UiDemoPage />} />}
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
