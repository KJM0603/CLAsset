import { useState } from 'react';
import Button from '@/components/ui/Button';
import Pager, {
  CARDS_PER_PAGE,
  SortToggle,
} from '@/components/ui/ListControls';
import useModalDialog from '@/components/ui/useModalDialog';
import DonutChart from '@/components/ui/chart/DonutChart';
import { assetChartColors } from '@/components/ui/chart/chartColors';
import { assetGroupNames } from '@/features/rehearsal/issueLabels';
import { percent } from '@/features/rehearsal/format';
import type { ArchivePortfolioSummary } from '@/features/rehearsal/types';

const money = new Intl.NumberFormat('ko-KR');

/** 서버 목록은 저장 일시 역순이다. 기간·이름순만 화면에서 다시 정렬한다. */
type SortKey = 'saved' | 'period' | 'title';

const sortOptions: Array<{ key: SortKey; label: string }> = [
  { key: 'saved', label: '저장순' },
  { key: 'period', label: '기간순' },
  { key: 'title', label: '이름순' },
];

/** 기간순은 최근 시작한 전략부터, 이름순은 한글 사전 순이다. */
function sortArchive(
  items: ArchivePortfolioSummary[],
  sort: SortKey,
): ArchivePortfolioSummary[] {
  if (sort === 'period')
    return [...items].sort((a, b) => b.startDate.localeCompare(a.startDate));
  if (sort === 'title')
    return [...items].sort((a, b) => a.title.localeCompare(b.title, 'ko'));
  return items;
}

interface ArchiveDialogProps {
  items: ArchivePortfolioSummary[];
  /** 불러오는 중인 전략. 하나라도 있으면 목록 전체를 잠근다. */
  loadingId: number | null;
  error: string;
  onSelect: (portfolioId: number) => void;
  onClose: () => void;
}

/** 보관함에 저장한 전략을 골라 설정을 채운다. 정렬과 쪽 나누기는 이 화면에서만 쓴다. */
export default function ArchiveDialog({
  items,
  loadingId,
  error,
  onSelect,
  onClose,
}: ArchiveDialogProps) {
  const [sort, setSort] = useState<SortKey>('saved');
  const [page, setPage] = useState(1);
  const { ref: dialogRef, onKeyDown: onDialogKeyDown } =
    useModalDialog<HTMLDivElement>(onClose);

  const sorted = sortArchive(items, sort);
  const pageCount = Math.max(1, Math.ceil(sorted.length / CARDS_PER_PAGE));
  // 정렬을 바꿔 쪽 수가 줄면 마지막 쪽을 본다.
  const current = Math.min(page, pageCount);
  const shown = sorted.slice(
    (current - 1) * CARDS_PER_PAGE,
    current * CARDS_PER_PAGE,
  );

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/40 p-0 sm:p-4">
      <div
        ref={dialogRef}
        onKeyDown={onDialogKeyDown}
        role="dialog"
        aria-modal="true"
        aria-labelledby="archive-picker-title"
        className="h-svh max-h-none w-full max-w-2xl overflow-y-auto bg-card p-5 shadow-lg sm:h-auto sm:max-h-[80svh] sm:rounded-card sm:p-6"
      >
        <div className="flex items-center justify-between gap-4">
          <h2 id="archive-picker-title" className="text-title text-text-1">
            저장한 전략 목록
          </h2>
          <Button type="button" variant="text" onClick={onClose}>
            닫기
          </Button>
        </div>
        <p className="mt-2 text-caption text-text-3">
          고른 전략의 설정은 모두 다시 수정할 수 있어요.
        </p>
        {items.length > 1 && (
          <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
            <SortToggle options={sortOptions} value={sort} onChange={setSort} />
          </div>
        )}
        <div className="mt-5 space-y-3">
          {shown.map((item) => (
            <button
              key={item.portfolioId}
              type="button"
              disabled={loadingId !== null}
              className="flex w-full items-center gap-4 rounded-control border border-border p-4 text-left hover:border-primary disabled:opacity-60"
              onClick={() => onSelect(item.portfolioId)}
            >
              {/* 옆의 비중 문구가 같은 정보를 읽어 주므로 도넛은 장식이다. */}
              <DonutChart
                segments={item.assetRatios.map((ratio) => ({
                  label: assetGroupNames[ratio.type],
                  value: ratio.ratio * 100,
                  color: assetChartColors[ratio.type],
                }))}
                size={72}
                thickness={14}
              />
              <span className="min-w-0 flex-1 break-keep">
                <strong>{item.title}</strong>
                <span className="mt-1 block text-caption text-text-3">
                  {item.startDate} – {item.endDate} ·{' '}
                  {money.format(item.totalAmount)}원
                </span>
                <span className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-caption">
                  <span className="text-text-3">
                    누적 수익률{' '}
                    <strong className="text-error-text">
                      {percent(item.returnRate)}
                    </strong>
                  </span>
                  <span className="text-text-3">
                    최대 낙폭{' '}
                    <strong className="text-primary-hover">
                      {percent(item.maxDrawdown)}
                    </strong>
                  </span>
                </span>
                <span className="mt-2 block text-caption text-text-3">
                  {item.assetRatios
                    .map(
                      (ratio) =>
                        `${assetGroupNames[ratio.type]} ${(ratio.ratio * 100).toFixed(0)}%`,
                    )
                    .join(' · ')}
                </span>
                {loadingId === item.portfolioId && (
                  <span className="mt-2 block text-caption text-primary">
                    전략을 불러오는 중이에요.
                  </span>
                )}
              </span>
            </button>
          ))}
        </div>
        <Pager
          pageCount={pageCount}
          current={current}
          onChange={setPage}
          label="저장한 전략 쪽 이동"
        />
        {error && (
          <p className="mt-4 text-caption text-error-text" role="alert">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}
