import { Link } from 'react-router';

export default function DiagnosisResultPage() {
  return (
    <section aria-labelledby="result-title" className="space-y-6">
      <div className="space-y-2">
        <p className="text-caption font-bold tracking-widest text-primary-hover">
          RESULT
        </p>
        <h1 id="result-title" className="text-display text-text-1">
          테스트 결과
        </h1>
        <p>성향과 지식 테스트 결과를 확인하는 화면입니다.</p>
      </div>
      <p className="rounded-card border border-border bg-card p-6">
        실제 결과 데이터는 후속 기능에서 연결할 예정입니다.
      </p>
      <div className="flex flex-wrap gap-3">
        <Link
          to="/diagnosis"
          className="inline-flex min-h-touch items-center rounded-control bg-primary px-6 py-3 font-semibold text-white hover:bg-primary-hover"
        >
          다시 테스트하기
        </Link>
        <Link
          to="/"
          className="inline-flex min-h-touch items-center rounded-control border border-border bg-card px-6 py-3 font-semibold text-text-1 hover:bg-surface-1"
        >
          홈으로 돌아가기
        </Link>
      </div>
    </section>
  );
}
