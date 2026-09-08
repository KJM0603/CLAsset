import { Link, NavLink, type NavLinkRenderProps } from 'react-router';

const navLinkClassName = ({ isActive }: NavLinkRenderProps) =>
  `inline-flex min-h-touch items-center justify-center rounded-control px-4 py-2 font-semibold transition-colors ${
    isActive
      ? 'bg-tint font-bold text-primary-hover'
      : 'text-text-2 hover:bg-surface-1 hover:text-text-1'
  }`;

export default function AppHeader() {
  return (
    <header className="border-b border-border bg-card">
      <div className="page-container flex flex-col gap-3 py-3 md:flex-row md:items-center md:justify-between md:py-4">
        <Link
          to="/"
          aria-label="CLASSET 홈"
          className="inline-flex min-h-touch items-center text-title text-text-1"
        >
          CLASSET
        </Link>
        <nav
          aria-label="주요 메뉴"
          className="grid w-full grid-cols-2 gap-2 md:flex md:w-auto"
        >
          <NavLink to="/" end className={navLinkClassName}>
            홈
          </NavLink>
          <NavLink to="/diagnosis" className={navLinkClassName}>
            진단
          </NavLink>
        </nav>
      </div>
    </header>
  );
}
