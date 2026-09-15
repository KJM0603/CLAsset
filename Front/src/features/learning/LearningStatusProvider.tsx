import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { useAuth } from '@/features/auth/AuthProvider';
import { completeChapter, getLearningStatus } from './api';
import type { LearningStatus } from './types';

interface LearningStatusContextValue {
  /** 서버가 준 수료·해금 상태. 아직 받지 못했으면 null */
  status: LearningStatus | null;
  loading: boolean;
  error: string | null;
  refresh: () => void;
  /** 수료를 서버에 저장하고 상태를 다시 읽는다. 실패하면 그대로 throw한다. */
  complete: (chapterId: number) => Promise<void>;
}

const LearningStatusContext = createContext<LearningStatusContextValue | null>(
  null,
);

interface Loaded {
  /** 어느 사용자·몇 번째 조회의 결과인지. 키가 다르면 지난 결과라 쓰지 않는다. */
  key: string;
  status: LearningStatus | null;
  error: string | null;
}

/**
 * 로그인 세션마다 학습 상태를 한 번 읽어 화면들이 공유한다.
 * 해금 판단은 브라우저 저장이 아니라 이 상태만 쓴다.
 */
export function LearningStatusProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const userId = session?.userId;
  const [retry, setRetry] = useState(0);
  const [loaded, setLoaded] = useState<Loaded | null>(null);

  // 사용자나 재시도 횟수가 바뀌면 키가 바뀌어 이전 결과가 자연히 무효가 된다.
  const key = `${userId ?? 'guest'}:${retry}`;
  const current = loaded?.key === key ? loaded : null;

  useEffect(() => {
    if (userId === undefined) return;
    const controller = new AbortController();
    getLearningStatus(controller.signal)
      .then((status) => {
        if (!controller.signal.aborted) setLoaded({ key, status, error: null });
      })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted)
          setLoaded({
            key,
            status: null,
            error:
              reason instanceof Error
                ? reason.message
                : '학습 상태를 불러오지 못했습니다.',
          });
      });
    return () => controller.abort();
  }, [key, userId]);

  const refresh = useCallback(() => setRetry((value) => value + 1), []);

  const complete = useCallback(
    async (chapterId: number) => {
      // 이미 수료한 장은 서버에 다시 묻지 않는다("다시 학습하기" 경로).
      if (
        current?.status?.chapters.some(
          (chapter) => chapter.chapterId === chapterId && chapter.completed,
        )
      )
        return;
      await completeChapter(chapterId);
      const next = { key, status: await getLearningStatus(), error: null };
      // 기다리는 사이 사용자가 바뀌었으면 새 사용자의 결과를 덮어쓰지 않는다.
      setLoaded((prev) => (prev && prev.key !== key ? prev : next));
    },
    [current, key],
  );

  return (
    <LearningStatusContext
      value={{
        status: current?.status ?? null,
        loading: userId !== undefined && current === null,
        error: current?.error ?? null,
        refresh,
        complete,
      }}
    >
      {children}
    </LearningStatusContext>
  );
}

export function useLearningStatus() {
  const context = useContext(LearningStatusContext);
  if (!context) {
    throw new Error(
      'useLearningStatus는 LearningStatusProvider 안에서 사용해야 합니다.',
    );
  }
  return context;
}
