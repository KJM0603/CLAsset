import {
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

import worldMapImage from '@/assets/home/world-map.png';
import assetBondImage from '@/assets/landing/asset-bond.png';
import assetCashImage from '@/assets/landing/asset-cash.png';
import assetGoldImage from '@/assets/landing/asset-gold.png';
import assetStockImage from '@/assets/landing/asset-stock.png';
import eggImage from '@/assets/landing/char-egg-v3.png';
import littleAntImage from '@/assets/landing/char-little-v3.png';
import queenAntImage from '@/assets/landing/char-queen-v4.png';
import workerAntImage from '@/assets/landing/char-worker-v3.png';
import logoImage from '@/assets/landing/logo-classet.png';
import FlyingEgg from '@/components/landing/FlyingEgg';
import {
  clamp,
  easeInOut,
  lerp,
  phase,
  prefersReducedMotion,
} from '@/components/landing/scrollMotion';
import { buttonClassName } from '@/components/ui/buttonStyles';
import { assetChartColors } from '@/components/ui/chart/chartColors';
import { useAuth } from '@/features/auth/AuthProvider';
import './LandingPage.css';

/*
 * 랜딩은 진입 화면이라 초기 번들에 정적으로 남는다. 차트를 그대로 들여오면 ApexCharts가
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
    name: '안전추구형',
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
    name: '위험중립형',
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
    name: '공격투자형',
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

/**
 * 학습을 시작하기 전의 단계. 챕터에 속하지 않아 여정의 출발점으로만 놓는다.
 * 레일이 이 값을 그대로 그리므로 화면에 보이는 문구는 여기 한 곳에만 둔다.
 */
const START_STAGE = {
  name: '알',
  title: '나의 투자 공부, 여기서 시작',
  description: '기초부터 한 단계씩 배워요.',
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
    title: '투자 개념 익히기',
    short: '금리·자산·분산·위험을 예시와 문제로 이해해요.',
    stageName: '작은 개미',
    image: littleAntImage,
    size: 6.5,
  },
  {
    chapter: 'CHAPTER 2',
    title: '네 자산으로 배분 연습하기',
    short: '시장 상황을 읽고 비중을 정해 결과를 비교해요.',
    stageName: '일개미',
    image: workerAntImage,
    size: 8.5,
  },
  {
    chapter: 'CHAPTER 3',
    title: '과거 상황에서 직접 판단하기',
    // Chapter 3의 기간은 고정이라 '기간을 고른다'고 쓰지 않는다. 고르는 것은 전략 쪽이다.
    short: '당시 정보로 전략을 세우고 실제 과거 결과를 확인해요.',
    stageName: '여왕개미',
    image: queenAntImage,
    size: 10.5,
  },
] as const;

/** 예시 배분이 저절로 다음으로 넘어가는 간격. */
const DEMO_ROTATE_MS = 1200;

/** 전략 실험실에서 실제로 밟는 순서. 왼쪽 소개 글이 오른쪽 데모보다 넓은 기능을 가리킨다. */
const LAB_STEPS = [
  { title: '직접 구성해요', description: '기간·종목·자산별 금액을 정해요.' },
  {
    title: '결과를 살펴봐요',
    description: '수익률과 최대 낙폭, 자산별 기여를 확인해요.',
  },
  {
    title: '그때의 경제 뉴스를 살펴봐요',
    description: '그래프의 주요 변동 구간과 관련된 경제 뉴스·분석을 확인해요.',
  },
] as const;

/*
 * 구성 요약. '정답 0개'는 기초 개념 확인 문제에 정답이 있는 것과 어긋나 빼 두었다.
 */
const FACTS = [
  {
    value: '3',
    unit: '개 챕터',
    description: '개념 이해부터 과거 상황에서의 판단까지',
  },
  { value: '4', unit: '종 자산', description: '주식 · 채권 · 금 · 현금' },
  {
    value: '1',
    unit: '번의 테스트',
    description: '성향과 기초 지식을 함께 확인',
  },
] as const;

const hideBrokenImage = (event: SyntheticEvent<HTMLImageElement>) => {
  event.currentTarget.hidden = true;
};

const formatManwon = (value: number) =>
  `${Math.round(value / 10_000).toLocaleString('ko-KR')}만원`;

const formatShortDate = (date: string) => date.slice(0, 7).replace('-', '.');

const withDots = (date: string) => date.replaceAll('-', '.');

/** 알이 히어로에서 레일 자리로 날아가는 구간과 두 끝점. */
interface EggFlight {
  /** 히어로에 붙어 있을 때 알 발밑의 뷰포트 좌표 */
  from: { x: number; y: number };
  /** 레일 알자리 발밑의 문서 좌표. 스크롤해도 변하지 않는다. */
  to: { x: number; pageY: number };
  /** 히어로에서의 알 높이와 레일 알자리 높이 */
  fromH: number;
  toH: number;
  /** 알이 떠나는 스크롤 위치와 자리에 앉는 스크롤 위치 */
  start: number;
  end: number;
}

/** 알자리 발밑이 화면의 이 높이에 닿는 순간 앉는다. 네 단계가 한눈에 들어오는 자리다. */
const EGG_LANDING_RATIO = 0.62;

/**
 * 알이 발판을 떠나는 지점. 히어로 위에서부터 화면 높이의 이 비율만큼 스크롤하면 출발한다.
 * 흔한 화면 높이에서 휠 두 번쯤에 해당한다. 히어로가 밀려나기 시작할 때까지 기다리면
 * 일고여덟 번을 굴려야 해서 알이 한참 뒤에야 따라붙는다.
 */
const EGG_START_RATIO = 0.2;

/**
 * 비행 중간에 알이 가장 커지는 정도. 레일 자리 크기의 배수다.
 *
 * 지도 위의 알은 섬과의 원근이 맞아야 해서 작을 수밖에 없는데, 그 크기 그대로 내려오면
 * 좌우로 뛰는 것도 줄어드는 것도 보이지 않는다. 발판을 떠나는 순간 앞으로 다가오듯 부풀렸다가
 * 레일 자리로 물러나게 해서, 크게 뛰던 알이 빨려 들어가는 모양을 되살린다.
 */
const EGG_SWELL = 3.2;

/**
 * 지도 위처럼 알이 작을 때 쓰는 점프 배수.
 *
 * 점프 폭은 알 높이의 백분율이라, 섬과 원근을 맞춘 30px짜리 알은 그대로 두면 ±2px밖에
 * 움직이지 않아 뛰는 것이 보이지 않는다. 작은 캐릭터는 제 몸 대비 더 크게 움직여야 눈에 띈다.
 */
const EGG_HOP_PARKED = 1.6;

/**
 * 비행 한 지점에서의 알 높이(px).
 *
 * 출발·도착 크기를 잇는 값에 가운데가 볼록한 종 모양을 얹는다. 양 끝에서 종이 0이 되므로
 * 발판에서 떨어져 나올 때도, 레일에 앉을 때도 크기가 튀지 않는다. 좌우 점프 폭은 알 높이의
 * 백분율이라 이 곡선을 따라 저절로 같이 커졌다 작아진다.
 */
function eggSize(flight: EggFlight, t: number, eased: number) {
  const bell = Math.sin(Math.PI * t);
  return (
    lerp(flight.fromH, flight.toH, eased) + flight.toH * (EGG_SWELL - 1) * bell
  );
}

/**
 * 히어로의 알이 학습 과정 레일 첫 칸의 알자리로 내려가는 구간과 좌표를 잰다.
 *
 * 두 끝점은 서로 다른 좌표계에 산다. 출발 자리는 히어로가 sticky라 뷰포트 기준으로 제자리고,
 * 도착 자리는 문서 흐름 위에 있어 스크롤하면 뷰포트 좌표가 계속 올라온다. 그래서 도착은
 * 문서 좌표로 재 두고, 그릴 때 scrollY를 빼서 화면으로 옮긴다. 뷰포트 좌표끼리 바로 섞으면
 * 알이 중간에 화면 아래로 푹 꺼졌다가 다시 떠오르는 궤적이 나온다.
 *
 * 스크롤을 처리하는 동안에는 rect를 읽지 않는다. 아직 떠나기 전일 때만 도착 자리를 다시 재
 * 뒤늦게 실리는 글꼴이나 이미지로 레이아웃이 밀려도 착지가 어긋나지 않게 한다.
 */
function useEggFlight(
  heroRef: RefObject<HTMLElement | null>,
  anchorRef: RefObject<HTMLSpanElement | null>,
  nestRef: RefObject<HTMLDivElement | null>,
) {
  const [reduced] = useState(prefersReducedMotion);
  const [state, setState] = useState<{
    t: number;
    scroll: number;
    flight: EggFlight | null;
    landed: boolean;
  }>({ t: 0, scroll: 0, flight: null, landed: false });

  const shownRef = useRef(0);
  const frameRef = useRef(0);
  const landedRef = useRef(false);
  const flightRef = useRef<EggFlight | null>(null);

  useEffect(() => {
    const hero = heroRef.current;
    const anchor = anchorRef.current;
    const nest = nestRef.current;
    // 연출을 켤 수 없는 자리에서는 알이 히어로에 그대로 서 있고 레일도 제 갈 길을 간다.
    if (reduced || !hero || !anchor || !nest) return undefined;

    const measure = (): EggFlight | null => {
      const heroRect = hero.getBoundingClientRect();
      const anchorRect = anchor.getBoundingClientRect();
      const nestRect = nest.getBoundingClientRect();
      const scroll = window.scrollY;
      const view = window.innerHeight;

      /*
       * 알이 발판을 떠나는 지점. 히어로는 아직 화면에 고정돼 있으므로, 알만 발판에서
       * 떨어져 나가고 지도는 제자리에 남는다. 이 값은 궤적에 들어가지 않아서
       * 출발 시점만 당겨질 뿐 내려오는 모양은 달라지지 않는다.
       */
      const start = heroRect.top + scroll + view * EGG_START_RATIO;
      const end = nestRect.bottom + scroll - view * EGG_LANDING_RATIO;

      /*
       * 잴 것이 없거나(jsdom·서버 렌더) 구간이 너무 짧으면 연출을 걸지 않는다.
       * 미디어쿼리로 화면을 나누는 것보다 실제 레이아웃을 보고 정하는 편이 낫다.
       */
      if (end - start < view * 0.3) return null;

      /*
       * 출발 자리는 히어로가 붙어 있는 동안에만 제 값이다. 히어로가 이미 지나간 뒤에 재면
       * 화면 위로 밀려난 앵커를 출발점으로 삼아 알이 엉뚱한 데서 날아온다. 그럴 때는
       * 앞서 잰 값을 쓰고, 그것도 없으면(스크롤을 복원한 채 들어온 경우) 연출을 건너뛴다.
       */
      let from = flightRef.current?.from;
      if (scroll <= start) {
        // 발판 상자가 알 그림과 같은 크기라 바닥이 곧 알의 발밑이다.
        const foot = anchorRect.bottom;
        // 짧은 화면에서 출발 자리가 화면 밖으로 밀리면 그때도 연출을 걸지 않는다.
        if (foot < view * 0.1 || foot > view * 0.98) return null;
        from = { x: anchorRect.left + anchorRect.width / 2, y: foot };
      }
      if (!from) return null;

      return {
        from,
        to: {
          x: nestRect.left + nestRect.width / 2,
          pageY: nestRect.bottom + scroll,
        },
        fromH: anchorRect.height,
        toH: nestRect.height,
        start,
        end,
      };
    };

    const readProgress = () => {
      const flight = flightRef.current;
      return flight
        ? clamp((window.scrollY - flight.start) / (flight.end - flight.start))
        : 0;
    };

    /*
     * 잴 수 없는 순간에는 직전 값을 그대로 둔다. 비워 버리면 진행도가 0에 묶여
     * 비행이 영영 시작되지 않는다.
     */
    const remeasure = () => {
      const next = measure();
      if (next) flightRef.current = next;
      return flightRef.current;
    };

    const commit = (t: number) => {
      if (t >= 0.999) {
        landedRef.current = true;
        frameRef.current = 0;
        setState((prev) => ({
          ...prev,
          t: 1,
          scroll: window.scrollY,
          landed: true,
        }));
        return;
      }
      setState((prev) => ({
        ...prev,
        t,
        scroll: window.scrollY,
        flight: flightRef.current,
      }));
    };

    /*
     * 휠은 한 번에 100px씩 건너뛴다. 비행 구간이 한 화면 남짓이라 그 값을 그대로 쓰면
     * 알이 계단처럼 튄다. 목표치를 향해 매 프레임 조금씩 따라가게 해서 사이를 메운다.
     * 이 지연이 알을 한 박자 뒤처져 따라오게 만들어 캐릭터에도 맞는다.
     */
    const follow = () => {
      const wanted = readProgress();
      const gap = wanted - shownRef.current;
      const settled = Math.abs(gap) < 0.001;
      shownRef.current = settled ? wanted : shownRef.current + gap * 0.18;

      // 목표가 아니라 실제로 도착한 다음에 앉혀야 마지막에 튀지 않는다.
      commit(shownRef.current);
      if (landedRef.current) return;
      frameRef.current = settled ? 0 : requestAnimationFrame(follow);
    };

    const onScroll = () => {
      // 한 번 자리에 앉은 알은 되돌리지 않는다. 다시 올라가도 히어로로 돌아오지 않는다.
      if (landedRef.current) return;

      /*
       * 아직 떠나기 전이라면 도착 자리를 다시 잰다. 문서 좌표는 한 번만 재는 값이라
       * 위쪽 내용이 늦게 자리를 잡으면 어긋나는데, 출발 직전에 다시 재면 그 틈이 사라진다.
       * 나는 중에 다시 재면 구간이 바뀌어 알이 순간이동하므로 그때는 건드리지 않는다.
       */
      const current = flightRef.current;
      if (!current || window.scrollY <= current.start) remeasure();

      // 화면을 그리지 않는 동안에는 rAF가 돌지 않으므로 값을 바로 맞춘다.
      if (document.hidden) {
        shownRef.current = readProgress();
        commit(shownRef.current);
        return;
      }

      if (!frameRef.current) frameRef.current = requestAnimationFrame(follow);
    };

    const refresh = () => {
      // 나는 중에 구간을 다시 잡으면 알이 순간이동한다. 아직 떠나기 전이거나 앉은 뒤에만 잰다.
      if (landedRef.current) return;
      if (shownRef.current > 0 && shownRef.current < 1) return;
      setState((prev) => ({ ...prev, flight: remeasure() }));
      onScroll();
    };

    let lastWidth = window.innerWidth;
    const onResize = () => {
      /*
       * 모바일에서 주소창이 접히면 높이만 바뀐 resize가 온다. 높이는 svh로 잡아 두어
       * 그 변화를 따라가지 않으므로 구간도 그대로다. 폭이 같으면 다시 재지 않는다.
       */
      if (window.innerWidth === lastWidth) return;
      lastWidth = window.innerWidth;
      refresh();
    };

    remeasure();
    shownRef.current = readProgress();
    setState({
      t: shownRef.current,
      scroll: window.scrollY,
      flight: flightRef.current,
      landed: shownRef.current >= 0.999,
    });
    landedRef.current = shownRef.current >= 0.999;

    /*
     * 알이 일찍 떠나는 만큼 도착 자리를 다시 잴 수 있는 창도 짧아진다. 글꼴이 늦게 실려
     * 학습 과정 제목 높이가 바뀌면 착지가 어긋나므로, 문서 로드가 끝나면 한 번 다시 잰다.
     */
    if (document.readyState !== 'complete') {
      window.addEventListener('load', refresh, { once: true });
    }
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize);
    return () => {
      cancelAnimationFrame(frameRef.current);
      // 취소한 번호를 남겨 두면 다음 실행이 프레임을 이미 잡은 줄 알고 한 번도 안 돈다.
      frameRef.current = 0;
      window.removeEventListener('load', refresh);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
    };
  }, [anchorRef, heroRef, nestRef, reduced]);

  return { ...state, reduced };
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

function LandingHeader() {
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
        <Link to="/" aria-label="CLAsset 홈" className="landing-header__brand">
          <img
            className="landing-header__logo"
            src={logoImage}
            alt=""
            onError={hideBrokenImage}
          />
        </Link>

        <nav aria-label="랜딩 페이지 주요 메뉴" className="landing-header__nav">
          <a href="#learning">학습 과정</a>
          <a href="#lab">전략 실험실</a>
          <a href="#features">클라셋의 특징</a>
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
  anchorRef: RefObject<HTMLSpanElement | null>;
  /**
   * 비행이 서지 않아 알을 지도 위에 그냥 세워 두는 경우.
   * 착지 여부로 판단하면 앉은 뒤에 알이 지도로 돌아와 두 마리가 된다.
   */
  parked: boolean;
  /** 연출을 끄고 정지 화면으로 보여 주는 경우 */
  reduced: boolean;
}

function HeroSection({
  heroRef,
  anchorRef,
  parked,
  reduced,
}: HeroSectionProps) {
  return (
    <section
      ref={heroRef}
      className="landing-hero"
      data-scrub={!reduced}
      aria-labelledby="landing-title"
    >
      <div className="landing-hero__sticky">
        <div className="landing-container landing-hero__inner">
          <div className="landing-hero__copy">
            <span className="landing-eyebrow">
              배우고 실험하는 투자 학습 서비스
            </span>
            {/*
             * 의미 단위로만 끊는다. 이 <br>는 넓은 화면에서 두 줄을 만들고, 좁은 화면에서는
             * 각 줄이 그 안에서 한 번 더 접힌다. nowrap을 걸지 않아 가로로 넘치지 않는다.
             */}
            <h1 id="landing-title">
              투자를 배우고,
              <br />
              나만의 기준을 세우다.
            </h1>
            <p className="landing-hero__lead">
              기초 개념을 익히고,{' '}
              <span className="landing-nowrap">주식·채권·금·현금</span>으로
              나만의 포트폴리오를 만들어 보세요.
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
                전략 실험실 미리보기
              </a>
            </div>
            {/* '회원가입 없이'는 테스트에만 걸리는 말이라 그 문장 안에 가둬 둔다. */}
            <p className="landing-hero__note">
              <span>성향과 기초 지식을 함께 확인해요.</span>
              <span>테스트는 회원가입 없이 시작할 수 있어요.</span>
            </p>
          </div>

          <div className="landing-hero__visual">
            <span className="landing-hero__glow" aria-hidden="true" />
            <div className="landing-hero__map">
              <img
                src={worldMapImage}
                alt="네 단계 학습 여정을 그린 지도"
                width="1671"
                height="941"
                fetchPriority="high"
                onError={hideBrokenImage}
              />
              {/*
               * 1번 섬의 발판. 알의 출발 자리이자 비행이 재는 상자다.
               * 날아가는 알은 position: fixed라 떠난 뒤에는 이 자리가 비워진다.
               */}
              <span className="landing-hero__nest" ref={anchorRef}>
                {parked && (
                  <FlyingEgg
                    height="var(--egg-h)"
                    className="landing-hero__egg"
                  />
                )}
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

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
            한 번의 결과를,
            <br />
            다음 선택의 근거로.
          </h2>
          <p>
            배분의 차이를 비교하고, 결과에 영향을 준 자산을 살펴보세요. 내
            전략을 다시 검토할 때 필요한 근거를 모아갈 수 있어요.
          </p>
        </div>

        {/* 한 장씩 좌우에서 들어온다. 한 화면에 몰아 보여 주지 않고 스크롤을 따라 하나씩 읽게 한다. */}
        <div className="landing-zigzag">
          <article
            className="landing-zigzag__card"
            data-side="left"
            data-reveal-center
          >
            <span className="landing-zigzag__label">같은 조건 비교</span>
            <h3>같은 시장, 다르게 나눴을 때의 차이</h3>
            <p>
              같은 기간과 투자금, 같은 주식 구성에서 자산 비중이 달랐다면 결과는
              어땠을까요? 다른 배분의 수익률과 최대 낙폭을 나란히 보고, 그래프를
              겹쳐 차이를 확인해요.
            </p>

            {/*
             * 비교의 대상이 되는 네 자산. 여기에 비중 숫자를 박아 두면 특정 배분이
             * 기준인 것처럼 읽혀, 이름만 남기고 값은 실험실 데모에만 둔다.
             */}
            <p className="landing-figure-note">비중을 비교하는 네 자산</p>
            <ul className="landing-assets">
              {ASSET_IMAGES.map((asset) => (
                <li key={asset.name}>
                  <img src={asset.image} alt="" onError={hideBrokenImage} />
                  <span>{asset.name}</span>
                </li>
              ))}
            </ul>
          </article>

          <article
            className="landing-zigzag__card"
            data-side="right"
            data-reveal-center
          >
            <span className="landing-zigzag__label">결과와 시장 맥락</span>
            <h3>어떤 자산이 결과를 바꿨는지 한눈에</h3>
            <p>
              주요 상승·하락 구간에서 각 자산이 얼마나 움직였고, 내 결과에
              얼마나 기여했는지 살펴봐요. 제공 범위 안에서는 같은 시기의 경제
              이슈도 함께 확인할 수 있어요.
            </p>

            {/*
             * 경제 이슈 제공 범위가 아직 좁아, 2020년 카드가 조회 결과처럼 읽히지 않도록
             * 예시임을 카드 위아래에서 밝힌다.
             */}
            <p className="landing-figure-note">경제 이슈 카드 예시</p>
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
            <p className="landing-figure-note landing-figure-note--after">
              실제 경제 이슈는 제공 범위에 따라 표시돼요.
            </p>
          </article>

          <article
            className="landing-zigzag__card"
            data-side="left"
            data-reveal-center
          >
            <span className="landing-zigzag__label">보관함과 반복 실험</span>
            <h3>내 전략을 남기고, 다음 실험으로</h3>
            <p>
              전략에 이름을 붙여 설정과 결과를 함께 보관해요. 저장한 전략을 다시
              꺼내 살펴보고, 구성을 바꿔 새로운 실험을 이어가세요.
            </p>

            {/* 보관함에 쌓인 전략들. 실험실 데모와 같은 이름과 지표를 쓴다. */}
            <p className="landing-figure-note">보관함 화면 예시</p>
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

interface LearningSectionProps {
  /** 날아온 알이 앉을 자리. 알 그림이 아니라 상자를 잰다. */
  nestRef: RefObject<HTMLDivElement | null>;
  /** 알이 아직 오는 중이면 레일의 알자리를 비워 둔다. */
  waiting: boolean;
}

const LearningSection = memo(function LearningSection({
  nestRef,
  waiting,
}: LearningSectionProps) {
  return (
    <section
      id="learning"
      className="landing-learning"
      aria-labelledby="landing-learning-title"
    >
      <div className="landing-container">
        <div className="landing-section-heading" data-reveal>
          <span className="landing-eyebrow">학습 과정</span>
          {/* 구역에서 가장 큰 글씨는 학습의 가치가 가져간다. 캐릭터 안내는 레일 아래로 내렸다. */}
          <h2 id="landing-learning-title">
            개념을 익히고,
            <br />
            직접 판단하는 연습까지.
          </h2>
          <p>세 단계의 학습으로 배운 내용을 직접 적용해 보세요.</p>
        </div>

        {/*
          네 단계를 가로로 늘어놓아야 알과 여왕개미가 한눈에 비교된다.
          세로로 쌓으면 스크롤하며 하나씩 보게 되어 자란다는 느낌이 약해진다.
        */}
        <ol className="landing-rail" data-reveal data-waiting={waiting}>
          {/*
            알 칸은 스태거에서 빼 둔다. 날아온 알이 정확히 이 자리에 앉는데, 칸까지 같이
            밀려 올라오면 착지 지점이 어긋나 알이 도착하자마자 튀어오른다.
          */}
          <li
            className="landing-rail__step landing-rail__step--egg"
            style={{ '--index': 0 } as CSSProperties}
          >
            <div
              className="landing-rail__art"
              ref={nestRef}
              style={{ '--art': `${START_STAGE.size}rem` } as CSSProperties}
            >
              <img src={START_STAGE.image} alt="" onError={hideBrokenImage} />
            </div>
            <span className="landing-rail__dot" aria-hidden="true" />
            <span className="landing-rail__stage">{START_STAGE.name}</span>
            {/* 알은 챕터가 아니라 출발점이라 챕터 라벨 없이 제목만 둔다. */}
            <h3>{START_STAGE.title}</h3>
            <p>{START_STAGE.description}</p>
          </li>

          {LEARNING_STEPS.map((step, index) => (
            <li
              key={step.chapter}
              className="landing-rail__step"
              style={{ '--index': index } as CSSProperties}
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
              <strong className="landing-rail__chapter">
                {step.chapter} · <span>{step.stageName}</span>
              </strong>
              <h3>{step.title}</h3>
              <p>{step.short}</p>
            </li>
          ))}
        </ol>

        {/*
         * 캐릭터 설명은 학습 가치보다 뒤에 온다. 레일을 본 다음에야 '자란다'는 말이 와닿고,
         * 구역의 첫 문장을 캐릭터가 가져가면 무엇을 배우는지가 밀려난다.
         */}
        <div className="landing-rail-note" data-reveal>
          <p>챕터를 마칠 때마다 개미도 한 단계씩 자라요.</p>
          <p className="landing-rail-note__sub">
            캐릭터는 완료한 학습 단계를 나타내요.
          </p>
        </div>
      </div>
    </section>
  );
});

const LabSection = memo(function LabSection() {
  const [selected, setSelected] = useState(1);
  /*
   * 직접 한 번이라도 고르면 자동 전환을 멈춘다. 고른 배분이 1.2초 뒤에 넘어가 버리면
   * 버튼을 누른 뜻이 사라진다.
   */
  const [picked, setPicked] = useState(false);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const strategy = DEMO_STRATEGIES[selected];
  const points = DEMO_DATES.map((date, index) => ({
    date,
    value: strategy.values[index],
  }));

  useEffect(() => {
    // 연출을 줄이는 환경에서는 화면이 저절로 움직이지 않아야 한다.
    if (picked || prefersReducedMotion()) return undefined;

    const panel = panelRef.current;
    let timer = 0;
    const start = () => {
      if (timer) return;
      timer = window.setInterval(() => {
        setSelected((prev) => (prev + 1) % DEMO_STRATEGIES.length);
      }, DEMO_ROTATE_MS);
    };
    const stop = () => {
      window.clearInterval(timer);
      timer = 0;
    };

    /*
     * 패널이 화면에 있을 때만 돌린다. 랜딩은 길어서 이 구역이 한참 아래에 있는데,
     * 안 보이는 동안에도 1.2초마다 차트를 다시 그리면 그만큼을 계속 태운다.
     */
    if (!panel || !('IntersectionObserver' in window)) {
      start();
      return stop;
    }

    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) start();
      else stop();
    });
    observer.observe(panel);
    return () => {
      observer.disconnect();
      stop();
    };
  }, [picked]);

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
            그때, 내 전략으로
            <br />
            투자했다면 어땠을까요?
          </h2>
          <p>
            궁금한 과거 기간을 고르고,{' '}
            <span className="landing-nowrap">주식·채권·금·현금</span>에 투자할
            금액을 직접 정해 보세요.
          </p>

          {/* 카드 세트가 아니라 번호 목록이다. 오른쪽 데모 패널이 화면의 무게를 가져가야 한다. */}
          <ol className="landing-lab__steps">
            {LAB_STEPS.map((step) => (
              <li key={step.title}>
                <strong>{step.title}</strong>
                <span>{step.description}</span>
              </li>
            ))}
          </ol>

          <p className="landing-lab__access">
            로그인하면 학습 진도와 관계없이 이용할 수 있어요.
          </p>
        </div>

        <div className="landing-lab__panel" data-reveal ref={panelRef}>
          {/*
           * 왼쪽 글이 실제 기능을, 이 패널이 제한된 미리보기를 맡는다. 둘을 가르는 표시가
           * 없으면 예시 수치가 서비스가 계산해 준 결과처럼 읽힌다.
           */}
          <div className="landing-lab__panel-intro">
            <h3 className="landing-lab__panel-title">
              배분을 바꾸면 결과는 어떻게 달라질까요?
            </h3>
            <p className="landing-lab__panel-desc">
              아래는 배분 예시를 바꿔보는 미리보기예요.
            </p>
          </div>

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
                  onClick={() => {
                    setSelected(index);
                    setPicked(true);
                  }}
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

          {/* 저절로 넘어가는 동안 읽어 주면 1.2초마다 끼어든다. 직접 고른 뒤에만 알린다. */}
          <dl className="landing-metrics" aria-live={picked ? 'polite' : 'off'}>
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

          <p className="landing-lab__demo-note">
            <span>배분에 따른 차이를 보여주는 예시예요.</span>
            <span>실제 백테스트 결과가 아니에요.</span>
          </p>

          <p className="landing-figure-note">경제 이슈 카드 예시</p>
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
          <p className="landing-figure-note landing-figure-note--after">
            <span>서비스에서 조회된 결과가 아닌 화면 구성 예시예요.</span>
            <span>실제 경제 이슈는 제공 범위에 따라 표시돼요.</span>
          </p>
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
          나만의 투자 기준,
          <br />
          지금의 나를 알아보는 것부터.
        </h2>
        <p>
          <span>돈이 생긴 순간부터 시장이 흔들리는 날까지.</span>
          <span>
            상황 속 선택으로 내 투자 성향과 기초 지식을 확인해 보세요.
          </span>
        </p>
        <Link
          to="/diagnosis"
          className={buttonClassName({
            variant: 'primary',
            size: 'lg',
            className: 'landing-cta landing-final__button',
          })}
        >
          내 투자 성향 알아보기
        </Link>
        {/* 테스트 소개 화면(DiagnosisPage)이 같은 문항 수와 소요 시간을 안내한다. */}
        <p className="landing-final__note">
          12문항 · 약 3분 · 회원가입 없이 시작
        </p>
      </div>
    </section>
  );
});

const LandingFooter = memo(function LandingFooter() {
  return (
    <footer className="landing-footer">
      <div className="landing-container landing-footer__inner">
        <div>
          <p>
            개념을 배우고, 배분을 실험하며, 나만의 투자 기준을 만드는 클라셋.
          </p>
        </div>
        {/* Chapter 2와 랜딩 데모는 교육용 예시라 '모두 과거 데이터'라고 적지 않는다. */}
        <p className="landing-footer__disclaimer">
          학습에는 교육용 예시와 과거 데이터가 사용됩니다. 과거 결과는 미래
          수익을 보장하지 않으며, 특정 상품이나 전략을 추천하지 않습니다.
        </p>
      </div>
    </footer>
  );
});

export default function LandingPage() {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const heroRef = useRef<HTMLElement | null>(null);
  const anchorRef = useRef<HTMLSpanElement | null>(null);
  const nestRef = useRef<HTMLDivElement | null>(null);
  useRevealOnScroll(rootRef);
  const { t, scroll, flight, landed, reduced } = useEggFlight(
    heroRef,
    anchorRef,
    nestRef,
  );

  /*
   * 출발 자리는 히어로가 sticky라 뷰포트 기준으로 제자리고, 도착 자리는 문서 흐름 위에 있다.
   * 그래서 문서 좌표에서 한 번에 보간한 다음 마지막에 scrollY만 빼서 화면 좌표로 옮긴다.
   * Math.min이 두 구간을 잇는다. 아직 떠나기 전에는 스크롤을 그대로 더해 뺀 값이 상쇄되므로
   * 알이 화면에 붙어 있고, 떠난 뒤로는 순수한 문서 좌표 보간이 된다. 이음매에서 두 식이 같다.
   *
   * 세로만 t를 그대로 쓰고 가로·크기에만 가감속을 건다. 두 끝점 사이의 문서 거리와 비행에
   * 쓰는 스크롤 거리가 거의 같아서, 세로 화면 좌표의 흔들림이 `ease(t) - t`에 그대로 비례한다.
   * 여기에 가감속을 걸면 알이 화면 위로 170px쯤 솟았다가 아래로 처지는 물결이 생긴다.
   * 선형으로 두면 알이 화면에서 같은 높이를 지키고 페이지가 그 밑으로 흐른다.
   */
  const eased = easeInOut(t);
  const eggStyle = flight
    ? {
        transform: [
          `translate3d(${lerp(flight.from.x, flight.to.x, eased)}px,`,
          `${lerp(flight.from.y + Math.min(scroll, flight.start), flight.to.pageY, t) - scroll}px, 0)`,
          `scale(${eggSize(flight, t, eased) / flight.fromH})`,
          // 날아가는 쪽으로 살짝 기울었다가 앉으면서 똑바로 선다. 양 끝에서 0이라 이음매가 없다.
          `rotate(${Math.sin(eased * Math.PI) * -5}deg)`,
        ].join(' '),
      }
    : undefined;

  /*
   * 알이 작을 때는 크게, 부풀어 커졌을 때는 제 비율로 뛰게 한다. 같은 배수를 계속 쓰면
   * 발판 위에서는 ±2px라 안 보이고 가장 클 때는 ±31px로 과하다. 부풀기 곡선을 그대로 써서
   * 배수를 1로 되돌리면 양쪽 다 ±4px와 ±16px로 눈에 들어온다.
   *
   * 앉기 직전에는 점프를 잦아들게 한다. 뛰던 중에 앉으면 좌우로 벌어진 만큼 자리가 어긋난다.
   * 0.05 단위로 끊어 두면 매 프레임 키프레임 값을 다시 계산하지 않는다.
   */
  const hop =
    Math.round(
      lerp(EGG_HOP_PARKED, 1, Math.sin(Math.PI * t)) *
        (1 - easeInOut(phase(t, 0.62, 0.96))) *
        20,
    ) / 20;

  return (
    <div className="landing-page" ref={rootRef}>
      <LandingHeader />
      <main>
        <HeroSection
          heroRef={heroRef}
          anchorRef={anchorRef}
          parked={flight === null}
          reduced={reduced}
        />
        <LearningSection
          nestRef={nestRef}
          waiting={flight !== null && !landed}
        />
        <LabSection />
        <FeatureSection />
        <FactSection />
        <FinalCtaSection />
      </main>
      <LandingFooter />

      {/* 히어로에서 출발해 레일 알자리에 앉는 알. 레이아웃에 영향을 주지 않도록 fixed. */}
      {flight && !landed && (
        <FlyingEgg
          height={`${flight.fromH}px`}
          hop={hop}
          className="landing-flying-egg"
          style={eggStyle}
        />
      )}
    </div>
  );
}
