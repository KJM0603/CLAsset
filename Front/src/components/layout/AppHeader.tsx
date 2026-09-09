import {
  Link,
  NavLink,
  useNavigate,
  type NavLinkRenderProps,
} from 'react-router';
import logoImage from '@/assets/landing/logo-classet.png';
import Button from '@/components/ui/Button';
import { useAuth } from '@/features/auth/AuthProvider';

const navLinkClassName = ({ isActive }: NavLinkRenderProps) =>
  `inline-flex items-center justify-center whitespace-nowrap rounded-control px-3 text-caption font-semibold transition-colors md:px-4 md:text-body ${
    isActive
      ? 'bg-tint font-bold text-primary-hover'
      : 'text-text-2 hover:bg-surface-1 hover:text-text-1'
  }`;

const homeNavLinkClassName = (props: NavLinkRenderProps) =>
  `${navLinkClassName(props)} max-md:hidden`;

export default function AppHeader() {
  const navigate = useNavigate();
  const { session, logout } = useAuth();

  const handleLogout = () => {
    logout();
    void navigate('/', { replace: true });
  };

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
          <NavLink to="/" end className={homeNavLinkClassName}>
            홈
          </NavLink>
          <NavLink to="/diagnosis" className={navLinkClassName}>
            진단
          </NavLink>
          {session ? (
            <>
              <span className="hidden items-center px-2 text-caption font-semibold text-text-2 md:inline-flex md:text-body">
                {session.nickname}님
              </span>
              <Button variant="text" size="sm" onClick={handleLogout}>
                로그아웃
              </Button>
            </>
          ) : (
            <>
              <NavLink to="/login" className={navLinkClassName}>
                로그인
              </NavLink>
              <NavLink to="/signup" className={navLinkClassName}>
                회원가입
              </NavLink>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}
