import {
  Fragment,
  Suspense,
  lazy,
  memo,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type RefObject,
  type SyntheticEvent,
} from 'react';
import { Link } from 'react-router';

import assetBondImage from '@/assets/landing/asset-bond.png';
import assetCashImage from '@/assets/landing/asset-cash.png';
import assetGoldImage from '@/assets/landing/asset-gold.png';
import assetStockImage from '@/assets/landing/asset-stock.png';
import eggImage from '@/assets/landing/char-egg-v3.png';
import littleAntImage from '@/assets/landing/char-little-v3.png';
import queenAntImage from '@/assets/landing/char-queen-v4.png';
import workerAntImage from '@/assets/landing/char-worker-v3.png';
import logoImage from '@/assets/landing/logo-classet.png';
import LogoMorph from '@/components/landing/LogoMorph';
import {
  C_CENTER_RATIO,
  LOGO_RATIO,
  clamp,
  easeInOut,
  lerp,
  phase,
  prefersReducedMotion,
} from '@/components/landing/morphGeometry';
import { buttonClassName } from '@/components/ui/buttonStyles';
import { assetChartColors } from '@/components/ui/chart/chartColors';
import { useAuth } from '@/features/auth/AuthProvider';
import './LandingPage.css';

/*
 * 랜딩은 진입 화면이라 초기 번들에 정적으로 남는다. 차트를 그대로 들여오면 Recharts가
 * 딸려와 첫 화면이 그만큼 늦어지므로, 접힘 아래에만 있는 두 차트만 따로 받아 온다.
 */
const DonutChart = lazy(() => import('@/components/ui/chart/DonutChart'));
const ValueLineChart = lazy(
  () => import('@/components/ui/chart/ValueLineChart'),
);

const ASSET_LABELS = [
  { key: 'stock', name: '주식', color: assetChartColors.STOCK },
  { key: 'bond', name: '채권', color: assetChartColors.BOND },
  { key: 'gold', name: '금', color: assetChartColors.GOLD },
  { key: 'cash', name: '현금', color: assetChartColors.CASH },
] as const;

/** 순서는 ASSET_LABELS와 같다. 비중 배열을 그대로 index로 맞춰 쓴다. */
const ASSET_IMAGES = [
  { ...ASSET_LABELS[0], image: assetStockImage },
  { ...ASSET_LABELS[1], image: assetBondImage },
  { ...ASSET_LABELS[2], image: assetGoldImage },
  { ...ASSET_LABELS[3], image: assetCashImage },
] as const;

/**
 * 전략 실험실 미리보기용 예시 데이터.
 * 기간·구간·경제 이슈는 실제 2020년 사건을 따르지만, 평가금액은 화면 설명을 위한 예시 값이다.
 */
const DEMO_DATES = [
  '2020-01-02',
  '2020-02-19',
  '2020-03-23',
  '2020-04-20',
  '2020-05-29',
  '2020-06-30',
  '2020-08-03',
  '2020-09-30',
  '2020-11-02',
  '2020-12-30',
] as const;

const DEMO_STRATEGIES = [
  {
    id: 'stable',
    name: '안정형',
    summary: '채권과 현금을 두텁게 둔 배분',
    weights: [25, 45, 10, 20],
    values: [
      10_000_000, 10_250_000, 9_102_000, 9_620_000, 9_880_000, 10_050_000,
      10_320_000, 10_410_000, 10_480_000, 10_940_000,
    ],
    returnRate: 9.4,
    maxDrawdown: 11.2,
  },
  {
    id: 'balanced',
    name: '균형형',
    summary: '네 자산에 고루 나눈 배분',
    weights: [40, 30, 10, 20],
    values: [
      10_000_000, 10_400_000, 8_320_000, 9_734_400, 10_050_000, 10_320_000,
      10_620_000, 10_540_000, 10_410_000, 11_000_000,
    ],
    returnRate: 10.0,
    maxDrawdown: 20.0,
  },
  {
    id: 'aggressive',
    name: '공격형',
    summary: '주식 비중을 크게 올린 배분',
    weights: [70, 15, 5, 10],
    values: [
      10_000_000, 10_700_000, 7_200_000, 9_050_000, 9_600_000, 10_050_000,
      10_780_000, 10_620_000, 10_340_000, 11_840_000,
    ],
    returnRate: 18.4,
    maxDrawdown: 32.7,
  },
] as const;

const DEMO_INTERVAL = {
  id: 1,
  startDate: '2020-02-19',
  endDate: '2020-03-23',
  color: 'var(--color-error)',
} as const;

const DEMO_ISSUE = {
  title: 'WHO의 코로나19 팬데믹 선언',
  eventDate: '2020-03-11',
  fact: '세계보건기구가 3월 11일 코로나19를 팬데믹으로 선언했다.',
  source: 'World Health Organization',
  relatedAssets: ['주식', '금'],
  impact: '공급망 변화가 생산과 비용을 통해 주식에 영향을 줄 수 있습니다.',
  uncertainty: '봉쇄 조치의 범위와 기간은 확정되지 않았다.',
} as const;

/** 학습을 시작하기 전의 단계. 챕터에 속하지 않아 여정의 출발점으로만 놓는다. */
const START_STAGE = {
  stage: 'STAGE 1',
  name: '알',
  description: '아직 아무것도 배우지 않은 상태예요.',
  image: eggImage,
  size: 4.5,
} as const;

/**
 * 챕터 하나를 마칠 때마다 단계가 하나 오른다. 챕터 3개와 단계 4개가 이렇게 맞물린다.
 * 가로로 늘어놓으면 한 칸이 좁아 설명은 한 줄로 줄인다. 제목이 대부분을 말해 준다.
 */
const LEARNING_STEPS = [
  {
    chapter: 'CHAPTER 1',
    title: '투자 기초 개념',
    short: '결과를 읽는 데 필요한 말부터',
    stage: 'STAGE 2',
    stageName: '작은 개미',
    image: littleAntImage,
    size: 6.5,
  },
  {
    chapter: 'CHAPTER 2',
    title: '단순화된 시장에서 자산 배분',
    short: '비중을 바꿔 가며 결과를 비교',
    stage: 'STAGE 3',
    stageName: '일개미',
    image: workerAntImage,
    size: 8.5,
  },
  {
    chapter: 'CHAPTER 3',
    title: '실제 과거 상황에서 전략 확정',
    short: '진짜 있었던 기간을 골라 해석',
    stage: 'STAGE 4',
    stageName: '여왕개미',
    image: queenAntImage,
    size: 10.5,
  },
] as const;

/** 스크롤을 따라 한 글자씩 드러나는 선언 문장. 줄 단위로 나눠 둔다. */
const STATEMENT_LINES = [
  '오를 때의 숫자는 쉽게 기억되고,',
  '떨어질 때의 이유는 쉽게 잊힙니다.',
] as const;

/** 각 줄이 전체 글자 순서에서 몇 번째부터 시작하는지 */
const STATEMENT_OFFSETS = STATEMENT_LINES.reduce<number[]>(
  (acc, _, index) =>
    index === 0
      ? [0]
      : [...acc, acc[index - 1] + STATEMENT_LINES[index - 1].length],
  [],
);

const STATEMENT_CHARS = STATEMENT_LINES.reduce(
  (sum, line) => sum + line.length,
  0,
);

/**
 * 줄 → 단어 → 글자. 낱글자를 그대로 늘어놓으면 좁은 화면에서 단어 중간이 잘려 줄바꿈된다.
 * 띄어쓰기도 순서를 한 칸 차지해 글자가 드러나는 속도가 고르게 유지된다.
 */
const STATEMENT_WORDS = STATEMENT_LINES.map((line, lineIndex) => {
  let index = STATEMENT_OFFSETS[lineIndex];
  return line.split(' ').map((word) => {
    const chars = [...word].map((char) => ({ char, index: index++ }));
    index += 1;
    return chars;
  });
});

const FACTS = [
  { value: '3', unit: '개 챕터', description: '개념 · 배분 · 실제 과거 상황' },
  { value: '4', unit: '종 자산', description: '주식 · 채권 · 금 · 현금' },
  { value: '1', unit: '번의 테스트', description: '성향과 지식을 함께 확인' },
  { value: '0', unit: '개의 정답', description: '최적 전략을 제시하지 않아요' },
] as const;

const hideBrokenImage = (event: SyntheticEvent<HTMLImageElement>) => {
  event.currentTarget.hidden = true;
};

const formatManwon = (value: number) =>
  `${Math.round(value / 10_000).toLocaleString('ko-KR')}만원`;

const formatShortDate = (date: string) => date.slice(0, 7).replace('-', '.');

const withDots = (date: string) => date.replaceAll('-', '.');

interface MorphGeometry {
  /** 히어로 안 출발 지점, 로고를 완성해 보여 주는 지점, 헤더 로고 자리. 모두 C 중심의 뷰포트 좌표. */
  from: { x: number; y: number };
  display: { x: number; y: number };
  to: { x: number; y: number };
  /** 처음 · 확대했을 때 · 로고를 다 갖췄을 때 · 헤더에 앉았을 때의 C 지름 */
  baseD: number;
  peakD: number;
  displayD: number;
  logoD: number;
}

/**
 * 히어로 스크럽 진행도와 모핑에 필요한 좌표를 한 번에 잰다.
 * 히어로가 sticky로 고정돼 있어 출발·도착 지점은 스크럽 중에 움직이지 않는다.
 */
function useHeroMorph(
  heroRef: RefObject<HTMLElement | null>,
  anchorRef: RefObject<HTMLDivElement | null>,
  slotRef: RefObject<HTMLElement | null>,
) {
  const [reduced] = useState(prefersReducedMotion);
  const [state, setState] = useState<{
    t: number;
    geom: MorphGeometry | null;
    locked: boolean;
  }>({ t: 0, geom: null, locked: false });

  const targetRef = useRef(0);
  const shownRef = useRef(0);
  const frameRef = useRef(0);
  const lockedRef = useRef(false);

  useEffect(() => {
    const hero = heroRef.current;
    const anchor = anchorRef.current;
    const slot = slotRef.current;
    if (reduced || !hero || !anchor || !slot) return undefined;

    /*
     * 히어로가 sticky로 고정돼 있어 출발·도착 지점은 스크럽 내내 제자리다.
     * 그래서 좌표는 처음과 크기가 바뀔 때만 재고, 스크롤에서는 진행도만 갱신한다.
     */
    const measure = (): MorphGeometry => {
      const anchorRect = anchor.getBoundingClientRect();
      const slotRect = slot.getBoundingClientRect();
      const logoD = slotRect.height;
      const centerY = anchorRect.top + anchorRect.height / 2;
      // 확대해도 위아래로 잘리지 않도록 중심에서 화면 끝까지의 여유로 한 번 더 조인다.
      const verticalRoom =
        2 * Math.min(centerY, window.innerHeight - centerY) * 0.92;
      const peakD = Math.min(
        anchorRect.width * 1.05,
        window.innerHeight * 0.5,
        verticalRoom,
        400,
      );

      /*
       * 글자까지 붙은 로고는 C 지름의 4.09배로 넓어진다. 확대한 크기 그대로 글자를 붙이면
       * 화면 밖으로 나가므로, 로고를 보여 주는 구간에서는 전체 폭 기준으로 크기를 다시 잡고
       * 상자 가운데가 화면 안에 들어오도록 중심을 민다.
       */
      const displayW = Math.min(
        anchorRect.width * 1.35,
        window.innerWidth * 0.78,
        560,
      );
      const displayD = displayW / LOGO_RATIO;
      const anchorCenterX = anchorRect.left + anchorRect.width / 2;
      const displayBoxCenterX = Math.min(
        Math.max(anchorCenterX, displayW / 2 + 24),
        window.innerWidth - displayW / 2 - 24,
      );

      return {
        from: { x: anchorCenterX, y: centerY },
        display: {
          x: displayBoxCenterX - displayW / 2 + displayD * C_CENTER_RATIO,
          y: centerY,
        },
        to: {
          x: slotRect.left + logoD * C_CENTER_RATIO,
          y: slotRect.top + logoD / 2,
        },
        // 확대 배율을 화면 크기와 무관하게 유지한다.
        baseD: peakD * 0.42,
        peakD,
        displayD,
        logoD,
      };
    };

    /*
     * 휠은 한 번에 100px씩 건너뛴다. 그 값을 그대로 쓰면 마크가 계단처럼 튀므로
     * 목표치를 향해 매 프레임 조금씩 따라가게 해서 사이를 메운다.
     */
    const follow = () => {
      const gap = targetRef.current - shownRef.current;
      const settled = Math.abs(gap) < 0.001;
      shownRef.current = settled
        ? targetRef.current
        : shownRef.current + gap * 0.22;

      // 목표가 아니라 실제로 도착한 다음에 잠가야 마지막에 튀지 않는다.
      if (settled && shownRef.current >= 0.999) {
        lockedRef.current = true;
        frameRef.current = 0;
        setState((prev) => ({ ...prev, t: 1, locked: true }));
        return;
      }

      setState((prev) =>
        prev.locked ? prev : { ...prev, t: shownRef.current },
      );
      frameRef.current = settled ? 0 : requestAnimationFrame(follow);
    };

    const readProgress = () => {
      const heroRect = hero.getBoundingClientRect();
      const scrollable = heroRect.height - window.innerHeight;
      return scrollable > 0 ? clamp(-heroRect.top / scrollable) : 0;
    };

    const onScroll = () => {
      // 한 번 헤더에 앉은 로고는 되돌리지 않는다. 다시 올라가도 도넛으로 돌아가지 않는다.
      if (lockedRef.current) return;
      targetRef.current = readProgress();

      // 화면을 그리지 않는 동안에는 rAF가 돌지 않으므로 값을 바로 맞춘다.
      if (document.hidden) {
        shownRef.current = targetRef.current;
        if (shownRef.current >= 0.999) {
          lockedRef.current = true;
          setState((prev) => ({ ...prev, t: 1, locked: true }));
          return;
        }
        setState((prev) => ({ ...prev, t: shownRef.current }));
        return;
      }
      if (!frameRef.current) frameRef.current = requestAnimationFrame(follow);
    };

    const onResize = () => {
      if (lockedRef.current) return;
      setState((prev) => ({ ...prev, geom: measure() }));
      onScroll();
    };

    shownRef.current = readProgress();
    targetRef.current = shownRef.current;
    setState({ t: shownRef.current, geom: measure(), locked: false });

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize);
    return () => {
      cancelAnimationFrame(frameRef.current);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
    };
  }, [anchorRef, heroRef, reduced, slotRef]);

  return { ...state, reduced };
}

/**
 * 요소가 화면을 지나가는 동안의 0~1 진행도. 한 번 오른 값은 다시 내려가지 않는다.
 * 되감으면 드러났던 글자가 사라져 버리므로 최대값만 들고 간다.
 */
function useOneWayProgress(ref: RefObject<HTMLElement | null>) {
  const [progress, setProgress] = useState(() =>
    prefersReducedMotion() ? 1 : 0,
  );
  const maxRef = useRef(0);

  useEffect(() => {
    const element = ref.current;
    if (!element || prefersReducedMotion()) return undefined;

    const update = () => {
      const rect = element.getBoundingClientRect();
      const height = window.innerHeight;
      // 글이 화면 아래 85% 지점에 닿으면 시작해 35% 지점에서 끝난다.
      const raw = clamp((height * 0.85 - rect.top) / (height * 0.5));
      if (raw <= maxRef.current) return;
      maxRef.current = raw;
      setProgress(raw);
    };

    update();
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [ref]);

  return progress;
}

/**
 * 스크롤로 들어온 [data-reveal] 요소를 한 번씩 드러낸다.
 * 숨김 스타일은 이 훅이 켜 주는 data-animate 아래에서만 적용되므로 JS가 없으면 처음부터 다 보인다.
 */
function useRevealOnScroll(rootRef: RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const root = rootRef.current;
    // IntersectionObserver가 없는 환경(jsdom 등)에서는 연출을 걸지 않고 전부 그대로 보여 준다.
    if (
      !root ||
      prefersReducedMotion() ||
      !('IntersectionObserver' in window)
    ) {
      return undefined;
    }

    root.dataset.animate = 'true';

    const watch = (selector: string, rootMargin: string) => {
      const observer = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (!entry.isIntersecting) return;
            (entry.target as HTMLElement).dataset.revealed = 'true';
            observer.unobserve(entry.target);
          });
        },
        { rootMargin },
      );
      root
        .querySelectorAll(selector)
        .forEach((element) => observer.observe(element));
      return observer;
    };

    const observers = [
      watch('[data-reveal]', '0px 0px -10% 0px'),
      // 좌우에서 들어오는 카드는 화면 한가운데까지 와야 움직인다. 한 장씩 읽히게 하려는 것.
      watch('[data-reveal-center]', '0px 0px -45% 0px'),
    ];
    return () => observers.forEach((observer) => observer.disconnect());
  }, [rootRef]);
}

function BrandLogo() {
  return (
    <span className="landing-logo">
      <img
        src={logoImage}
        alt="CLAsset"
        width="2576"
        height="630"
        onError={hideBrokenImage}
      />
    </span>
  );
}

interface LandingHeaderProps {
  slotRef: RefObject<HTMLSpanElement | null>;
  /** 모핑이 헤더에 앉은 뒤 넘겨받는 진짜 로고 */
  logoOpacity: number;
}

function LandingHeader({ slotRef, logoOpacity }: LandingHeaderProps) {
  const { session, logout } = useAuth();
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <header className="landing-header" data-scrolled={scrolled}>
      <div className="landing-container landing-header__inner">
        {/*
          자리는 늘 로고 전체 크기로 잡아 두되 처음에는 비워 둔다. 모핑이 헤더에 앉으면서
          로고가 채워지므로, 자리를 미리 잡아 둬야 그때 레이아웃이 흔들리지 않는다.
        */}
        <Link to="/" aria-label="CLAsset 홈" className="landing-header__brand">
          <span className="landing-header__slot" ref={slotRef}>
            <img
              className="landing-header__logo"
              src={logoImage}
              alt=""
              style={{ opacity: logoOpacity }}
              onError={hideBrokenImage}
            />
          </span>
        </Link>

        <nav aria-label="랜딩 페이지 주요 메뉴" className="landing-header__nav">
          <a href="#features">클라셋의 특징</a>
          <a href="#lab">전략 실험실</a>
          <a href="#learning">학습 과정</a>
        </nav>

        <div className="landing-header__actions">
          {session ? (
            <>
              <Link
                to="/home"
                className={buttonClassName({ variant: 'text', size: 'sm' })}
              >
                내 홈
              </Link>
              <button
                type="button"
                className={buttonClassName({ variant: 'text', size: 'sm' })}
                onClick={logout}
              >
                로그아웃
              </button>
            </>
          ) : (
            <>
              <Link
                to="/login"
                className={buttonClassName({ variant: 'text', size: 'sm' })}
              >
                로그인
              </Link>
              <Link
                to="/signup"
                className={buttonClassName({ variant: 'primary', size: 'sm' })}
              >
                회원가입
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}

interface HeroSectionProps {
  heroRef: RefObject<HTMLElement | null>;
  anchorRef: RefObject<HTMLDivElement | null>;
  /** 도넛 설명이 사라지는 정도. 모양이 C로 접히기 시작하면 필요 없어진다. */
  legendOpacity: number;
  /** 연출을 끄고 정지 화면으로 보여 주는 경우 */
  reduced: boolean;
  /** 로고가 헤더에 앉아 연출이 끝난 뒤. 되돌아와도 도넛을 다시 보여 주지 않는다. */
  locked: boolean;
}

function HeroSection({
  heroRef,
  anchorRef,
  legendOpacity,
  reduced,
  locked,
}: HeroSectionProps) {
  return (
    <section
      ref={heroRef}
      className="landing-hero"
      data-scrub={!reduced}
      data-done={locked}
      aria-labelledby="landing-title"
    >
      <div className="landing-hero__sticky">
        <div className="landing-container landing-hero__inner">
          <div className="landing-hero__copy">
            <span className="landing-eyebrow">투자 학습 서비스</span>
            <h1 id="landing-title">
              수익률만 보면
              <br />
              절반만 본 거예요.
            </h1>
            <p className="landing-hero__lead">
              클라셋은 과거 시장에 내 자산 배분을 직접 올려 보고, 크게 떨어진
              구간에 무슨 일이 있었는지까지 같이 읽는 투자 학습 서비스예요.
            </p>
            <div className="landing-hero__actions">
              <Link
                to="/diagnosis"
                className={buttonClassName({
                  variant: 'primary',
                  size: 'lg',
                  className: 'landing-cta',
                })}
              >
                내 투자 성향 알아보기
              </Link>
              <a
                href="#lab"
                className={buttonClassName({
                  variant: 'secondary',
                  size: 'lg',
                  className: 'landing-cta',
                })}
              >
                전략 실험실 먼저 보기
              </a>
            </div>
            <p className="landing-hero__note">
              회원가입 없이 바로 시작할 수 있어요.
            </p>
          </div>

          <div className="landing-hero__visual">
            <span className="landing-hero__glow" aria-hidden="true" />
            {/*
             * 날아다니는 마크는 position: fixed라 이 자리는 비워 둔다.
             * 여기의 크기와 중심이 모핑의 출발점이 된다.
             */}
            <div className="landing-hero__anchor" ref={anchorRef}>
              {reduced && (
                <LogoMorph
                  shape={0}
                  letters={0}
                  swap={0}
                  size="10rem"
                  className="landing-hero__static-mark"
                />
              )}
            </div>

            <div
              className="landing-hero__legend"
              style={{ opacity: legendOpacity }}
            >
              <strong>내 자산 배분</strong>
              <ul>
                {ASSET_LABELS.map((asset, index) => (
                  <li key={asset.key}>
                    <span
                      style={{ background: asset.color }}
                      aria-hidden="true"
                    />
                    {asset.name}
                    <b>{DEMO_STRATEGIES[1].weights[index]}%</b>
                  </li>
                ))}
              </ul>
              {!reduced && <em>스크롤하면 배분이 로고가 돼요</em>}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

const StatementSection = memo(function StatementSection() {
  const sectionRef = useRef<HTMLElement | null>(null);
  const progress = useOneWayProgress(sectionRef);

  // 글자 수보다 조금 더 세어 두면 마지막 글자가 드러난 뒤에 꼬리 문장이 따라온다.
  const shown = progress * (STATEMENT_CHARS + 8);

  return (
    <section
      ref={sectionRef}
      className="landing-statement"
      aria-label="클라셋이 보는 문제"
    >
      <div className="landing-container">
        <p className="landing-statement__lines">
          {/* 글자를 쪼개면 읽어 주는 순서가 망가지므로 온전한 문장을 따로 둔다. */}
          <span className="sr-only">{STATEMENT_LINES.join(' ')}</span>
          {STATEMENT_WORDS.map((words, lineIndex) => (
            <span
              key={STATEMENT_LINES[lineIndex]}
              className="landing-statement__line"
              aria-hidden="true"
            >
              {words.map((chars, wordIndex) => (
                <Fragment key={wordIndex}>
                  {wordIndex > 0 && ' '}
                  <span className="landing-statement__word">
                    {chars.map(({ char, index }) => {
                      const opacity = clamp(shown - index);
                      return (
                        <span
                          key={index}
                          style={{
                            opacity,
                            transform: `translateY(${(1 - opacity) * 0.4}rem)`,
                          }}
                        >
                          {char}
                        </span>
                      );
                    })}
                  </span>
                </Fragment>
              ))}
            </span>
          ))}
        </p>
        <span
          className="landing-statement__tail"
          style={{ opacity: clamp(shown - STATEMENT_CHARS - 2) }}
        >
          클라셋은 그 둘을 같은 화면에 둡니다.
        </span>
      </div>
    </section>
  );
});

const FeatureSection = memo(function FeatureSection() {
  return (
    <section
      id="features"
      className="landing-features"
      aria-labelledby="landing-features-title"
    >
      <div className="landing-container">
        <div className="landing-section-heading" data-reveal>
          <span className="landing-eyebrow">클라셋의 특징</span>
          <h2 id="landing-features-title">
            결과를 보여 주는 데서 멈추지 않아요
          </h2>
        </div>

        {/* 한 장씩 좌우에서 들어온다. 한 화면에 몰아 보여 주지 않고 스크롤을 따라 하나씩 읽게 한다. */}
        <div className="landing-zigzag">
          <article
            className="landing-zigzag__card"
            data-side="left"
            data-reveal-center
          >
            <span className="landing-zigzag__label">경제 이슈 해석</span>
            <h3>떨어진 구간에 무슨 일이 있었는지 같이 봐요</h3>
            <p>
              크게 떨어진 구간을 찾아 표시하고, 그 기간과 겹치는 경제 이슈를
              붙여 줘요. 확인된 사실과 출처, 영향을 받을 수 있는 자산까지 함께
              보여 줘서 숫자만 덩그러니 남지 않아요.
            </p>
            <div className="landing-issue-mini">
              <div className="landing-issue-mini__head">
                <span className="landing-marker">1</span>
                <div>
                  <strong>{DEMO_ISSUE.title}</strong>
                  <span>{withDots(DEMO_ISSUE.eventDate)}</span>
                </div>
              </div>
              <p>{DEMO_ISSUE.fact}</p>
              <span className="landing-issue-mini__source">
                출처 · {DEMO_ISSUE.source}
              </span>
            </div>
          </article>

          <article
            className="landing-zigzag__card"
            data-side="right"
            data-reveal-center
          >
            <span className="landing-zigzag__label">성향 · 지식 테스트</span>
            <h3>상황 하나로 두 가지를 같이 확인해요</h3>
            <p>
              고르기 어려운 상황을 제시하고, 그 선택으로 지금의 투자 성향과 지식
              수준을 함께 읽어요. 결과는 표시로 끝나고 다른 화면을 잠그지
              않아요.
            </p>

            {/* 실제 테스트 화면을 줄여 놓은 모습. 진행바와 선택지 생김새를 그대로 따른다. */}
            <div className="landing-quiz" aria-hidden="true">
              <div className="landing-quiz__bar">
                <span>성향 · 지식 테스트</span>
                <strong>2 / 5</strong>
              </div>
              <span className="landing-quiz__track">
                <span style={{ width: '40%' }} />
              </span>
              <div className="landing-quiz__head">
                <span className="landing-quiz__step">문항 2</span>
                <span className="landing-quiz__type">성향</span>
              </div>
              <p className="landing-quiz__question">
                갑자기 100만원이 생겼습니다. 어떻게 하시겠어요?
              </p>
              <ul className="landing-quiz__choices">
                <li>
                  <i />
                  전부 예금에 넣는다
                </li>
                <li data-picked="true">
                  <i />
                  절반은 예금, 절반은 투자한다
                </li>
                <li>
                  <i />
                  전부 투자한다
                </li>
              </ul>
            </div>
          </article>

          <article
            className="landing-zigzag__card"
            data-side="left"
            data-reveal-center
          >
            <span className="landing-zigzag__label">네 자산</span>
            <h3>종목을 고르는 대신 비중을 정해요</h3>
            <p>
              고를 수 있는 자산은 주식, 채권, 금, 현금 네 가지예요. 어떤 종목이
              오를지 맞히는 대신, 네 자산을 어떻게 나눌지에 집중해요.
            </p>
            <ul className="landing-assets">
              {ASSET_IMAGES.map((asset, index) => (
                <li key={asset.name}>
                  <img src={asset.image} alt="" onError={hideBrokenImage} />
                  <span>{asset.name}</span>
                  <strong style={{ color: asset.color }}>
                    {DEMO_STRATEGIES[1].weights[index]}%
                  </strong>
                </li>
              ))}
            </ul>
          </article>

          <article
            className="landing-zigzag__card"
            data-side="right"
            data-reveal-center
          >
            <span className="landing-zigzag__label">포트폴리오 리허설</span>
            <h3>과거 데이터로 돌려 보고, 보관함에 담아 비교해요</h3>
            <p>
              기간과 자산별 금액을 정하면 그 시절 데이터로 결과와 최대 낙폭을
              계산해요. 설정과 결과를 한 세트로 저장해 두면 나중에 만든 전략과
              나란히 놓고 볼 수 있어요.
            </p>

            {/* 보관함에 쌓인 전략들. 실험실 데모와 같은 이름과 지표를 쓴다. */}
            <div className="landing-vault" aria-hidden="true">
              {DEMO_STRATEGIES.map((item, index) => (
                <div
                  key={item.id}
                  className="landing-vault__card"
                  style={{ '--index': index } as CSSProperties}
                >
                  <strong>{item.name}</strong>
                  <span className="landing-vault__up">
                    +{item.returnRate.toFixed(1)}%
                  </span>
                  <span className="landing-vault__down">
                    −{item.maxDrawdown.toFixed(1)}%
                  </span>
                </div>
              ))}
            </div>
          </article>
        </div>
      </div>
    </section>
  );
});

const LearningSection = memo(function LearningSection() {
  return (
    <section
      id="learning"
      className="landing-learning"
      aria-labelledby="landing-learning-title"
    >
      <div className="landing-container">
        <div className="landing-section-heading" data-reveal>
          <span className="landing-eyebrow">학습 과정</span>
          <h2 id="landing-learning-title">
            챕터를 하나 마칠 때마다 개미가 한 단계 자라요
          </h2>
          <p>
            단계는 학습이 어디까지 왔는지 보여 주는 표시예요. 투자 실력이나
            수익을 뜻하지 않아요.
          </p>
        </div>

        {/*
          네 단계를 가로로 늘어놓아야 알과 여왕개미가 한눈에 비교된다.
          세로로 쌓으면 스크롤하며 하나씩 보게 되어 자란다는 느낌이 약해진다.
        */}
        <ol className="landing-rail">
          <li
            className="landing-rail__step"
            data-reveal
            style={{ '--index': 0 } as CSSProperties}
          >
            <div
              className="landing-rail__art"
              style={{ '--art': `${START_STAGE.size}rem` } as CSSProperties}
            >
              <img src={START_STAGE.image} alt="" onError={hideBrokenImage} />
            </div>
            <span className="landing-rail__dot" aria-hidden="true" />
            <span className="landing-rail__stage">
              {START_STAGE.stage} · {START_STAGE.name}
            </span>
            <strong className="landing-rail__chapter">시작</strong>
            <p>아직 아무것도 배우지 않은 상태</p>
          </li>

          {LEARNING_STEPS.map((step, index) => (
            <li
              key={step.chapter}
              className="landing-rail__step"
              data-reveal
              style={{ '--index': index + 1 } as CSSProperties}
            >
              <div
                className="landing-rail__art"
                style={{ '--art': `${step.size}rem` } as CSSProperties}
              >
                <img src={step.image} alt="" onError={hideBrokenImage} />
              </div>
              <span className="landing-rail__number" aria-hidden="true">
                {index + 1}
              </span>
              <span className="landing-rail__stage">
                {step.stage} · {step.stageName}
              </span>
              <strong className="landing-rail__chapter">{step.chapter}</strong>
              <h3>{step.title}</h3>
              <p>{step.short}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
});

const LabSection = memo(function LabSection() {
  const [selected, setSelected] = useState(1);
  const strategy = DEMO_STRATEGIES[selected];
  const points = DEMO_DATES.map((date, index) => ({
    date,
    value: strategy.values[index],
  }));

  return (
    <section
      id="lab"
      className="landing-lab"
      aria-labelledby="landing-lab-title"
    >
      <div className="landing-container landing-lab__inner">
        <div className="landing-lab__copy" data-reveal>
          <span className="landing-eyebrow landing-eyebrow--inverse">
            전략 실험실
          </span>
          <h2 id="landing-lab-title">
            같은 기간, 다른 배분.
            <br />
            수익률과 낙폭이 같이 움직여요.
          </h2>
          <p>
            배분을 바꾸면 최종 금액만 달라지는 게 아니라 버텨야 했던 낙폭도 같이
            달라져요. 표시된 구간을 보면 그때 무슨 일이 있었는지까지 이어서 읽을
            수 있어요.
          </p>
        </div>

        <div className="landing-lab__panel" data-reveal>
          <div className="landing-lab__head">
            <div
              className="landing-tabs"
              role="group"
              aria-label="배분 예시 선택"
            >
              {DEMO_STRATEGIES.map((item, index) => (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={index === selected}
                  onClick={() => setSelected(index)}
                >
                  {item.name}
                </button>
              ))}
            </div>
            <span className="landing-lab__period">
              2020.01 — 2020.12 · 예시 데이터
            </span>
          </div>

          <p className="landing-lab__summary">{strategy.summary}</p>

          <div className="landing-lab__allocation">
            {/* 차트를 받아오는 동안 자리만 잡아 둔다. 비면 아래 내용이 튀어 오른다. */}
            <Suspense
              fallback={<span className="landing-lab__donut-placeholder" />}
            >
              <DonutChart
                segments={ASSET_LABELS.map((asset, index) => ({
                  label: asset.name,
                  value: strategy.weights[index],
                  color: asset.color,
                }))}
                size={120}
                thickness={18}
              />
            </Suspense>
            <ul>
              {ASSET_LABELS.map((asset, index) => (
                <li key={asset.key}>
                  <span
                    style={{ background: asset.color }}
                    aria-hidden="true"
                  />
                  <span>{asset.name}</span>
                  <strong>{strategy.weights[index]}%</strong>
                </li>
              ))}
            </ul>
          </div>

          <Suspense
            fallback={<div className="landing-lab__chart-placeholder" />}
          >
            <ValueLineChart
              points={points}
              baseline={10_000_000}
              intervals={[DEMO_INTERVAL]}
              label={`${strategy.name} 배분의 2020년 평가금액 예시`}
              seriesLabel={strategy.name}
              className="aspect-[760/260]"
              formatValue={formatManwon}
              formatDate={formatShortDate}
            />
          </Suspense>

          <dl className="landing-metrics" aria-live="polite">
            <div>
              <dt>최종 평가금액</dt>
              <dd>
                {formatManwon(strategy.values[strategy.values.length - 1])}
              </dd>
            </div>
            <div>
              <dt>누적 수익률</dt>
              <dd className="landing-metrics__up">
                +{strategy.returnRate.toFixed(1)}%
              </dd>
            </div>
            <div>
              <dt>최대 낙폭</dt>
              <dd className="landing-metrics__down">
                −{strategy.maxDrawdown.toFixed(1)}%
              </dd>
            </div>
          </dl>

          <div className="landing-lab__issue">
            <div className="landing-lab__issue-head">
              <span className="landing-marker">1</span>
              <div>
                <strong>{DEMO_ISSUE.title}</strong>
                <span>
                  {withDots(DEMO_INTERVAL.startDate)} —{' '}
                  {withDots(DEMO_INTERVAL.endDate)} 구간과 겹쳐요
                </span>
              </div>
            </div>
            <p className="landing-lab__issue-fact">{DEMO_ISSUE.fact}</p>
            <dl className="landing-lab__issue-meta">
              <div>
                <dt>관련 자산</dt>
                <dd>{DEMO_ISSUE.relatedAssets.join(' · ')}</dd>
              </div>
              <div>
                <dt>영향 경로</dt>
                <dd>{DEMO_ISSUE.impact}</dd>
              </div>
              <div>
                <dt>남는 불확실성</dt>
                <dd>{DEMO_ISSUE.uncertainty}</dd>
              </div>
            </dl>
            <span className="landing-lab__issue-source">
              출처 · {DEMO_ISSUE.source}
            </span>
          </div>
        </div>
      </div>
    </section>
  );
});

const FactSection = memo(function FactSection() {
  return (
    <section className="landing-facts" aria-label="클라셋 구성 요약">
      <div className="landing-container landing-facts__grid">
        {FACTS.map((fact, index) => (
          <div
            key={fact.unit}
            data-reveal
            style={{ '--index': index } as CSSProperties}
          >
            <strong>
              {fact.value}
              <span>{fact.unit}</span>
            </strong>
            <p>{fact.description}</p>
          </div>
        ))}
      </div>
    </section>
  );
});

const FinalCtaSection = memo(function FinalCtaSection() {
  return (
    <section className="landing-final" aria-labelledby="landing-final-title">
      <div className="landing-container landing-final__inner">
        <img
          className="landing-final__art"
          src={eggImage}
          alt="알 캐릭터"
          onError={hideBrokenImage}
        />
        <h2 id="landing-final-title">
          지금 내 투자 성향부터
          <br />
          확인해 볼까요?
        </h2>
        <p>상황 하나를 고르는 것으로 시작해요. 회원가입은 나중에 해도 돼요.</p>
        <Link
          to="/diagnosis"
          className={buttonClassName({
            variant: 'primary',
            size: 'lg',
            className: 'landing-cta landing-final__button',
          })}
        >
          테스트 시작하기
        </Link>
      </div>
    </section>
  );
});

const LandingFooter = memo(function LandingFooter() {
  return (
    <footer className="landing-footer">
      <div className="landing-container landing-footer__inner">
        <div>
          <BrandLogo />
          <p>
            투자 개념을 배우고 나만의 자산 배분을 과거 시장에서 연습하는 투자
            학습 서비스
          </p>
        </div>
        <p className="landing-footer__disclaimer">
          클라셋이 보여 주는 결과는 모두 과거 데이터를 바탕으로 한 학습용
          자료예요. 특정 종목이나 전략을 권유하지 않아요.
        </p>
      </div>
    </footer>
  );
});

export default function LandingPage() {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const heroRef = useRef<HTMLElement | null>(null);
  const anchorRef = useRef<HTMLDivElement | null>(null);
  const slotRef = useRef<HTMLSpanElement | null>(null);
  useRevealOnScroll(rootRef);
  const { t, geom, reduced, locked } = useHeroMorph(
    heroRef,
    anchorRef,
    slotRef,
  );

  /*
   * 확대 → C로 접힘 → 로고 완성(제자리) → 0.72~0.88 사이는 그대로 멈춰 로고를 보여 준다
   * → 헤더로 날아가며 축소 → 진짜 로고에 인계.
   * 단계끼리 조금씩 겹쳐 둔다. 딱 끊어 이어 붙이면 동작이 토막나 보인다.
   */
  const zoom = easeInOut(phase(t, 0.02, 0.2));
  const shape = easeInOut(phase(t, 0.18, 0.5));
  const gather = easeInOut(phase(t, 0.5, 0.66));
  const letters = phase(t, 0.52, 0.68);
  const swap = phase(t, 0.58, 0.72);
  const fly = easeInOut(phase(t, 0.88, 0.98));
  const handoff = phase(t, 0.96, 1);

  // 출발 자리 → 로고를 보여 주는 자리 → 헤더 순으로 두 번 보간한다.
  const zoomed = geom ? lerp(geom.baseD, geom.peakD, zoom) : 0;
  const gathered = geom ? lerp(zoomed, geom.displayD, gather) : 0;
  const diameter = geom ? lerp(gathered, geom.logoD, fly) : 0;
  const centerX = geom
    ? lerp(lerp(geom.from.x, geom.display.x, gather), geom.to.x, fly)
    : 0;
  const centerY = geom
    ? lerp(lerp(geom.from.y, geom.display.y, gather), geom.to.y, fly)
    : 0;

  return (
    <div className="landing-page" ref={rootRef}>
      <LandingHeader slotRef={slotRef} logoOpacity={reduced ? 1 : handoff} />
      <main>
        <HeroSection
          heroRef={heroRef}
          anchorRef={anchorRef}
          legendOpacity={reduced ? 1 : 1 - phase(t, 0.12, 0.3)}
          reduced={reduced}
          locked={locked}
        />
        <StatementSection />
        <FeatureSection />
        <LearningSection />
        <LabSection />
        <FactSection />
        <FinalCtaSection />
      </main>
      <LandingFooter />

      {/* 히어로에서 출발해 헤더 로고 자리에 앉는 마크. 레이아웃에 영향을 주지 않도록 fixed. */}
      {geom && !reduced && !locked && (
        <LogoMorph
          shape={shape}
          letters={letters}
          swap={swap}
          size={`${diameter}px`}
          className="landing-flying-mark"
          style={{
            transform: `translate(${centerX - diameter * C_CENTER_RATIO}px, ${centerY - diameter / 2}px)`,
            opacity: 1 - handoff,
          }}
        />
      )}
    </div>
  );
}
