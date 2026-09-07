import { useState } from 'react';

const assets = [
  ['주식', 'bg-asset-stock'],
  ['채권', 'bg-asset-bond'],
  ['금', 'bg-asset-gold'],
  ['현금', 'bg-asset-cash'],
] as const;

// 스타일 기반을 확인하는 임시 화면. 실제 페이지는 후속 기능 티켓에서 연결한다.
export default function App() {
  const [name, setName] = useState('');
  return (
    <main className="page-container space-y-8 py-10 md:py-16">
      <header className="space-y-2">
        <p className="text-caption font-bold tracking-widest text-primary-hover">
          CLASSET
        </p>
        <h1 className="text-display text-text-1">투자의 기초를 차근차근</h1>
        <p>배우고, 배분하고, 나만의 전략을 연습해요.</p>
      </header>
      <section
        aria-labelledby="assets-title"
        className="rounded-card border border-border bg-card p-6"
      >
        <h2 id="assets-title" className="text-title text-text-1">
          네 가지 자산
        </h2>
        <p className="mt-2">서로 다른 자산의 특징을 알아보세요.</p>
        <ul className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-4">
          {assets.map(([label, color]) => (
            <li
              key={label}
              className="flex items-center gap-3 rounded-control bg-surface-1 p-4"
            >
              <span
                aria-hidden="true"
                className={`size-4 rounded-full ${color}`}
              />
              <span className="font-semibold text-text-1">{label}</span>
            </li>
          ))}
        </ul>
      </section>
      <section
        aria-labelledby="start-title"
        className="rounded-card border border-border bg-card p-6"
      >
        <h2 id="start-title" className="text-title text-text-1">
          학습 준비
        </h2>
        <form
          className="mt-6 max-w-md space-y-4"
          onSubmit={(event) => event.preventDefault()}
        >
          <label htmlFor="nickname" className="block font-semibold text-text-1">
            이름
          </label>
          <input
            id="nickname"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="어떻게 불러드릴까요?"
            autoComplete="nickname"
            className="h-control w-full rounded-control border border-border bg-card px-4 placeholder:text-text-3"
          />
          <p id="preview-note" className="text-caption text-text-3">
            현재는 화면 준비 중입니다. 입력한 이름은 저장되지 않아요.
          </p>
          <button
            type="button"
            disabled
            aria-describedby="preview-note"
            className="min-h-touch rounded-control bg-border px-6 py-3 font-semibold text-text-disabled"
          >
            학습 시작
          </button>
          <button
            type="button"
            onClick={() => setName('')}
            className="ml-3 min-h-touch rounded-control border border-border px-6 py-3 font-semibold text-text-1 hover:bg-surface-1"
          >
            다시 입력
          </button>
        </form>
      </section>
    </main>
  );
}
