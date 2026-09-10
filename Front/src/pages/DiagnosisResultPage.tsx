import { Link } from 'react-router';

import Card from '@/components/ui/Card';
import { buttonClassName } from '@/components/ui/buttonStyles';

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
      <Card>
        <p>실제 결과 데이터는 후속 기능에서 연결할 예정입니다.</p>
      </Card>
      <div className="flex flex-wrap gap-3">
        <Link
          to="/diagnosis"
          className={buttonClassName({ variant: 'primary' })}
        >
          다시 테스트하기
        </Link>
        <Link to="/" className={buttonClassName({ variant: 'secondary' })}>
          홈으로 돌아가기
        </Link>
      </div>
    </section>
  );
}
