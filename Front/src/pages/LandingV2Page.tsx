import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type RefObject,
  type SyntheticEvent,
} from 'react';
import { Link } from 'react-router';

import eggImage from '@/assets/landing/char-egg-v3.png';
import littleAntImage from '@/assets/landing/char-little-v3.png';
import queenAntImage from '@/assets/landing/char-queen-v4.png';
import workerAntImage from '@/assets/landing/char-worker-v3.png';
import logoImage from '@/assets/landing/logo-classet.png';
import { buttonClassName } from '@/components/ui/buttonStyles';
import DonutChart from '@/components/ui/chart/DonutChart';
import ValueLineChart from '@/components/ui/chart/ValueLineChart';
import { assetChartColors } from '@/components/ui/chart/chartColors';
import { useAuth } from '@/features/auth/AuthProvider';
import './LandingV2Page.css';

const ASSET_LABELS = [
  { key: 'stock', name: '주식', color: assetChartColors.STOCK },
  { key: 'bond', name: '채권', color: assetChartColors.BOND },
  { key: 'gold', name: '금', color: assetChartColors.GOLD },
  { key: 'cash', name: '현금', color: assetChartColors.CASH },
] as const;

const HERO_STAGES = [
  {
    image: eggImage,
    alt: '알 캐릭터',
    height: 355,
    label: '투자를 처음 보는 단계',
  },
  {
    image: littleAntImage,
    alt: '작은 개미 캐릭터',
    height: 756,
    label: '개념을 익히는 단계',
  },
  {
    image: workerAntImage,
    alt: '일개미 캐릭터',
    height: 465,
    label: '전략을 구성하는 단계',
  },
  {
    image: queenAntImage,
    alt: '여왕개미 캐릭터',
    height: 562,
    label: '과거 시장에서 검증하는 단계',
  },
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

/** 챕터 하나를 마칠 때마다 단계가 하나 오른다. 챕터 3개와 단계 4개가 이렇게 맞물린다. */
const LEARNING_STEPS = [
  {
    chapter: 'CHAPTER 1',
    title: '투자 기초 개념',
    description:
      'ETF와 자산군, 분산, 최대 낙폭처럼 결과를 읽는 데 꼭 필요한 말부터 익혀요.',
    stage: 'STAGE 2',
    stageName: '작은 개미',
    image: littleAntImage,
    size: 6.5,
  },
  {
    chapter: 'CHAPTER 2',
    title: '단순화된 시장에서 자산 배분',
    description:
      '변수를 줄인 시장에서 비중을 바꿔 보며 배분이 결과를 어떻게 바꾸는지 확인해요.',
    stage: 'STAGE 3',
    stageName: '일개미',
    image: workerAntImage,
    size: 8.5,
  },
  {
    chapter: 'CHAPTER 3',
    title: '실제 과거 상황에서 전략 확정',
    description:
      '진짜 있었던 기간을 골라 전략을 확정하고, 결과와 그 이유를 함께 해석해요.',
    stage: 'STAGE 4',
    stageName: '여왕개미',
    image: queenAntImage,
    size: 10.5,
  },
] as const;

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

/** 서버 렌더와 jsdom에는 matchMedia가 없다. 없으면 연출을 켜지 않는 쪽으로 둔다. */
function prefersReducedMotion() {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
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
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          (entry.target as HTMLElement).dataset.revealed = 'true';
          observer.unobserve(entry.target);
        });
      },
      { rootMargin: '0px 0px -10% 0px' },
    );

    root
      .querySelectorAll('[data-reveal]')
      .forEach((element) => observer.observe(element));
    return () => observer.disconnect();
  }, [rootRef]);
}

function BrandLogo() {
  return (
    <span className="lv2-logo">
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
    <header className="lv2-header" data-scrolled={scrolled}>
      <div className="lv2-container lv2-header__inner">
        <Link to="/" aria-label="CLAsset 홈" className="lv2-header__brand">
          <BrandLogo />
        </Link>

        <nav aria-label="랜딩 페이지 주요 메뉴" className="lv2-header__nav">
          <a href="#features">클라셋의 특징</a>
          <a href="#lab">전략 실험실</a>
          <a href="#learning">학습 과정</a>
        </nav>

        <div className="lv2-header__actions">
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

function HeroCharacter() {
  const [activeStage, setActiveStage] = useState(() =>
    prefersReducedMotion() ? HERO_STAGES.length - 1 : 0,
  );

  useEffect(() => {
    if (prefersReducedMotion()) return undefined;
    const timers = [1, 2, 3].map((stage, index) =>
      window.setTimeout(() => setActiveStage(stage), 1400 + index * 1100),
    );
    return () => timers.forEach(window.clearTimeout);
  }, []);

  return (
    <div className="lv2-hero__visual">
      <span className="lv2-hero__glow" aria-hidden="true" />
      <div className="lv2-hero__stage">
        <span className="lv2-hero__shadow" aria-hidden="true" />
        {HERO_STAGES.map((stage, index) => (
          <img
            key={stage.label}
            className="lv2-hero__character"
            data-stage={index}
            data-active={index === activeStage}
            src={stage.image}
            alt={stage.alt}
            height={stage.height}
            aria-hidden={index !== activeStage}
            onError={hideBrokenImage}
          />
        ))}
      </div>
      <div className="lv2-hero__meter">
        <div className="lv2-hero__segments" aria-hidden="true">
          {HERO_STAGES.map((stage, index) => (
            <span key={stage.label} data-complete={index <= activeStage} />
          ))}
        </div>
        <p aria-live="polite">{HERO_STAGES[activeStage].label}</p>
      </div>
    </div>
  );
}

function HeroSection() {
  return (
    <section className="lv2-hero" aria-labelledby="lv2-title">
      <div className="lv2-container lv2-hero__inner">
        <div className="lv2-hero__copy">
          <span className="lv2-eyebrow">투자 학습 서비스</span>
          <h1 id="lv2-title">
            수익률만 보면
            <br />
            절반만 본 거예요.
          </h1>
          <p className="lv2-hero__lead">
            클라셋은 과거 시장에 내 자산 배분을 직접 올려 보고, 크게 떨어진
            구간에 무슨 일이 있었는지까지 같이 읽는 투자 학습 서비스예요.
          </p>
          <div className="lv2-hero__actions">
            <Link
              to="/diagnosis"
              className={buttonClassName({
                variant: 'primary',
                size: 'lg',
                className: 'lv2-cta',
              })}
            >
              내 투자 성향 알아보기
            </Link>
            <a
              href="#lab"
              className={buttonClassName({
                variant: 'secondary',
                size: 'lg',
                className: 'lv2-cta',
              })}
            >
              전략 실험실 먼저 보기
            </a>
          </div>
          <p className="lv2-hero__note">회원가입 없이 바로 시작할 수 있어요.</p>
        </div>

        <HeroCharacter />
      </div>
    </section>
  );
}

function StatementSection() {
  return (
    <section className="lv2-statement" aria-label="클라셋이 보는 문제">
      <div className="lv2-container">
        <p data-reveal>
          오를 때의 숫자는 쉽게 기억되고,
          <br />
          떨어질 때의 이유는 쉽게 잊힙니다.
        </p>
        <span data-reveal>클라셋은 그 둘을 같은 화면에 둡니다.</span>
      </div>
    </section>
  );
}

function FeatureSection() {
  return (
    <section
      id="features"
      className="lv2-features"
      aria-labelledby="lv2-features-title"
    >
      <div className="lv2-container">
        <div className="lv2-section-heading" data-reveal>
          <span className="lv2-eyebrow">클라셋의 특징</span>
          <h2 id="lv2-features-title">결과를 보여 주는 데서 멈추지 않아요</h2>
        </div>

        <div className="lv2-bento">
          <article
            className="lv2-bento__tile lv2-bento__tile--hero"
            data-reveal
          >
            <span className="lv2-bento__label">경제 이슈 해석</span>
            <h3>떨어진 구간에 무슨 일이 있었는지 같이 봐요</h3>
            <p>
              크게 떨어진 구간을 찾아 표시하고, 그 기간과 겹치는 경제 이슈를
              붙여 줘요. 확인된 사실과 출처, 영향을 받을 수 있는 자산까지 함께
              보여 줘서 숫자만 덩그러니 남지 않아요.
            </p>
            <div className="lv2-issue-mini">
              <div className="lv2-issue-mini__head">
                <span className="lv2-marker">1</span>
                <div>
                  <strong>{DEMO_ISSUE.title}</strong>
                  <span>{withDots(DEMO_ISSUE.eventDate)}</span>
                </div>
              </div>
              <p>{DEMO_ISSUE.fact}</p>
              <span className="lv2-issue-mini__source">
                출처 · {DEMO_ISSUE.source}
              </span>
            </div>
          </article>

          <article
            className="lv2-bento__tile lv2-bento__tile--wide"
            data-reveal
          >
            <span className="lv2-bento__label">성향 · 지식 테스트</span>
            <h3>상황 하나로 두 가지를 같이 확인해요</h3>
            <p>
              고르기 어려운 상황을 제시하고, 그 선택으로 지금의 투자 성향과 지식
              수준을 함께 읽어요. 결과는 표시로 끝나고 다른 화면을 잠그지
              않아요.
            </p>
          </article>

          <article className="lv2-bento__tile" data-reveal>
            <span className="lv2-bento__label">단계형 학습</span>
            <h3>세 챕터로 나눠 배워요</h3>
            <ol className="lv2-bento__chapters">
              <li>
                <span>1</span>투자 기초 개념
              </li>
              <li>
                <span>2</span>단순화된 시장에서 배분
              </li>
              <li>
                <span>3</span>실제 과거 상황
              </li>
            </ol>
          </article>

          <article className="lv2-bento__tile" data-reveal>
            <span className="lv2-bento__label">네 자산</span>
            <h3>주식 · 채권 · 금 · 현금</h3>
            <div className="lv2-bento__donut">
              <DonutChart
                segments={ASSET_LABELS.map((asset, index) => ({
                  label: asset.name,
                  value: DEMO_STRATEGIES[1].weights[index],
                  color: asset.color,
                }))}
                size={96}
                thickness={15}
              />
              <p>종목을 고르는 대신 비중을 정하는 연습을 해요.</p>
            </div>
          </article>

          <article
            className="lv2-bento__tile lv2-bento__tile--full"
            data-reveal
          >
            <span className="lv2-bento__label">포트폴리오 리허설</span>
            <h3>과거 데이터로 돌려 보고, 보관함에 담아 비교해요</h3>
            <p>
              기간과 자산별 금액을 정하면 그 시절 데이터로 결과와 최대 낙폭을
              계산해요. 설정과 결과를 한 세트로 저장해 두면 나중에 만든 전략과
              나란히 놓고 볼 수 있어요.
            </p>
          </article>
        </div>
      </div>
    </section>
  );
}

function LearningSection() {
  return (
    <section
      id="learning"
      className="lv2-learning"
      aria-labelledby="lv2-learning-title"
    >
      <div className="lv2-container">
        <div className="lv2-section-heading" data-reveal>
          <span className="lv2-eyebrow">학습 과정</span>
          <h2 id="lv2-learning-title">
            챕터를 하나 마칠 때마다 개미가 한 단계 자라요
          </h2>
          <p>
            단계는 학습이 어디까지 왔는지 보여 주는 표시예요. 투자 실력이나
            수익을 뜻하지 않아요.
          </p>
        </div>

        <div className="lv2-journey">
          <div className="lv2-journey__row lv2-journey__row--start" data-reveal>
            <span className="lv2-journey__dot" aria-hidden="true" />
            <div className="lv2-journey__copy">
              <span className="lv2-journey__chapter">시작</span>
              <p>{START_STAGE.description}</p>
            </div>
            <div className="lv2-journey__stage">
              <div
                className="lv2-journey__art"
                style={{ ['--art' as string]: `${START_STAGE.size}rem` }}
              >
                <img src={START_STAGE.image} alt="" onError={hideBrokenImage} />
              </div>
              <span>
                {START_STAGE.stage} · {START_STAGE.name}
              </span>
            </div>
          </div>

          <ol className="lv2-journey__steps">
            {LEARNING_STEPS.map((step, index) => (
              <li
                key={step.chapter}
                className="lv2-journey__row"
                data-reveal
                style={{ '--index': index } as CSSProperties}
              >
                <span className="lv2-journey__number">{index + 1}</span>
                <div className="lv2-journey__copy">
                  <span className="lv2-journey__chapter">{step.chapter}</span>
                  <h3>{step.title}</h3>
                  <p>{step.description}</p>
                </div>
                <div className="lv2-journey__stage">
                  <div
                    className="lv2-journey__art"
                    style={{ ['--art' as string]: `${step.size}rem` }}
                  >
                    <img src={step.image} alt="" onError={hideBrokenImage} />
                  </div>
                  <span>
                    {step.stage} · {step.stageName}
                  </span>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}

function LabSection() {
  const [selected, setSelected] = useState(1);
  const strategy = DEMO_STRATEGIES[selected];
  const points = DEMO_DATES.map((date, index) => ({
    date,
    value: strategy.values[index],
  }));

  return (
    <section id="lab" className="lv2-lab" aria-labelledby="lv2-lab-title">
      <div className="lv2-container lv2-lab__inner">
        <div className="lv2-lab__copy" data-reveal>
          <span className="lv2-eyebrow lv2-eyebrow--inverse">전략 실험실</span>
          <h2 id="lv2-lab-title">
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

        <div className="lv2-lab__panel" data-reveal>
          <div className="lv2-lab__head">
            <div className="lv2-tabs" role="group" aria-label="배분 예시 선택">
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
            <span className="lv2-lab__period">
              2020.01 — 2020.12 · 예시 데이터
            </span>
          </div>

          <p className="lv2-lab__summary">{strategy.summary}</p>

          <div className="lv2-lab__allocation">
            <DonutChart
              segments={ASSET_LABELS.map((asset, index) => ({
                label: asset.name,
                value: strategy.weights[index],
                color: asset.color,
              }))}
              size={120}
              thickness={18}
            />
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

          <dl className="lv2-metrics" aria-live="polite">
            <div>
              <dt>최종 평가금액</dt>
              <dd>
                {formatManwon(strategy.values[strategy.values.length - 1])}
              </dd>
            </div>
            <div>
              <dt>누적 수익률</dt>
              <dd className="lv2-metrics__up">
                +{strategy.returnRate.toFixed(1)}%
              </dd>
            </div>
            <div>
              <dt>최대 낙폭</dt>
              <dd className="lv2-metrics__down">
                −{strategy.maxDrawdown.toFixed(1)}%
              </dd>
            </div>
          </dl>

          <div className="lv2-lab__issue">
            <div className="lv2-lab__issue-head">
              <span className="lv2-marker">1</span>
              <div>
                <strong>{DEMO_ISSUE.title}</strong>
                <span>
                  {withDots(DEMO_INTERVAL.startDate)} —{' '}
                  {withDots(DEMO_INTERVAL.endDate)} 구간과 겹쳐요
                </span>
              </div>
            </div>
            <p className="lv2-lab__issue-fact">{DEMO_ISSUE.fact}</p>
            <dl className="lv2-lab__issue-meta">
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
            <span className="lv2-lab__issue-source">
              출처 · {DEMO_ISSUE.source}
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}

function FactSection() {
  return (
    <section className="lv2-facts" aria-label="클라셋 구성 요약">
      <div className="lv2-container lv2-facts__grid">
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
}

function FinalCtaSection() {
  return (
    <section className="lv2-final" aria-labelledby="lv2-final-title">
      <div className="lv2-container lv2-final__inner">
        <img
          className="lv2-final__art"
          src={eggImage}
          alt="알 캐릭터"
          onError={hideBrokenImage}
        />
        <h2 id="lv2-final-title">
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
            className: 'lv2-cta lv2-final__button',
          })}
        >
          테스트 시작하기
        </Link>
      </div>
    </section>
  );
}

function LandingFooter() {
  return (
    <footer className="lv2-footer">
      <div className="lv2-container lv2-footer__inner">
        <div>
          <BrandLogo />
          <p>
            투자 개념을 배우고 나만의 자산 배분을 과거 시장에서 연습하는 투자
            학습 서비스
          </p>
        </div>
        <p className="lv2-footer__disclaimer">
          클라셋이 보여 주는 결과는 모두 과거 데이터를 바탕으로 한 학습용
          자료예요. 특정 종목이나 전략을 권유하지 않아요.
        </p>
      </div>
    </footer>
  );
}

export default function LandingV2Page() {
  const rootRef = useRef<HTMLDivElement | null>(null);
  useRevealOnScroll(rootRef);

  return (
    <div className="lv2-page" ref={rootRef}>
      <LandingHeader />
      <main>
        <HeroSection />
        <StatementSection />
        <FeatureSection />
        <LearningSection />
        <LabSection />
        <FactSection />
        <FinalCtaSection />
      </main>
      <LandingFooter />
    </div>
  );
}
