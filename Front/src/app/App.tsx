import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router';
import AppLayout from '@/components/layout/AppLayout';
import GuestOnlyRoute from '@/features/auth/GuestOnlyRoute';
import AuthenticatedRoute from '@/features/auth/AuthenticatedRoute';
import HomePage from '@/pages/HomePage';
import LandingPage from '@/pages/LandingPage';
import UiDemoPage from '@/pages/UiDemoPage';

/**
 * 진입 화면(랜딩·홈)만 초기 번들에 두고 나머지는 라우트에 들어갈 때 받아온다.
 * 차트를 쓰는 화면이 일곱 곳이라 하나라도 정적으로 남기면 Recharts가 초기 번들에 딸려온다.
 * UiDemoPage는 정적 import라야 import.meta.env.DEV 가드로 프로덕션 빌드에서 통째로 빠진다.
 */
/** 개편 중인 새 랜딩. 기존 `/`는 그대로 두고 비교용으로만 띄운다. 확정되면 `/`로 옮기고 이 라우트를 지운다. */
const LandingV2Page = lazy(() => import('@/pages/LandingV2Page'));
/** 로고 모핑 연출 프로토타입. 배치가 정해지면 지운다. */
const LogoMorphPrototypePage = lazy(
  () => import('@/pages/LogoMorphPrototypePage'),
);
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
const NotFoundPage = lazy(() => import('@/pages/NotFoundPage'));

export default function App() {
  return (
    <Routes>
      <Route index element={<LandingPage />} />
      <Route
        path="landing-v2"
        element={
          <Suspense fallback={null}>
            <LandingV2Page />
          </Suspense>
        }
      />
      <Route
        path="landing-morph"
        element={
          <Suspense fallback={null}>
            <LogoMorphPrototypePage />
          </Suspense>
        }
      />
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
