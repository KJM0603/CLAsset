import CalculationPolicyNotice from '@/features/rehearsal/CalculationPolicyNotice';
import LearningTutor from '@/features/tutor/LearningTutor';
import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router';
import Badge from '@/components/ui/Badge';
import Button from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import DonutChart from '@/components/ui/chart/DonutChart';
import HintPopover from '@/components/ui/HintPopover';
import ValueLineChart from '@/components/ui/chart/ValueLineChart';
import { buttonClassName } from '@/components/ui/buttonStyles';
import ChapterCompletionDialog from '@/features/learning/ChapterCompletionDialog';
import ChapterBreadcrumb from '@/features/learning/ChapterBreadcrumb';
import { useChapterGate } from '@/features/learning/chapterGate';
import { readChapter3Result } from '@/features/learning/chapter3Result';
import {
  isChapterCompleted,
  isChapterUnlocked,
} from '@/features/learning/learningStatus';
import { useLearningStatus } from '@/features/learning/LearningStatusProvider';
import AllocationList from '@/features/rehearsal/AllocationList';
import { assetGroups } from '@/features/rehearsal/allocation';
import {
  dottedDate,
  manwon,
  percent,
  valueTone,
} from '@/features/rehearsal/format';
import { assetGroupNames } from '@/features/rehearsal/issueLabels';
import { imageAssets } from '@/assets/imageAssets';
import type { AssetGroup } from '@/features/rehearsal/types';
import type { Chapter3BacktestResponse } from '@/features/learning/types';

const shortDate = (date: string) => dottedDate(date).slice(5);

function ratioOf(
  allocations: Chapter3BacktestResponse['comparisons'][number]['assetClassAllocations'],
  type: AssetGroup,
) {
  return allocations.find((item) => item.type === type)?.ratio ?? 0;
}

export default function Chapter3ResultPage() {
  const { scenarioId = '' } = useParams();
  // 수료는 이 화면의 버튼으로 남기므로 진입 조건은 해금까지만 본다.
  const gate = useChapterGate((status) => isChapterUnlocked(status, 3));
  const { status, complete } = useLearningStatus();
  // 결과 화면은 탭의 응답으로 복원한다. 챗봇 계산 사실은 tutorToken으로 서버에서 따로 확인한다.
  const [execution] = useState(() => readChapter3Result(scenarioId));
  const [completing, setCompleting] = useState(false);
  const [completeError, setCompleteError] = useState<string | null>(null);
  const [completionOpen, setCompletionOpen] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [execution]);

  if (gate) return gate;
  // 새로고침으로 결과를 잃었으면 다시 실행하도록 입력 화면으로 되돌린다.
  if (!execution) return <Navigate to="/learning/chapters/3" replace />;

  const { scenario, allocation, result, graph, comparisons } = execution;
  const startRatios = allocation.assetClassAllocations.map(
    ({ type, ratio }) => ({ type, ratio }),
  );
  const completed = status ? isChapterCompleted(status, 3) : false;

  // 서버에 수료가 남은 뒤에만 팝업을 띄운다. 이미 수료한 뒤 다시 와도 열지 않는다.
  const finishChapter = async () => {
    if (completing || completed) return;
    setCompleting(true);
    setCompleteError(null);
    try {
      await complete(3);
      setCompletionOpen(true);
    } catch (error) {
      setCompleteError(
        error instanceof Error ? error.message : '수료를 저장하지 못했어요.',
      );
    } finally {
      setCompleting(false);
    }
  };

  return (
    <section className="pb-28 text-text-1 lg:pb-0">
      <ChapterBreadcrumb current={3} />
      {execution.tutorToken && (
        <LearningTutor
          target={{
            mode: 'C3_RESULT',
            scenarioId: scenario.scenarioId,
            resultToken: execution.tutorToken,
          }}
          label="내 전략 결과"
        />
      )}
      <Badge className="md:mt-5">Chapter 3 · 학습 결과</Badge>
      <h1
        ref={heading}
        tabIndex={-1}
        className="mt-3 text-display text-text-1 outline-none"
      >
        당시 정보만 보고 정한 전략은 이렇게 움직였어요
      </h1>
      <p className="mt-2 text-caption text-text-3">
        결정 기준 {scenario.decisionPointLabel} · 학습용 평가 기간{' '}
        {dottedDate(result.actualStartDate)} –{' '}
        {dottedDate(result.actualEndDate)} (고정)
      </p>

      <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Card className="col-span-2 sm:col-span-1">
          <p className="text-caption text-text-3">최종 평가금액</p>
          <strong className="mt-2 block text-title text-text-1">
            {manwon(result.finalValue)}
          </strong>
          <p className="mt-1 text-caption text-text-4">
            초기 투자금 {manwon(scenario.totalAmount)}
          </p>
        </Card>
        <Card>
          <p className="text-caption text-text-3">누적 수익률</p>
          <strong
            className={`mt-2 block text-title ${valueTone(result.returnRate)}`}
          >
            {percent(result.returnRate)}
          </strong>
        </Card>
        <Card>
          <p className="text-caption text-text-3">최대 낙폭</p>
          <strong className="mt-2 block text-title text-primary-hover">
            {percent(result.maxDrawdown)}
          </strong>
        </Card>
      </div>

      <CalculationPolicyNotice policy={result.versions?.calculationPolicy} />

      <div className="mt-6 space-y-4">
        <Card>
          <h2 className="text-subtitle text-text-1">일별 평가금액</h2>
          <p className="mt-1 text-caption text-text-3">
            기준 시각 이후의 가격이 처음으로 열린 결과예요.
          </p>
          <div className="mt-4">
            <ValueLineChart
              points={graph.points}
              baseline={scenario.totalAmount}
              zoomable
              formatValue={manwon}
              formatDate={shortDate}
              label={`${dottedDate(graph.actualStartDate)}부터 ${dottedDate(graph.actualEndDate)}까지 일별 평가금액 그래프`}
            />
          </div>
        </Card>

        {/* 그래프 아래 세 카드는 같은 폭으로 나란히 읽는다. */}
        <div className="grid items-start gap-4 md:grid-cols-3">
          <Card>
            <h2 className="text-subtitle text-text-1">전략 요약</h2>
            <dl className="mt-4 space-y-3 text-body">
              <div>
                <dt className="text-caption text-text-3">평가 기간</dt>
                <dd className="mt-0.5 text-text-1">
                  {dottedDate(scenario.startDate)} ~{' '}
                  {dottedDate(scenario.endDate)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-text-3">초기 투자금</dt>
                <dd className="font-semibold text-text-1">
                  {manwon(scenario.totalAmount)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-text-3">운용 방식</dt>
                <dd className="text-right text-text-1">일시 투자 · 보유</dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-text-3">리밸런싱</dt>
                <dd className="text-text-1">없음</dd>
              </div>
            </dl>
          </Card>
          <Card>
            <h2 className="text-subtitle text-text-1">시작 자산 비중</h2>
            <div className="mt-4">
              <AllocationList ratios={startRatios} />
            </div>
          </Card>
          <Card>
            <h2 className="text-subtitle text-text-1">최종 자산 비중</h2>
            <div className="mt-4">
              <AllocationList ratios={result.endAssetRatios} />
            </div>
          </Card>
        </div>
      </div>

      <Card className="mt-6">
        <h2 className="text-subtitle text-text-1">
          같은 조건에서 다르게 나눴다면
          <HintPopover label="이 비교를 읽는 법">
            당시에는 어느 배분이 이렇게 될지 알 수 없었습니다. 더 나은 배분을
            알려주는 것이 아니라 내 결과가 왜 이렇게 나왔는지를 읽는 도구예요.
          </HintPopover>
        </h2>
        {/* 비교 카드를 추천으로 읽지 않게 막는 문장이라 접지 않고 남긴다. 나머지 설명만 (!) 뒤로 보냈다. */}
        <p className="mt-1 text-caption font-semibold text-text-3">
          이 비교는 결과를 알고 난 뒤의 것이에요.
        </p>
        <ul className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {comparisons.map((comparison) => (
            <li
              key={comparison.comparisonType}
              className="rounded-panel border border-border bg-surface-1 p-4"
            >
              <h3 className="text-subtitle text-text-1">{comparison.name}</h3>
              <div className="mt-3 flex justify-center">
                <DonutChart
                  segments={assetGroups.map(({ type, color }) => ({
                    label: assetGroupNames[type],
                    value:
                      ratioOf(comparison.assetClassAllocations, type) * 100,
                    color,
                  }))}
                  size={128}
                  thickness={22}
                  label={`${comparison.name} 자산 배분`}
                />
              </div>
              <dl className="mt-3 space-y-1.5 text-caption">
                {assetGroups.map(({ type, color }) => (
                  <div key={type} className="flex justify-between gap-3">
                    <dt className="flex items-center gap-2 text-text-4">
                      <span
                        className="size-2.5 rounded-full"
                        style={{ background: color }}
                        aria-hidden="true"
                      />
                      {assetGroupNames[type]}
                    </dt>
                    <dd className="font-semibold text-text-2">
                      {Math.round(
                        ratioOf(comparison.assetClassAllocations, type) * 100,
                      )}
                      %
                    </dd>
                  </div>
                ))}
              </dl>
              <dl className="mt-3 space-y-1.5 border-t border-border pt-3 text-caption">
                <div className="flex justify-between gap-3">
                  <dt className="text-text-4">최종 평가금액</dt>
                  <dd className="font-semibold text-text-2">
                    {manwon(comparison.result.finalValue)}
                  </dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-text-4">누적 수익률</dt>
                  <dd
                    className={`font-semibold ${valueTone(comparison.result.returnRate)}`}
                  >
                    {percent(comparison.result.returnRate)}
                  </dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-text-4">최대 낙폭</dt>
                  <dd className="font-semibold text-primary-hover">
                    {percent(comparison.result.maxDrawdown)}
                  </dd>
                </div>
              </dl>
            </li>
          ))}
        </ul>
      </Card>

      {/* 전략 실험실 결과와 같은 무게로 둔다. 면책이라 문장은 그대로고 노란 카드만 뺐다. */}
      <p className="mt-6 flex gap-2 border-t border-border pt-4 text-caption text-text-3">
        <svg
          viewBox="0 0 20 20"
          aria-hidden="true"
          className="mt-0.5 size-4 shrink-0 text-warning"
        >
          <circle
            cx="10"
            cy="10"
            r="8.25"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
          />
          <path
            d="M10 5.6v5.2"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <circle cx="10" cy="14.1" r="1.05" fill="currentColor" />
        </svg>
        <span>
          과거 성과는 미래 수익을 보장하지 않으며, 세금·수수료·시장 충격에 따라
          실제 결과와 달라질 수 있습니다.
        </span>
      </p>

      <nav
        aria-label="Chapter 3 학습 결과 이동"
        className="fixed inset-x-0 bottom-[calc(3.75rem+env(safe-area-inset-bottom))] z-20 border-t border-border bg-card p-3 lg:static lg:mt-6 lg:rounded-card lg:border"
      >
        <div className="mx-auto flex max-w-[75rem] flex-col gap-2.5 sm:flex-row lg:justify-end">
          <Link
            to="/home"
            className={buttonClassName({
              variant: 'secondary',
              className: 'order-2 px-4 sm:order-1',
            })}
          >
            홈으로 이동
          </Link>
          {/* 수료 전에는 수료가, 수료 뒤에는 다음 단계가 이 자리의 주 행동이다. */}
          {completed ? (
            <Link
              to="/rehearsal"
              className={buttonClassName({ className: 'order-1 sm:order-2' })}
            >
              전략 실험실로 이동하기
            </Link>
          ) : (
            <Button
              className="order-1 sm:order-2"
              loading={completing}
              loadingLabel="수료 저장 중"
              onClick={() => void finishChapter()}
            >
              Chapter 3 수료하기
            </Button>
          )}
        </div>
        {completeError && (
          <p
            role="alert"
            className="mx-auto mt-2 max-w-[75rem] text-caption text-error-text lg:text-right"
          >
            {completeError} 다시 시도해 주세요.
          </p>
        )}
      </nav>

      {completionOpen && (
        <CompletionDialog
          startRatios={startRatios}
          onClose={() => setCompletionOpen(false)}
        />
      )}
    </section>
  );
}

/** 수료 팝업은 "수료 완료"를 처음 누른 뒤 한 번만 연다. */
function CompletionDialog({
  startRatios,
  onClose,
}: {
  startRatios: { type: (typeof assetGroups)[number]['type']; ratio: number }[];
  onClose: () => void;
}) {
  return (
    <ChapterCompletionDialog
      image={imageAssets.charQueenPop.src}
      imageAlt="여왕개미 캐릭터"
      title={
        <>
          짝짝짝 👏👏 모든 챕터를 수료해서
          {'\n'}여왕개미가 되었습니다!
        </>
      }

      rows={[
        { label: '마친 Chapter', value: '3 / 3장' },
        {
          label: '확정한 전략',
          value: startRatios
            .map(
              ({ type, ratio }) =>
                `${assetGroupNames[type]} ${Math.round(ratio * 100)}`,
            )
            .join(' · '),
        },
        {
          label: '다음 단계',
          value: '이제부턴 자유롭게 기간과 투자금을 정해요',
        },
      ]}
      primary={{ label: '전략 실험실로 넘어가기', to: '/rehearsal' }}
      secondary={{ label: '홈으로 이동', to: '/home' }}
      onClose={onClose}
    />
  );
}
