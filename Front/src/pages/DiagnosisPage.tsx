import { useEffect, useReducer, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';

import Badge from '@/components/ui/Badge';
import Button from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import ErrorState from '@/components/ui/ErrorState';
import Progress from '@/components/ui/Progress';
import Spinner from '@/components/ui/Spinner';
import { buttonClassName } from '@/components/ui/buttonStyles';
import { getTestContent, submitTestAnswers } from '@/features/diagnosis/api';
import {
  allocationsByResponseId,
  conicGradient,
  type AllocationSlice,
} from '@/features/diagnosis/questionAllocations';
import {
  allQuestionImages,
  introImage,
  questionImages,
} from '@/features/diagnosis/questionImages';
import {
  canGoNext,
  currentQuestion,
  initialTestFlowState,
  isLastStep,
  isCurrentAnswered,
  testFlowReducer,
  toAnswers,
} from '@/features/diagnosis/testFlow';
import type {
  TestQuestion,
  TestQuestionType,
} from '@/features/diagnosis/types';

const questionTypeLabels: Record<TestQuestionType, string> = {
  TENDENCY: '성향',
  KNOWLEDGE: '지식',
};

function AllocationDonut({ slices }: { slices: AllocationSlice[] }) {
  return (
    <span className="flex justify-center py-2">
      <span
        aria-hidden="true"
        className="relative block size-23 rounded-full"
        style={{ background: conicGradient(slices) }}
      >
        <span className="absolute inset-[27%] block rounded-full bg-card" />
      </span>
    </span>
  );
}

function AllocationLegend({ slices }: { slices: AllocationSlice[] }) {
  return (
    <span className="grid grid-cols-2 gap-x-2 gap-y-1.5">
      {slices.map((slice) => (
        <span
          key={slice.name}
          className="flex items-center justify-center gap-1 text-caption"
        >
          <span
            aria-hidden="true"
            className="size-2 shrink-0 rounded-xs"
            style={{ background: slice.color }}
          />
          <span className="text-text-3">{slice.name}</span>
          <span className="font-bold text-text-1">{slice.amount}만</span>
        </span>
      ))}
    </span>
  );
}

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

export default function DiagnosisPage() {
  const navigate = useNavigate();
  const [state, dispatch] = useReducer(testFlowReducer, initialTestFlowState);
  const [questions, setQuestions] = useState<TestQuestion[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const submitLock = useRef(false);
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    let cancelled = false;

    getTestContent().then(
      (content) => {
        if (!cancelled) {
          setQuestions(content.questions);
        }
      },
      (error: unknown) => {
        if (!cancelled) {
          setLoadError(errorMessage(error, '문항을 불러오지 못했습니다.'));
        }
      },
    );

    return () => {
      cancelled = true;
    };
  }, [retryCount]);

  // 문항이 바뀌면 화면을 위로 올리고 제목에 포커스를 줘 스크린 리더에도 알린다.
  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }, [state.step]);

  useEffect(() => {
    for (const { src } of allQuestionImages) {
      new Image().src = src;
    }
  }, []);

  async function handleSubmit() {
    if (
      submitLock.current ||
      !questions ||
      !isCurrentAnswered(state, questions)
    ) {
      return;
    }

    submitLock.current = true;
    setIsSubmitting(true);
    setSubmitError(null);

    try {
      const result = await submitTestAnswers({
        answers: toAnswers(state, questions),
      });
      // 결과 상세 UI는 후속 작업이라 결과만 넘기고 이동한다.
      void navigate('/diagnosis/result', { state: result });
    } catch (error) {
      setSubmitError(errorMessage(error, '결과를 만들지 못했습니다.'));
      submitLock.current = false;
      setIsSubmitting(false);
    }
  }

  if (loadError !== null) {
    return (
      <ErrorState
        headingLevel={1}
        title="문항을 불러오지 못했습니다"
        description={loadError}
        action={
          <Button
            onClick={() => {
              setLoadError(null);
              setRetryCount((count) => count + 1);
            }}
          >
            다시 시도
          </Button>
        }
      />
    );
  }

  if (questions === null) {
    return (
      <div className="flex flex-col items-center gap-4 py-20">
        <Spinner size="lg" label="문항을 불러오는 중" />
        <p className="text-body text-text-3">문항을 불러오는 중이에요</p>
      </div>
    );
  }

  const question = currentQuestion(state, questions);
  const image = question ? questionImages[question.id] : introImage;
  const isLast = isLastStep(state, questions);
  const hasAllocations =
    question?.responses.some((r) => allocationsByResponseId[r.id]) ?? false;
  const counter =
    question === null ? '시작' : `${state.step} / ${questions.length}`;
  const percentage = Math.round((state.step / questions.length) * 100);

  return (
    <section aria-labelledby="diagnosis-title" className="space-y-3 pb-20">
      <Card className="space-y-2.5 py-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="text-caption font-bold text-text-1">
              성향·지식 테스트
            </span>
            <span className="text-caption text-text-3">
              약 2~3분 · {questions.length}문항
            </span>
          </div>
          <span className="text-caption font-bold text-primary-hover">
            {counter} · {percentage}%
          </span>
        </div>
        <Progress
          value={state.step}
          max={questions.length}
          showLabel={false}
          showValue={false}
          aria-label="테스트 진행률"
          aria-valuetext={`${questions.length}문항 중 ${state.step}문항`}
        />
      </Card>

      <Card>
        {question === null ? (
          <div className="mx-auto max-w-xl space-y-4 text-center">
            <img
              src={introImage.src}
              alt={introImage.alt}
              className="mx-auto w-full max-w-[340px] rounded-card bg-tint"
            />
            <h1
              ref={headingRef}
              tabIndex={-1}
              id="diagnosis-title"
              className="text-title text-text-1 outline-none"
            >
              🎉축하합니다🎉
              <br />
              갑자기 100만원이 생겼습니다.
            </h1>
            <p className="text-body text-text-2">
              놀랍게도 당장 쓸 데도 없습니다. 인생에 한 번 올까 말까 한
              상황입니다. 당신은 어떤 선택을 하실 건가요?
            </p>
          </div>
        ) : (
          <div className="space-y-5">
            <div className="space-y-2.5">
              <div className="flex items-center gap-2">
                <span className="text-caption font-bold text-primary-hover">
                  문항 {state.step}
                </span>
                <Badge variant="locked">
                  {questionTypeLabels[question.type]}
                </Badge>
              </div>
              <h1
                ref={headingRef}
                tabIndex={-1}
                id="diagnosis-title"
                className="text-display text-text-1 outline-none"
              >
                {question.question}
              </h1>
              {question.situation !== null && (
                <p className="text-body text-text-2">{question.situation}</p>
              )}
            </div>

            <div className="flex flex-col gap-6 md:flex-row md:items-start">
              {image && (
                <img
                  src={image.src}
                  alt={image.alt}
                  className="w-full rounded-card bg-tint md:w-80 md:shrink-0"
                />
              )}
              <fieldset className="min-w-0 flex-1">
                <legend className="sr-only">응답 선택</legend>
                <div
                  className={
                    hasAllocations
                      ? 'grid gap-2.5 sm:grid-cols-2'
                      : 'space-y-2.5'
                  }
                >
                  {question.responses.map((response) => {
                    const checked = state.answers[question.id] === response.id;
                    const slices = allocationsByResponseId[response.id];

                    return (
                      <label
                        key={response.id}
                        className={[
                          'cursor-pointer rounded-control border px-4 py-3 transition-colors',
                          slices
                            ? 'block'
                            : 'flex min-h-touch items-center gap-3',
                          checked
                            ? 'border-primary bg-tint font-semibold text-text-1'
                            : 'border-border bg-card text-text-2 hover:bg-surface-1',
                        ].join(' ')}
                      >
                        <span
                          className={
                            slices
                              ? 'flex min-h-touch items-center gap-3'
                              : 'contents'
                          }
                        >
                          <input
                            type="radio"
                            name={question.id}
                            value={response.id}
                            checked={checked}
                            onChange={() =>
                              dispatch({
                                type: 'select',
                                questionId: question.id,
                                responseId: response.id,
                              })
                            }
                            className="size-5 shrink-0 accent-primary"
                          />
                          <span className="text-body">{response.text}</span>
                        </span>
                        {slices && (
                          <>
                            <AllocationDonut slices={slices} />
                            <AllocationLegend slices={slices} />
                          </>
                        )}
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            </div>
          </div>
        )}
      </Card>

      {submitError !== null && (
        <ErrorState
          title="결과를 만들지 못했습니다"
          description={submitError}
          action={
            <Button onClick={() => void handleSubmit()}>다시 시도</Button>
          }
        />
      )}

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-surface-1/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
        <div className="page-container flex justify-center gap-3 py-3">
          {state.step === 0 ? (
            <Link to="/" className={buttonClassName({ variant: 'secondary' })}>
              나가기
            </Link>
          ) : (
            <Button
              variant="secondary"
              disabled={isSubmitting}
              onClick={() => dispatch({ type: 'prev' })}
            >
              이전
            </Button>
          )}
          {isLast ? (
            <Button
              className="flex-1 sm:w-56 sm:flex-none"
              disabled={!isCurrentAnswered(state, questions)}
              loading={isSubmitting}
              loadingLabel="결과 만드는 중"
              onClick={() => void handleSubmit()}
            >
              결과 보기
            </Button>
          ) : (
            <Button
              className="flex-1 sm:w-56 sm:flex-none"
              disabled={!canGoNext(state, questions)}
              onClick={() => dispatch({ type: 'next', questions })}
            >
              {state.step === 0 ? '시작하기' : '다음'}
            </Button>
          )}
        </div>
      </div>
    </section>
  );
}
