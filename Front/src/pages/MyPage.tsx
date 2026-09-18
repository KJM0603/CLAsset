import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { ApiError } from '@/api/client';
import Button from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import EmptyState from '@/components/ui/EmptyState';
import ErrorState from '@/components/ui/ErrorState';
import InlineFieldError from '@/components/ui/InlineFieldError';
import Spinner from '@/components/ui/Spinner';
import { buttonClassName } from '@/components/ui/buttonStyles';
import { assetGroups } from '@/features/rehearsal/allocation';
import {
  deleteArchivePortfolio,
  getArchiveList,
} from '@/features/rehearsal/api';
import {
  dottedDate,
  manwon,
  percent,
  valueTone,
} from '@/features/rehearsal/format';
import DonutChart from '@/components/ui/chart/DonutChart';
import { assetGroupNames } from '@/features/rehearsal/issueLabels';
import type {
  ArchivePortfolioSummary,
  AssetGroup,
} from '@/features/rehearsal/types';

/** 서버 목록은 저장 일시 역순이다. 수익률순만 화면에서 다시 정렬한다. */
type SortKey = 'saved' | 'return';

const sortOptions: Array<{ key: SortKey; label: string }> = [
  { key: 'saved', label: '저장 일시 역순' },
  { key: 'return', label: '누적 수익률순' },
];

interface DeleteState {
  target: ArchivePortfolioSummary;
  deleting: boolean;
  error: string | null;
}

/** 한 페이지에 보여 줄 전략 수. 넷째부터는 다음 페이지로 넘긴다. */
const CARDS_PER_PAGE = 3;

/** 쪽 번호가 열 개를 넘으면 앞뒤만 남기고 가운데를 줄임표로 접는다. */
function pageNumbers(pageCount: number, current: number) {
  if (pageCount <= 10)
    return Array.from({ length: pageCount }, (_, i) => i + 1);
  const around = [current - 1, current, current + 1].filter(
    (number) => number > 1 && number < pageCount,
  );
  const numbers = [...new Set([1, ...around, pageCount])].sort((a, b) => a - b);
  return numbers.flatMap((number, index) =>
    index > 0 && number - numbers[index - 1]! > 1
      ? ['ellipsis' as const, number]
      : [number],
  );
}

function ratioOf(item: ArchivePortfolioSummary, type: AssetGroup) {
  return item.assetRatios.find((ratio) => ratio.type === type)?.ratio ?? 0;
}

function StrategyCard({
  item,
  onDelete,
}: {
  item: ArchivePortfolioSummary;
  onDelete: () => void;
}) {
  return (
    <Card className="flex flex-col gap-5 md:flex-row md:items-center md:gap-6">
      <div className="min-w-0 flex-1">
        {/* 제목과 기간을 한 줄에 둬 카드 높이를 줄인다. */}
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h3 className="text-subtitle text-text-1">{item.title}</h3>
          <p className="text-caption text-text-3">
            분석 기간 {dottedDate(item.startDate)} – {dottedDate(item.endDate)}{' '}
            · 초기 투자금 {manwon(item.totalAmount)}
          </p>
        </div>
        <div className="mt-3 grid gap-5 md:grid-cols-2 md:gap-7">
          <div className="flex items-center justify-center gap-5">
            <DonutChart
              segments={assetGroups.map(({ type, color }) => ({
                label: assetGroupNames[type],
                value: ratioOf(item, type) * 100,
                color,
              }))}
              size={96}
              thickness={18}
            />
            {/* 어느 색이 어느 자산인지 알 수 있게 색 점을 함께 둔다. */}
            <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-caption">
              {assetGroups.map(({ type, color }) => (
                <div key={type} className="flex items-center gap-1.5">
                  <span
                    aria-hidden="true"
                    className="size-2 shrink-0 rounded-full"
                    style={{ background: color }}
                  />
                  <dt className="text-text-2">{assetGroupNames[type]}</dt>
                  <dd className="font-semibold text-text-1">
                    {Math.round(ratioOf(item, type) * 100)}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
          <dl className="flex gap-6">
            <div>
              <dt className="text-caption text-text-3">누적 수익률</dt>
              <dd
                className={`mt-1 text-title font-extrabold ${valueTone(item.returnRate)}`}
              >
                {percent(item.returnRate)}
              </dd>
            </div>
            <div>
              <dt className="text-caption text-text-3">최대 낙폭</dt>
              <dd className="mt-1 text-title font-extrabold text-primary-hover">
                {percent(item.maxDrawdown)}
              </dd>
            </div>
          </dl>
        </div>
      </div>
      <div className="flex gap-2 md:w-38 md:flex-col">
        <Link
          to={`/rehearsal/result/${item.portfolioId}`}
          className={buttonClassName({ size: 'sm', className: 'flex-1' })}
        >
          열어 보기
        </Link>
        <Button
          variant="secondary"
          size="sm"
          className="flex-1"
          aria-label={`${item.title} 삭제`}
          onClick={onDelete}
        >
          삭제
        </Button>
      </div>
    </Card>
  );
}

function DeleteStrategyDialog({
  state,
  onClose,
  onConfirm,
}: {
  state: DeleteState;
  onClose: () => void;
  onConfirm: () => void;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !state.deleting) onClose();
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !state.deleting) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="delete-strategy-title"
        className="w-full max-w-md rounded-card bg-card p-6 shadow-lg"
      >
        <h2 id="delete-strategy-title" className="text-title text-text-1">
          이 전략을 삭제할까요
        </h2>
        <p className="mt-2 text-body text-text-2">
          <strong className="text-text-1">{state.target.title}</strong> 전략을
          보관함에서 지워요.
        </p>
        <p className="mt-4 rounded-control bg-surface-1 p-4 text-caption text-text-2">
          삭제하면 저장한 설정과 결과, 같은 조건 비교가 함께 지워지고 되돌릴 수
          없어요.
        </p>
        {state.error && (
          <InlineFieldError className="mt-3">{state.error}</InlineFieldError>
        )}
        <div className="mt-5 flex gap-3">
          <Button
            autoFocus
            variant="secondary"
            className="flex-1"
            disabled={state.deleting}
            onClick={onClose}
          >
            취소
          </Button>
          <Button
            variant="danger"
            className="flex-1"
            loading={state.deleting}
            loadingLabel="삭제 중"
            onClick={onConfirm}
          >
            삭제하기
          </Button>
        </div>
      </div>
    </div>
  );
}

export default function MyPage() {
  const [items, setItems] = useState<ArchivePortfolioSummary[]>([]);
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>(
    'loading',
  );
  const [loadError, setLoadError] = useState('');
  const [retry, setRetry] = useState(0);
  const [sort, setSort] = useState<SortKey>('saved');
  const [page, setPage] = useState(1);
  const [deletion, setDeletion] = useState<DeleteState | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setStatus('loading');
    getArchiveList(controller.signal)
      .then(({ portfolios }) => {
        if (controller.signal.aborted) return;
        setItems(portfolios);
        setStatus('success');
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setLoadError(
          error instanceof Error
            ? error.message
            : '보관함을 불러오지 못했습니다.',
        );
        setStatus('error');
      });
    return () => controller.abort();
  }, [retry]);

  async function confirmDelete() {
    if (!deletion || deletion.deleting) return;
    const { portfolioId } = deletion.target;
    setDeletion({ ...deletion, deleting: true, error: null });
    try {
      await deleteArchivePortfolio(portfolioId);
    } catch (error) {
      // 409는 이미 보관함에서 빠진 상태라 실패가 아니다. 목록에서 지우면 된다.
      if (!(
        error instanceof ApiError && error.code === 'PORTFOLIO_NOT_SAVED'
      )) {
        setDeletion(
          (current) =>
            current && {
              ...current,
              deleting: false,
              error:
                error instanceof Error
                  ? error.message
                  : '삭제하지 못했어요. 잠시 후 다시 시도해 주세요.',
            },
        );
        return;
      }
    }
    setItems((current) =>
      current.filter((item) => item.portfolioId !== portfolioId),
    );
    setDeletion(null);
  }

  const sorted =
    sort === 'return'
      ? [...items].sort((a, b) => b.returnRate - a.returnRate)
      : items;
  const pageCount = Math.max(1, Math.ceil(sorted.length / CARDS_PER_PAGE));
  // 목록이 줄어 지금 페이지가 사라지면 마지막 페이지를 본다.
  const current = Math.min(page, pageCount);
  const shown = sorted.slice(
    (current - 1) * CARDS_PER_PAGE,
    current * CARDS_PER_PAGE,
  );

  return (
    <section className="flex flex-col gap-8">
      <div>
        <h1 className="text-display text-text-1">마이 포트폴리오</h1>
      </div>
      {status === 'loading' ? (
        <Card
          role="status"
          className="flex min-h-56 items-center justify-center gap-3"
        >
          <Spinner decorative />
          <p className="text-body text-text-2">보관함을 불러오고 있어요.</p>
        </Card>
      ) : status === 'error' ? (
        <ErrorState
          title="보관함을 불러오지 못했어요"
          description={loadError}
          action={
            <Button onClick={() => setRetry((count) => count + 1)}>
              다시 불러오기
            </Button>
          }
        />
      ) : items.length === 0 ? (
        <EmptyState
          visual={
            <span
              aria-hidden="true"
              className="flex size-14 items-center justify-center rounded-full bg-tint text-title text-primary-hover"
            >
              ＋
            </span>
          }
          title="저장한 전략이 아직 없어요"
          description="전략 실험실에서 전략을 실행한 뒤 저장하면 설정과 결과, 비교가 이곳에 들어와요."
          action={
            <Link to="/rehearsal" className={buttonClassName()}>
              전략 설정하러 가기
            </Link>
          }
        />
      ) : (
        <div>
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="text-title text-text-1">
                저장한 전략 {items.length}개
              </h2>
            </div>
            <div
              role="group"
              aria-label="정렬"
              className="flex items-center gap-2"
            >
              <span className="hidden text-caption text-text-4 sm:inline">
                정렬
              </span>
              {sortOptions.map((option) => (
                <button
                  key={option.key}
                  type="button"
                  aria-pressed={sort === option.key}
                  onClick={() => setSort(option.key)}
                  className={`min-h-10 rounded-control border px-3.5 text-caption transition-colors ${
                    sort === option.key
                      ? 'border-primary bg-tint-weak font-semibold text-primary-hover'
                      : 'border-border bg-card text-text-3 hover:bg-surface-1'
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>
          <ul className="mt-4 flex flex-col gap-3 md:gap-4">
            {shown.map((item) => (
              <li key={item.portfolioId}>
                <StrategyCard
                  item={item}
                  onDelete={() =>
                    setDeletion({ target: item, deleting: false, error: null })
                  }
                />
              </li>
            ))}
          </ul>
          {pageCount > 1 && (
            <nav
              aria-label="보관함 쪽 이동"
              className="mt-5 flex items-center justify-center gap-1.5"
            >
              {pageNumbers(pageCount, current).map((number, index) =>
                number === 'ellipsis' ? (
                  <span
                    key={`ellipsis-${index}`}
                    aria-hidden="true"
                    className="px-1 text-caption text-text-4"
                  >
                    …
                  </span>
                ) : (
                  <button
                    key={number}
                    type="button"
                    aria-current={number === current ? 'page' : undefined}
                    onClick={() => setPage(number)}
                    className={`size-9 rounded-control border text-caption transition-colors ${
                      number === current
                        ? 'border-primary bg-tint-weak font-bold text-primary-hover'
                        : 'border-border bg-card text-text-2 hover:bg-surface-1'
                    }`}
                  >
                    {number}
                  </button>
                ),
              )}
            </nav>
          )}
        </div>
      )}
      {deletion && (
        <DeleteStrategyDialog
          state={deletion}
          onClose={() => setDeletion(null)}
          onConfirm={() => void confirmDelete()}
        />
      )}
    </section>
  );
}
