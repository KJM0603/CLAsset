import Button from '@/components/ui/Button';
import { scopeLabel } from './model';
import type { InterpretationScope } from './types';

interface ScopeButtonsProps {
  /** 버튼 묶음의 이름. 해석 섹션과 튜터 채팅 창이 같은 라벨 규칙을 쓰되 이름으로 구분한다. */
  label: string;
  scopes: InterpretationScope[];
  selectedScopeId: string | null;
  onSelect: (scopeId: string) => void;
  className?: string;
}

/** 전체 기간 / 구간 1 / 구간 2 … 범위 선택 버튼. 고른 범위는 aria-pressed로 알린다. */
export default function ScopeButtons({
  label,
  scopes,
  selectedScopeId,
  onSelect,
  className,
}: ScopeButtonsProps) {
  return (
    <div role="group" aria-label={label} className={className}>
      {scopes.map((item) => {
        const pressed = item.scopeId === selectedScopeId;
        return (
          <Button
            key={item.scopeId}
            size="sm"
            variant={pressed ? 'primary' : 'secondary'}
            aria-pressed={pressed}
            onClick={() => onSelect(item.scopeId)}
          >
            {scopeLabel(item.scopeId)}
          </Button>
        );
      })}
    </div>
  );
}
