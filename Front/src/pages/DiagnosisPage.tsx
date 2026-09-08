import { Link } from 'react-router';

export default function DiagnosisPage() {
  return (
    <section aria-labelledby="diagnosis-title" className="space-y-6">
      <div className="space-y-2">
        <p className="text-caption font-bold tracking-widest text-primary-hover">
          DIAGNOSIS
        </p>
        <h1 id="diagnosis-title" className="text-display text-text-1">
          성향·지식 테스트
        </h1>
        <p>투자 성향과 기초 지식을 확인하는 화면입니다.</p>
      </div>
      <p className="rounded-card border border-border bg-card p-6">
        테스트 문항은 후속 기능에서 연결할 예정입니다.
      </p>
      <Link
        to="/"
        className="inline-flex min-h-touch items-center rounded-control border border-border bg-card px-6 py-3 font-semibold text-text-1 hover:bg-surface-1"
      >
        홈으로 돌아가기
      </Link>
    </section>
  );
}
