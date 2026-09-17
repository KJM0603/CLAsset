import { useEffect, useReducer, useRef, useState } from 'react';
import { useNavigate } from 'react-router';

import { ApiError } from '@/api/client';
import DiagnosisHeader from '@/components/layout/DiagnosisHeader';
import Button from '@/components/ui/Button';
import ErrorState from '@/components/ui/ErrorState';
import Spinner from '@/components/ui/Spinner';
import DiagnosisCharacterCarousel from '@/features/diagnosis/DiagnosisCharacterCarousel';
import DiagnosisQuestionVisual from '@/features/diagnosis/DiagnosisQuestionVisual';
import { getTestContent, submitTestAnswers } from '@/features/diagnosis/api';
import { prepareQuestions } from '@/features/diagnosis/responseOrder';
import {
  currentQuestion,
  initialTestFlowState,
  isLastStep,
  testFlowReducer,
  toAnswers,
} from '@/features/diagnosis/testFlow';
import type { TestContentResponse } from '@/features/diagnosis/types';

const AUTO_ADVANCE_DELAY_MS = 240;

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

export default function DiagnosisPage() {
  const navigate = useNavigate();
  const [state, dispatch] = useReducer(testFlowReducer, initialTestFlowState);
  const [content, setContent] = useState<TestContentResponse | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isTransitioning, setIsTransitioning] = useState(false);
  const transitionLock = useRef(false);
  const transitionTimer = useRef<number | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    let cancelled = false;

    getTestContent().then(
      (response) => {
        if (!cancelled) {
          setContent({
            ...response,
            questions: prepareQuestions(response.questions),
          });
          setLoadError(null);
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

  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }, [state.step]);

  useEffect(
    () => () => {
      if (transitionTimer.current !== null) {
        window.clearTimeout(transitionTimer.current);
      }
    },
    [],
  );

  const questions = content?.questions ?? [];
  const question = currentQuestion(state, questions);

  function unlockTransition() {
    transitionLock.current = false;
    setIsTransitioning(false);
  }

  function resetWithLatestContent(message: string) {
    if (transitionTimer.current !== null) {
      window.clearTimeout(transitionTimer.current);
      transitionTimer.current = null;
    }
    dispatch({ type: 'reset' });
    setContent(null);
    setSubmitError(null);
    setIsSubmitting(false);
    unlockTransition();
    setNotice(message);
    setRetryCount((count) => count + 1);
  }

  async function submitAnswers(answers: Record<string, string>) {
    if (!content || isSubmitting) return;

    setIsSubmitting(true);
    setSubmitError(null);

    try {
      const result = await submitTestAnswers({
        contentVersion: content.contentVersion,
        answers: toAnswers({ ...state, answers }, questions),
      });
      void navigate('/diagnosis/result', { state: result });
    } catch (error) {
      if (
        error instanceof ApiError &&
        error.code === 'TEST_CONTENT_VERSION_MISMATCH'
      ) {
        resetWithLatestContent(error.message);
        return;
      }

      setSubmitError(errorMessage(error, '결과를 만들지 못했습니다.'));
      setIsSubmitting(false);
      unlockTransition();
    }
  }

  function handleSelect(responseId: string) {
    if (
      !question ||
      transitionLock.current ||
      isSubmitting ||
      questions.length === 0
    ) {
      return;
    }

    const answers = { ...state.answers, [question.id]: responseId };
    dispatch({ type: 'select', questionId: question.id, responseId });
    setSubmitError(null);
    transitionLock.current = true;
    setIsTransitioning(true);

    transitionTimer.current = window.setTimeout(() => {
      transitionTimer.current = null;
      if (isLastStep(state, questions)) {
        void submitAnswers(answers);
        return;
      }

      dispatch({ type: 'next', questions });
      unlockTransition();
    }, AUTO_ADVANCE_DELAY_MS);
  }

  function handleBack() {
    if (transitionTimer.current !== null) {
      window.clearTimeout(transitionTimer.current);
      transitionTimer.current = null;
    }
    unlockTransition();
    setSubmitError(null);
    dispatch({ type: 'prev' });
  }

  if (loadError !== null) {
    return (
      <>
        <DiagnosisHeader />
        <main className="page-container py-10">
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
        </main>
      </>
    );
  }

  if (content === null) {
    return (
      <>
        <DiagnosisHeader />
        <main className="grid min-h-[calc(100svh-3.75rem)] place-items-center">
          <div className="flex flex-col items-center gap-4">
            <Spinner size="lg" label="문항을 불러오는 중" />
            <p className="text-body text-text-3">문항을 불러오는 중이에요</p>
          </div>
        </main>
      </>
    );
  }

  const isIntro = question === null;

  return (
    <>
      <DiagnosisHeader
        onBack={isIntro ? undefined : handleBack}
        backDisabled={isSubmitting}
        stepLabel={isIntro ? undefined : `${state.step}/${questions.length}`}
        progress={{ value: state.step, max: questions.length }}
      />

      <main className="mx-auto min-h-[calc(100svh-4rem)] w-full max-w-3xl bg-card sm:my-6 sm:min-h-0 sm:rounded-[2rem] sm:shadow-[0_0_52px_rgb(23_78_166_/_0.12)]">
        {isIntro ? (
          <section
            aria-labelledby="diagnosis-title"
            className="flex min-h-[calc(100svh-4rem)] flex-col justify-center px-5 py-8 sm:min-h-0 sm:px-8 sm:py-10"
          >
            <DiagnosisCharacterCarousel />
            <div className="mx-auto mt-7 max-w-xl text-center">
              {notice && (
                <p role="status" className="mb-3 text-caption text-error">
                  {notice}
                </p>
              )}
              <p className="text-body font-extrabold text-primary-hover">
                100만 원과 함께 떠나는 투자 여행
              </p>
              <h1
                ref={headingRef}
                tabIndex={-1}
                id="diagnosis-title"
                className="mt-2 text-[2.25rem] leading-tight font-extrabold tracking-[-0.05em] text-text-1 outline-none sm:text-[2.75rem]"
              >
                나는 어떤
                <br />
                투자 동물일까?
              </h1>
              <p className="mt-4 text-body leading-7 text-text-2">
                돈이 생긴 순간부터 시장이 흔들리는 날까지.
                <br className="hidden sm:block" /> 내 선택을 따라가면 투자
                스타일이 보여요.
              </p>
            </div>
            <Button
              className="mx-auto mt-7 w-full max-w-sm"
              onClick={() => dispatch({ type: 'next', questions })}
            >
              테스트 시작하기
            </Button>
            <p className="mt-3 text-center text-caption text-text-4">
              총 {questions.length}문항 · 약 3분 · 회원가입 없이 시작
            </p>
          </section>
        ) : (
          <section
            aria-labelledby="diagnosis-title"
            className="px-5 py-6 sm:px-8 sm:py-8"
          >
            <DiagnosisQuestionVisual
              questionId={question.id}
              scene={question.scene}
            />

            <div className="mt-6">
              {question.situation && (
                <p className="text-body leading-6 text-text-3">
                  {question.situation}
                </p>
              )}
              <h1
                ref={headingRef}
                tabIndex={-1}
                id="diagnosis-title"
                className="mt-2 text-[1.75rem] leading-tight font-extrabold tracking-[-0.04em] text-text-1 outline-none sm:text-[2.125rem]"
              >
                {question.question}
              </h1>
            </div>

            <fieldset
              className="mt-6"
              disabled={isTransitioning || isSubmitting}
            >
              <legend className="sr-only">응답 선택</legend>
              <div className="space-y-3">
                {question.responses.map((response) => {
                  const checked = state.answers[question.id] === response.id;

                  return (
                    <button
                      key={response.id}
                      type="button"
                      role="radio"
                      aria-checked={checked}
                      onClick={() => handleSelect(response.id)}
                      className={[
                        'flex min-h-15 w-full items-center gap-3 rounded-[1rem] border px-5 py-4 text-left text-body transition-all motion-reduce:transition-none',
                        checked
                          ? 'translate-y-[-1px] border-primary bg-tint font-bold text-text-1 shadow-[0_5px_16px_rgb(27_100_218_/_0.12)]'
                          : 'border-border bg-card text-text-2 hover:border-primary/50 hover:bg-tint-weak',
                        isTransitioning || isSubmitting
                          ? 'cursor-not-allowed'
                          : 'cursor-pointer',
                      ].join(' ')}
                    >
                      <span
                        aria-hidden="true"
                        className={[
                          'grid size-6 shrink-0 place-items-center rounded-full border',
                          checked
                            ? 'border-primary bg-primary text-xs text-white'
                            : 'border-border bg-card',
                        ].join(' ')}
                      >
                        {checked ? '✓' : ''}
                      </span>
                      <span>{response.text}</span>
                    </button>
                  );
                })}
              </div>
            </fieldset>

            {isSubmitting && (
              <div
                role="status"
                className="mt-5 flex items-center justify-center gap-3 text-body text-text-3"
              >
                <Spinner size="sm" decorative />
                결과를 만들고 있어요
              </div>
            )}

            {submitError && (
              <ErrorState
                className="mt-5"
                title="결과를 만들지 못했습니다"
                description={submitError}
                action={
                  <Button onClick={() => void submitAnswers(state.answers)}>
                    다시 시도
                  </Button>
                }
              />
            )}
          </section>
        )}
      </main>
    </>
  );
}
