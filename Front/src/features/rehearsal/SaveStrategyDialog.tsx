import { useState } from 'react';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import InlineFieldError from '@/components/ui/InlineFieldError';
import useModalDialog from '@/components/ui/useModalDialog';

/** 보관함에서 전략을 알아볼 수 있을 만큼만 받는다. 서버 상한(255자)보다 짧다. */
const STRATEGY_TITLE_MAX = 30;

interface SaveStrategyDialogProps {
  period: string;
  totalAmount: string;
  returnRate: string;
  maxDrawdown: string;
  saving: boolean;
  error: string | null;
  onClose: () => void;
  onSave: (title: string) => void;
}

export default function SaveStrategyDialog({
  period,
  totalAmount,
  returnRate,
  maxDrawdown,
  saving,
  error,
  onClose,
  onSave,
}: SaveStrategyDialogProps) {
  const [title, setTitle] = useState('');
  const canSave = title.trim().length > 0;
  // 저장 중에는 닫지 않는다. 배경 클릭으로 닫는 규칙과 같게 맞춘다.
  const { ref: dialogRef, onKeyDown: onDialogKeyDown } =
    useModalDialog<HTMLFormElement>(() => {
      if (!saving) onClose();
    });

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-0 sm:p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !saving) onClose();
      }}
    >
      <form
        ref={dialogRef}
        onKeyDown={onDialogKeyDown}
        role="dialog"
        aria-modal="true"
        aria-labelledby="save-strategy-title"
        className="flex h-svh max-h-none w-full max-w-lg flex-col bg-card shadow-lg sm:h-auto sm:max-h-[85svh] sm:rounded-card"
        onSubmit={(event) => {
          event.preventDefault();
          if (canSave && !saving) onSave(title.trim());
        }}
      >
        <div className="min-h-0 flex-1 overflow-y-auto p-6">
          <div className="flex items-start justify-between gap-4">
            <h2 id="save-strategy-title" className="text-title text-text-1">
              전략 이름을 정해요
            </h2>
            <Button
              type="button"
              variant="text"
              disabled={saving}
              onClick={onClose}
            >
              닫기
            </Button>
          </div>
          <p className="mt-2 text-caption text-text-3">
            이 설정과 결과가 한 세트로 마이 포트폴리오 보관함에 들어가요.
          </p>
          <Input
            autoFocus
            containerClassName="mt-6"
            label="전략 이름"
            placeholder="예: 주식 50 · 채권 30 안정형"
            maxLength={STRATEGY_TITLE_MAX}
            value={title}
            disabled={saving}
            onChange={(event) => setTitle(event.target.value)}
            description={
              <span className="flex justify-between gap-3">
                <span>보관함에서 이 이름으로 찾을 수 있어요</span>
                <span className="shrink-0">
                  {title.length} / {STRATEGY_TITLE_MAX}
                </span>
              </span>
            }
          />
          <dl className="mt-5 space-y-2 rounded-control bg-surface-1 p-4 text-caption">
            <div className="flex justify-between gap-3">
              <dt className="text-text-3">기간</dt>
              <dd className="text-right font-semibold text-text-1">{period}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-text-3">초기 투자금</dt>
              <dd className="font-semibold text-text-1">{totalAmount}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-text-3">누적 수익률 · 최대 낙폭</dt>
              <dd className="text-right font-semibold text-text-1">
                {returnRate} · {maxDrawdown}
              </dd>
            </div>
          </dl>
          {error && (
            <InlineFieldError className="mt-4">{error}</InlineFieldError>
          )}
        </div>
        <div className="flex gap-3 border-t border-border p-5">
          <Button
            type="button"
            variant="secondary"
            className="flex-1"
            disabled={saving}
            onClick={onClose}
          >
            취소
          </Button>
          <Button
            type="submit"
            className="flex-1"
            disabled={!canSave}
            loading={saving}
            loadingLabel="저장 중"
          >
            저장하기
          </Button>
        </div>
      </form>
    </div>
  );
}
