import { Link } from 'react-router';

import Card from '@/components/ui/Card';
import { buttonClassName } from '@/components/ui/buttonStyles';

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
      <Card>
        <p>테스트 문항은 후속 기능에서 연결할 예정입니다.</p>
      </Card>
      <Link to="/" className={buttonClassName({ variant: 'secondary' })}>
        홈으로 돌아가기
      </Link>
    </section>
  );
}
