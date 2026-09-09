import { Link, NavLink, type NavLinkRenderProps } from 'react-router';
import logoImage from '@/assets/landing/logo-classet.png';

const navLinkClassName = ({ isActive }: NavLinkRenderProps) =>
  `inline-flex items-center justify-center rounded-control px-3 text-caption font-semibold transition-colors md:px-4 md:text-body ${
    isActive
      ? 'bg-tint font-bold text-primary-hover'
      : 'text-text-2 hover:bg-surface-1 hover:text-text-1'
  }`;

export default function AppHeader() {
  return (
    <header className="border-b border-border bg-card">
      <div className="page-container flex h-13 items-center justify-between gap-3 md:h-15">
        <Link
          to="/"
          aria-label="CLAsset 홈"
          className="inline-flex h-full w-fit items-center"
        >
          <img
            src={logoImage}
            alt="CLAsset"
            width="2576"
            height="630"
            className="h-5.5 w-auto md:h-7"
          />
        </Link>
        <nav
          aria-label="주요 메뉴"
          className="flex items-stretch gap-1 self-stretch py-1"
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
