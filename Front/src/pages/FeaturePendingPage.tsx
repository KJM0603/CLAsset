import { Link } from 'react-router';
import EmptyState from '@/components/ui/EmptyState';
import { buttonClassName } from '@/components/ui/buttonStyles';

export default function FeaturePendingPage({ title }: { title: string }) {
  return (
    <EmptyState
      headingLevel={1}
      title={`${title} 준비 중이에요`}
      description="곧 이용할 수 있도록 준비하고 있어요."
      action={
        <Link to="/home" className={buttonClassName({})}>
          홈으로 돌아가기
        </Link>
      }
    />
  );
}
