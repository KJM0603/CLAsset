import { Link } from 'react-router';

export default function NotFoundPage() {
  return (
    <section aria-labelledby="not-found-title" className="space-y-6">
      <div className="space-y-2">
        <p className="text-caption font-bold tracking-widest text-primary-hover">
          404
        </p>
        <h1 id="not-found-title" className="text-display text-text-1">
          페이지를 찾을 수 없어요
        </h1>
        <p>주소가 올바른지 확인하거나 홈으로 돌아가 주세요.</p>
      </div>
      <Link
        to="/"
        className="inline-flex min-h-touch items-center rounded-control bg-primary px-6 py-3 font-semibold text-white hover:bg-primary-hover"
      >
        홈으로 돌아가기
      </Link>
    </section>
  );
}
