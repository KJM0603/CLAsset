import { Link } from 'react-router';
import { useAuth } from '@/features/auth/AuthProvider';
import { buttonClassName } from '@/components/ui/buttonStyles';
import mapImage from '@/assets/home/world-map-egg-v2.png';
import styles from './HomePage.module.css';

// ponytail: 진도 계약 확정 후 서버 학습 상태로 초기 상태를 교체한다.
const chapters = [
  {
    id: 1,
    name: '기초 언어',
    title: '투자 판단에 필요한 기초 언어',
    description:
      '돈의 가치·금리·채권과 네 자산, ETF, 분산, 최대 낙폭을 일곱 묶음으로 이해해요.',
    left: '20%',
    top: '51%',
    note: '',
  },
  {
    id: 2,
    name: '자산 배분',
    title: '자산 배분 연습',
    description:
      '단순화된 시장에서 주식·채권·금·현금 비중을 직접 정하고 결과를 비교해요.',
    left: '40%',
    top: '26%',
    note: 'Chapter 1을 완료하면 열려요.',
  },
  {
    id: 3,
    name: '전략 확정',
    title: '과거 상황에서 전략 확정',
    description:
      '실제 과거 시점에 확인할 수 있었던 정보만 보고 나의 전략을 확정해요.',
    left: '62.5%',
    top: '9%',
    note: 'Chapter 2를 완료하면 열려요.',
  },
] as const;

const rehearsal = {
  id: 0,
  name: '리허설',
  title: '과거 시장에서 내 전략 확인',
  description: '기간과 자산 구성을 정하면 수익률과 최대 낙폭을 함께 확인해요.',
  left: '81.5%',
  top: '3%',
  note: '',
} as const;

type MapSpot = (typeof chapters)[number] | typeof rehearsal;

function ChapterContent({ chapter }: { chapter: MapSpot }) {
  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <span className={styles.kind}>
          {chapter.id === 0 ? '리허설' : `CHAPTER ${chapter.id}`}
        </span>
        <span className={styles.badge}>
          {chapter.note ? '잠김' : chapter.id === 0 ? '언제든' : '시작 가능'}
        </span>
      </div>
      <h2 className={styles.title}>{chapter.title}</h2>
      <p className={styles.description}>{chapter.description}</p>
      {chapter.note ? (
        <p className="rounded-control bg-surface-1 p-3 text-caption">
          {chapter.note}
        </p>
      ) : (
        <Link
          to={chapter.id === 0 ? '/rehearsal' : '/learning'}
          className={styles.cta}
        >
          {chapter.id === 0 ? '리허설 시작하기' : '학습 시작하기'}
        </Link>
      )}
    </>
  );
}

function MapMarker({ spot }: { spot: MapSpot }) {
  return (
    <div
      className={styles.marker}
      style={{ left: spot.left, top: spot.top }}
      data-locked={Boolean(spot.note)}
      data-spot={spot.id}
    >
      <div className={styles.pill}>
        <span className={styles.number} aria-hidden="true">
          {spot.id === 0 ? '▶' : spot.id}
        </span>
        {spot.name}
      </div>
      <div className={styles.tipWrap}>
        <div className={styles.tip}>
          <ChapterContent chapter={spot} />
        </div>
      </div>
    </div>
  );
}

export default function HomePage() {
  const { session } = useAuth();
  return (
    <section className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-2">
          <h1 className="text-display text-text-1">
            {session?.nickname.trim() || '회원'}님, 투자 공부를 시작해볼까요?
          </h1>

          <p className="hidden text-caption text-text-3 lg:block">
            단계 표시에 마우스를 올리면 자세히 볼 수 있어요.
          </p>
          <p className="text-caption text-text-3">
            리허설은 학습을 마치지 않아도 언제든 시작할 수 있어요.
          </p>
        </div>
        <Link
          to="/learning"
          className={buttonClassName({ variant: 'secondary' })}
        >
          학습 전체 보기
        </Link>
      </div>
      <div className="relative">
        <img
          src={mapImage}
          alt=""
          width={1340}
          height={754}
          className="w-full"
        />
        <div className="hidden lg:block">
          {[...chapters, rehearsal].map((spot) => (
            <MapMarker key={spot.id} spot={spot} />
          ))}
        </div>
      </div>
      <div className="space-y-3 lg:hidden">
        {chapters.map((chapter) => (
          <article
            key={chapter.id}
            className={styles.mobileCard}
            data-locked={Boolean(chapter.note)}
          >
            <ChapterContent chapter={chapter} />
          </article>
        ))}
      </div>
      <section
        className="flex flex-col gap-5 rounded-card bg-tint p-6 lg:flex-row lg:items-center lg:justify-between"
        aria-labelledby="home-rehearsal-title"
      >
        <div className="space-y-2">
          <p className="text-caption font-bold text-primary-hover">
            리허설 · 언제든 시작 가능
          </p>
          <h2 id="home-rehearsal-title" className="text-title text-text-1">
            내 전략을 과거 시장에서 확인해보세요
          </h2>
          <p>
            수익률뿐 아니라 최대 낙폭과 주요 시장 변동도 함께 확인할 수 있어요.
          </p>
          <p className="text-caption text-text-3">
            리허설은 수익을 예측하거나 종목을 추천하지 않아요. 과거 데이터로 내
            전략을 연습하는 학습 기능이에요.
          </p>
        </div>
        <Link
          to="/rehearsal"
          className={buttonClassName({ size: 'lg', className: 'shrink-0' })}
        >
          리허설 시작하기
        </Link>
      </section>
      <p className="text-center text-caption text-text-3">
        클라셋은 투자 교육 서비스로, 특정 상품의 수익을 보장하거나 추천하지
        않아요.
      </p>
    </section>
  );
}
