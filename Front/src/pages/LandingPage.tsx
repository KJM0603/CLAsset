import { useEffect, useRef, useState, type SyntheticEvent } from 'react';
import { Link } from 'react-router';

import eggImage from '@/assets/landing/char-egg-v3.png';
import littleAntImage from '@/assets/landing/char-little-v2.png';
import queenAntImage from '@/assets/landing/char-queen-v4.png';
import workerAntImage from '@/assets/landing/char-worker-v2.png';
import logoImage from '@/assets/landing/logo-classet.png';
import { buttonClassName } from '@/components/ui/buttonStyles';
import { useAuth } from '@/features/auth/AuthProvider';
import './LandingPage.css';

const HERO_STAGES = [
  {
    image: eggImage,
    alt: '알 캐릭터',
    width: 268,
    height: 355,
    label: 'STAGE 1 · 투자를 처음 배우는 단계',
  },
  {
    image: littleAntImage,
    alt: '작은 개미 캐릭터',
    width: 279,
    height: 464,
    label: 'STAGE 2 · 기초 개념을 이해하는 단계',
  },
  {
    image: workerAntImage,
    alt: '일개미 캐릭터',
    width: 327,
    height: 524,
    label: 'STAGE 3 · 나만의 전략을 구성하는 단계',
  },
  {
    image: queenAntImage,
    alt: '여왕개미 캐릭터',
    width: 383,
    height: 562,
    label: 'STAGE 4 · 과거 시장에서 전략을 실험하는 단계',
  },
] as const;

const LEARNING_STEPS = [
  {
    title: '배우기',
    description: '투자에 필요한 개념을 어렵지 않게 배워요.',
  },
  {
    title: '구성하기',
    description: '주식, 채권, 금, 현금의 비중을 직접 구성해요.',
  },
  {
    title: '실험하기',
    description: '내 전략을 과거 시장에 적용하고 수익과 위험을 함께 확인해요.',
  },
] as const;

const ASSET_ALLOCATION = [
  { name: '주식', value: 40, color: 'var(--color-asset-stock)' },
  { name: '채권', value: 30, color: 'var(--color-asset-bond)' },
  { name: '금', value: 10, color: 'var(--color-asset-gold)' },
  { name: '현금', value: 20, color: 'var(--color-asset-cash)' },
] as const;

const REHEARSAL_STRATEGIES = [
  {
    name: '배분 A',
    weights: [25, 45, 10, 20],
    finalValue: 13_240_000,
    returnRate: 32.4,
    maxDrawdown: 9.2,
    drawdownX: 100,
    drawdownWidth: 40,
    points:
      '0,152 56,148 112,158 168,142 224,134 280,128 336,124 392,112 448,106 504,96 560,84',
  },
  {
    name: '배분 B',
    weights: [40, 30, 10, 20],
    finalValue: 16_420_000,
    returnRate: 64.2,
    maxDrawdown: 18.6,
    drawdownX: 92,
    drawdownWidth: 58,
    points:
      '0,152 56,140 112,172 168,146 224,124 280,112 336,128 392,100 448,78 504,88 560,52',
  },
  {
    name: '배분 C',
    weights: [70, 15, 5, 10],
    finalValue: 19_860_000,
    returnRate: 98.6,
    maxDrawdown: 31.4,
    drawdownX: 88,
    drawdownWidth: 66,
    points:
      '0,152 56,130 112,186 168,150 224,114 280,94 336,134 392,84 448,54 504,72 560,24',
  },
] as const;

const GROWTH_STAGES = [
  {
    stage: 'STAGE 1',
    name: '알',
    description: '처음 시작하는 단계',
    image: eggImage,
    width: 268,
    height: 355,
  },
  {
    stage: 'STAGE 2',
    name: '작은 개미',
    description: '기초 개념을 배우는 단계',
    image: littleAntImage,
    width: 279,
    height: 464,
  },
  {
    stage: 'STAGE 3',
    name: '일개미',
    description: '직접 전략을 구성하는 단계',
    image: workerAntImage,
    width: 327,
    height: 524,
  },
  {
    stage: 'STAGE 4',
    name: '여왕개미',
    description: '학습 과정을 완료한 단계',
    image: queenAntImage,
    width: 383,
    height: 562,
  },
] as const;

const hideBrokenImage = (event: SyntheticEvent<HTMLImageElement>) => {
  event.currentTarget.hidden = true;
};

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

function LandingHeader() {
  const { session, logout } = useAuth();

  return (
    <header className="landing-header">
      <div className="landing-container landing-header__inner">
        <Link to="/" aria-label="CLAsset 홈" className="landing-header__brand">
          <BrandLogo />
        </Link>

        <nav aria-label="랜딩 페이지 주요 메뉴" className="landing-header__nav">
          <a href="#value">서비스 소개</a>
          <a href="#rehearsal">전략 실험실</a>
          <a href="#growth">학습 과정</a>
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
              <span className="landing-header__user">{session.nickname}님</span>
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
                className={buttonClassName({
                  variant: 'primary',
                  size: 'sm',
                  className: 'landing-header__auth-button',
                })}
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

function shouldShowFinalHeroStage() {
  return (
    typeof window !== 'undefined' &&
    (window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
      window.matchMedia('(max-width: 60rem)').matches)
  );
}

function HeroStage() {
  const [activeStage, setActiveStage] = useState(() =>
    shouldShowFinalHeroStage() ? HERO_STAGES.length - 1 : 0,
  );

  useEffect(() => {
    if (shouldShowFinalHeroStage()) {
      return undefined;
    }

    const timers = [1, 2, 3].map((stage, index) =>
      window.setTimeout(() => setActiveStage(stage), 1500 + index * 1200),
    );

    return () => timers.forEach(window.clearTimeout);
  }, []);

  return (
    <div className="landing-hero-stage">
      <div className="landing-hero-stage__visual">
        <span className="landing-hero-stage__shadow" aria-hidden="true" />
        {HERO_STAGES.map((stage, index) => (
          <img
            key={stage.label}
            className="landing-hero-stage__character"
            data-stage={index}
            data-active={index === activeStage}
            src={stage.image}
            alt={stage.alt}
            width={stage.width}
            height={stage.height}
            aria-hidden={index !== activeStage}
            onError={hideBrokenImage}
          />
        ))}
        <span className="landing-hero-stage__chip landing-hero-stage__chip--etf">
          ETF
        </span>
        <span className="landing-hero-stage__chip landing-hero-stage__chip--diversify">
          분산
        </span>
        <span className="landing-hero-stage__chip landing-hero-stage__chip--allocation">
          자산 배분
        </span>
        <span className="landing-hero-stage__chip landing-hero-stage__chip--rebalance">
          리밸런싱
        </span>
        <span className="landing-hero-stage__chip landing-hero-stage__chip--drawdown">
          최대 낙폭
        </span>
      </div>

      <div className="landing-hero-stage__progress">
        <div className="landing-hero-stage__segments" aria-hidden="true">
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
    <section className="landing-hero" aria-labelledby="landing-title">
      <div className="landing-container landing-hero__inner">
        <div className="landing-hero__copy">
          <span className="landing-eyebrow">투자 교육 서비스</span>
          <h1 id="landing-title">
            투자는 시작하기 전에,
            <br />
            이해하는 것부터.
          </h1>
          <p>
            투자 개념을 배우고, 나만의 자산 배분 전략을 과거 시장에서
            연습해보세요.
          </p>
          <div className="landing-hero__actions">
            <Link
              to="/diagnosis"
              className={buttonClassName({
                variant: 'primary',
                size: 'lg',
                className: 'landing-hero__primary-action',
              })}
            >
              내 투자 학습 시작하기
            </Link>
            <a
              href="#value"
              className={buttonClassName({ variant: 'secondary', size: 'lg' })}
            >
              클라셋 알아보기
            </a>
          </div>
        </div>

        <HeroStage />
      </div>
    </section>
  );
}

function AllocationDonut() {
  const circumference = 2 * Math.PI * 52;

  return (
    <svg
      className="learning-allocation__donut"
      viewBox="0 0 130 130"
      width="130"
      height="130"
      aria-hidden="true"
    >
      <circle
        cx="65"
        cy="65"
        r="52"
        fill="none"
        stroke="var(--color-surface-3)"
        strokeWidth="20"
      />
      {ASSET_ALLOCATION.map((asset, index) => {
        const length = (circumference * asset.value) / 100;
        const previousValue = ASSET_ALLOCATION.slice(0, index).reduce(
          (sum, previousAsset) => sum + previousAsset.value,
          0,
        );
        const dashOffset = -(circumference * previousValue) / 100;
        return (
          <circle
            key={asset.name}
            cx="65"
            cy="65"
            r="52"
            fill="none"
            stroke={asset.color}
            strokeWidth="20"
            strokeDasharray={`${length} ${circumference}`}
            strokeDashoffset={dashOffset}
            transform="rotate(-90 65 65)"
          />
        );
      })}
    </svg>
  );
}

function ConceptPreview() {
  return (
    <div className="learning-preview__panel learning-concepts">
      <div className="learning-preview__heading">
        <strong>개념 카드</strong>
        <span>1 / 3</span>
      </div>
      <div className="learning-concepts__list">
        <article>
          <div>
            <strong>ETF와 자산군</strong>
            <span className="learning-concepts__complete">완료</span>
          </div>
          <p>
            여러 종목을 묶어 거래하는 상품(ETF)과 주식·채권·금·현금이라는
            자산군을 구분해요.
          </p>
        </article>
        <article>
          <div>
            <strong>분산</strong>
            <span>학습 중</span>
          </div>
          <p>한곳에 몰지 않고 나누어 담으면 무엇이 달라지는지 살펴봐요.</p>
          <span
            className="learning-concepts__progress"
            aria-label="학습 진도 62%"
          >
            <span />
          </span>
        </article>
        <article className="learning-concepts__locked">
          <div>
            <strong>최대 낙폭</strong>
            <span>예정</span>
          </div>
          <p>고점에서 가장 크게 떨어졌던 폭을 읽는 방법이에요.</p>
        </article>
        <p className="learning-preview__note">
          세 학습 카드에 각각 한 번 이상 응답하면 다음 단계가 열려요.
        </p>
      </div>
    </div>
  );
}

function AllocationPreview() {
  return (
    <div className="learning-preview__panel learning-allocation">
      <strong className="learning-preview__title">내 자산 배분</strong>
      <div className="learning-allocation__summary">
        <AllocationDonut />
        <div className="learning-allocation__legend">
          {ASSET_ALLOCATION.map((asset) => (
            <div key={asset.name}>
              <span style={{ background: asset.color }} />
              <span>{asset.name}</span>
              <strong>{asset.value}%</strong>
            </div>
          ))}
        </div>
      </div>
      <div className="learning-allocation__bars">
        {ASSET_ALLOCATION.map((asset) => (
          <div key={asset.name}>
            <p>
              <span>{asset.name}</span>
              <strong>{asset.value}%</strong>
            </p>
            <span className="learning-allocation__track">
              <span
                style={{ width: `${asset.value}%`, background: asset.color }}
              />
            </span>
          </div>
        ))}
        <p className="learning-preview__note">
          합계 100% · 비중을 바꾸면 성격이 함께 바뀌어요.
        </p>
      </div>
    </div>
  );
}

function MiniResultPreview() {
  return (
    <div className="learning-preview__panel learning-result">
      <div className="learning-preview__heading learning-result__heading">
        <strong>전략 실험실 결과</strong>
        <span>2015 · 01 — 2024 · 12</span>
      </div>
      <svg viewBox="0 0 560 200" width="100%" aria-hidden="true">
        <line x1="0" y1="40" x2="560" y2="40" />
        <line x1="0" y1="96" x2="560" y2="96" />
        <line x1="0" y1="152" x2="560" y2="152" />
        <rect
          className="learning-result__drawdown"
          x="92"
          y="10"
          width="58"
          height="180"
        />
        <line
          className="learning-result__baseline"
          x1="0"
          y1="152"
          x2="560"
          y2="152"
        />
        <polyline points="0,152 56,140 112,172 168,146 224,124 280,112 336,128 392,100 448,78 504,88 560,52" />
        <circle cx="112" cy="172" r="4" />
      </svg>
      <dl className="learning-result__metrics">
        <div>
          <dt>최종 평가금액</dt>
          <dd>1,642만원</dd>
        </div>
        <div>
          <dt>누적 수익률</dt>
          <dd className="learning-result__return">+64.2%</dd>
        </div>
        <div>
          <dt>최대 낙폭</dt>
          <dd className="learning-result__mdd">−18.6%</dd>
        </div>
      </dl>
      <p className="learning-preview__note">
        수익률과 위험 지표를 같은 비중으로 함께 확인해요.
      </p>
    </div>
  );
}

function RehearsalDonut({ weights }: { weights: readonly number[] }) {
  const circumference = 2 * Math.PI * 48;

  return (
    <svg
      className="rehearsal-allocation__donut"
      viewBox="0 0 120 120"
      width="112"
      height="112"
      aria-hidden="true"
    >
      <circle
        cx="60"
        cy="60"
        r="48"
        fill="none"
        stroke="var(--color-surface-3)"
        strokeWidth="18"
      />
      {ASSET_ALLOCATION.map((asset, index) => {
        const length = (circumference * weights[index]) / 100;
        const previousValue = weights
          .slice(0, index)
          .reduce((sum, value) => sum + value, 0);
        return (
          <circle
            key={asset.name}
            cx="60"
            cy="60"
            r="48"
            fill="none"
            stroke={asset.color}
            strokeWidth="18"
            strokeDasharray={`${length} ${circumference}`}
            strokeDashoffset={-(circumference * previousValue) / 100}
            transform="rotate(-90 60 60)"
          />
        );
      })}
    </svg>
  );
}

function RehearsalSection() {
  const [selectedStrategyIndex, setSelectedStrategyIndex] = useState(1);
  const strategy = REHEARSAL_STRATEGIES[selectedStrategyIndex];

  return (
    <section
      id="rehearsal"
      className="landing-rehearsal"
      aria-labelledby="rehearsal-title"
    >
      <div className="landing-container landing-rehearsal__inner">
        <div className="landing-rehearsal__copy">
          <span className="landing-eyebrow">전략 실험실 미리 체험</span>
          <h2 id="rehearsal-title">
            수익률만 보지 않고,
            <br />
            위험도 함께 확인해요.
          </h2>
          <p>
            최종 결과뿐 아니라 최대 낙폭과 주요 시장 변동, 같은 기간의 경제
            이슈를 함께 살펴볼 수 있어요.
          </p>
          <p>
            배분 예시를 눌러보면 비중과 결과가 어떻게 달라지는지 바로 확인할 수
            있어요.
          </p>
        </div>

        <div className="rehearsal-preview">
          <div
            className="rehearsal-tabs"
            role="group"
            aria-label="배분 예시 선택"
          >
            {REHEARSAL_STRATEGIES.map((item, index) => (
              <button
                key={item.name}
                type="button"
                aria-pressed={index === selectedStrategyIndex}
                onClick={() => setSelectedStrategyIndex(index)}
              >
                {item.name}
              </button>
            ))}
          </div>

          <div className="rehearsal-allocation">
            <RehearsalDonut weights={strategy.weights} />
            <div className="rehearsal-allocation__bars">
              {ASSET_ALLOCATION.map((asset, index) => (
                <div key={asset.name}>
                  <span style={{ background: asset.color }} />
                  <span>{asset.name}</span>
                  <span className="rehearsal-allocation__track">
                    <span
                      style={{
                        width: `${strategy.weights[index]}%`,
                        background: asset.color,
                      }}
                    />
                  </span>
                  <strong>{strategy.weights[index]}%</strong>
                </div>
              ))}
            </div>
          </div>

          <div className="rehearsal-chart__heading">
            <strong>일별 포트폴리오 가치</strong>
            <div aria-hidden="true">
              <span>
                <i />
                포트폴리오
              </span>
              <span>
                <i />
                최대 낙폭
              </span>
            </div>
          </div>
          <svg
            className="rehearsal-chart"
            viewBox="0 0 560 200"
            width="100%"
            aria-hidden="true"
          >
            <line x1="0" y1="40" x2="560" y2="40" />
            <line x1="0" y1="96" x2="560" y2="96" />
            <line x1="0" y1="152" x2="560" y2="152" />
            <rect
              className="rehearsal-chart__drawdown"
              x={strategy.drawdownX}
              y="10"
              width={strategy.drawdownWidth}
              height="180"
            />
            <line
              className="rehearsal-chart__baseline"
              x1="0"
              y1="152"
              x2="560"
              y2="152"
            />
            <polyline points={strategy.points} />
            <text x="556" y="147" textAnchor="end">
              시작 금액
            </text>
          </svg>

          <dl className="rehearsal-metrics" aria-live="polite">
            <div>
              <dt>최종 평가금액</dt>
              <dd>
                {Math.round(strategy.finalValue / 10_000).toLocaleString(
                  'ko-KR',
                )}
                만원
              </dd>
            </div>
            <div>
              <dt>누적 수익률</dt>
              <dd className="rehearsal-metrics__return">
                +{strategy.returnRate.toFixed(1)}%
              </dd>
            </div>
            <div>
              <dt>최대 낙폭</dt>
              <dd className="rehearsal-metrics__mdd">
                −{strategy.maxDrawdown.toFixed(1)}%
              </dd>
            </div>
          </dl>
        </div>
      </div>
    </section>
  );
}

function GrowthSection() {
  return (
    <section
      id="growth"
      className="landing-growth"
      aria-labelledby="growth-title"
    >
      <div className="landing-container">
        <div className="landing-section-heading">
          <h2 id="growth-title">학습이 진행되면 단계가 함께 자라요</h2>
          <p>
            단계는 학습 진행 상태를 나타내는 표시예요. 투자 실력이나 수익을
            뜻하지 않아요.
          </p>
        </div>

        <div className="growth-rail" aria-hidden="true">
          <span className="growth-rail__track" />
          <span className="growth-rail__fill" />
          {GROWTH_STAGES.map((item, index) => (
            <i key={item.stage} style={{ left: `${12.5 + index * 25}%` }} />
          ))}
        </div>

        <ol className="growth-cards">
          {GROWTH_STAGES.map((item) => (
            <li key={item.stage}>
              <div className="growth-card__image">
                <img
                  src={item.image}
                  alt=""
                  width={item.width}
                  height={item.height}
                  onError={hideBrokenImage}
                />
              </div>
              <span>{item.stage}</span>
              <strong>{item.name}</strong>
              <p>{item.description}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function FinalCtaSection() {
  return (
    <section className="landing-final-cta" aria-labelledby="final-cta-title">
      <div className="landing-container landing-final-cta__inner">
        <div className="landing-final-cta__copy">
          <img
            src={eggImage}
            alt="알 캐릭터"
            width="268"
            height="355"
            onError={hideBrokenImage}
          />
          <div>
            <h2 id="final-cta-title">지금 내 투자 학습 단계를 확인해보세요.</h2>
            <p>회원가입 전에 먼저 시작할 수 있어요.</p>
          </div>
        </div>
        <Link
          to="/diagnosis"
          className={buttonClassName({
            variant: 'primary',
            size: 'lg',
            className: 'landing-final-cta__button',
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
    <footer className="landing-footer">
      <div className="landing-container landing-footer__inner">
        <div>
          <BrandLogo />
          <p>투자 개념을 배우고 나만의 자산 배분을 연습하는 투자 교육 서비스</p>
        </div>
        <div className="landing-footer__policies" aria-label="정책 안내">
          <span>이용약관</span>
          <span>개인정보처리방침</span>
        </div>
      </div>
    </footer>
  );
}

const LEARNING_PREVIEWS = [
  <ConceptPreview key="concept" />,
  <AllocationPreview key="allocation" />,
  <MiniResultPreview key="result" />,
];

function LearningFlowSection() {
  const [activeStep, setActiveStep] = useState(0);
  const previewRefs = useRef<Array<HTMLDivElement | null>>([]);
  const stepRefs = useRef<Array<HTMLDivElement | null>>([]);

  useEffect(() => {
    let frame = 0;
    const updateActiveStep = () => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        if (window.innerWidth <= 960) return;
        const previewBounds = previewRefs.current[0]?.getBoundingClientRect();
        const targetY = previewBounds
          ? previewBounds.top + previewBounds.height / 2
          : window.innerHeight * 0.45;
        let closestStep = 0;
        let closestDistance = Number.POSITIVE_INFINITY;

        stepRefs.current.forEach((element, index) => {
          if (!element) return;
          const bounds = element.getBoundingClientRect();
          const distance = Math.abs(bounds.top + bounds.height / 2 - targetY);
          if (distance < closestDistance) {
            closestDistance = distance;
            closestStep = index;
          }
        });
        setActiveStep(closestStep);
      });
    };

    updateActiveStep();
    window.addEventListener('scroll', updateActiveStep, { passive: true });
    window.addEventListener('resize', updateActiveStep);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('scroll', updateActiveStep);
      window.removeEventListener('resize', updateActiveStep);
    };
  }, []);

  return (
    <section
      id="value"
      className="landing-learning"
      aria-labelledby="learning-title"
    >
      <div className="landing-container">
        <div className="landing-section-heading">
          <h2 id="learning-title">클라셋에서 배우는 세 단계</h2>
          <p>개념을 배우고, 직접 구성하고, 과거 시장에서 확인합니다.</p>
        </div>

        <div className="learning-flow">
          {LEARNING_STEPS.map((step, index) => (
            <article className="learning-step" key={step.title}>
              <div
                ref={(element) => {
                  stepRefs.current[index] = element;
                }}
                className="learning-step__copy"
                data-step={index}
                data-active={activeStep === index}
              >
                <div className="learning-step__label">
                  <span>{index + 1}</span>
                  <strong>STEP {index + 1}</strong>
                </div>
                <h3>{step.title}</h3>
                <p>{step.description}</p>
              </div>
              <div
                ref={(element) => {
                  previewRefs.current[index] = element;
                }}
                className="learning-preview"
                data-step={index}
                data-active={activeStep === index}
              >
                {LEARNING_PREVIEWS[index]}
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

export default function LandingPage() {
  return (
    <div className="landing-page">
      <LandingHeader />
      <main>
        <HeroSection />
        <LearningFlowSection />
        <RehearsalSection />
        <GrowthSection />
        <FinalCtaSection />
      </main>
      <LandingFooter />
    </div>
  );
}
