import { Link } from 'react-router';

export default function LandingPage() {
  return (
    <section aria-labelledby="landing-title" className="space-y-6">
      <div className="space-y-2">
        <p className="text-caption font-bold tracking-widest text-primary-hover">
          CLASSET
        </p>
        <h1 id="landing-title" className="text-display text-text-1">
          투자의 기초를 차근차근
        </h1>
        <p>배우고, 배분하고, 나만의 전략을 연습해요.</p>
      </div>
      <Link
        to="/diagnosis"
        className="inline-flex min-h-touch items-center rounded-control bg-primary px-6 py-3 font-semibold text-white hover:bg-primary-hover"
      >
        성향·지식 테스트 시작
      </Link>
    </section>
  );
}
