import { NavLink } from 'react-router';

export default function AppBottomNav() {
  return (
    <nav
      aria-label="모바일 주요 메뉴"
      className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-3 border-t border-border bg-card pb-[env(safe-area-inset-bottom)] lg:hidden"
    >
      {[
        { to: '/learning', label: '학습' },
        { to: '/rehearsal', label: '전략 실험실' },
        { to: '/mypage', label: '마이 포트폴리오' },
      ].map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          className={({ isActive }) =>
            `flex h-15 items-center justify-center border-t-2 text-caption font-semibold ${isActive ? 'border-primary text-primary-hover' : 'border-transparent text-text-3'}`
          }
        >
          {item.label}
        </NavLink>
      ))}
    </nav>
  );
}
