import {
  Link,
  NavLink,
  useLocation,
  useNavigate,
  type NavLinkRenderProps,
} from 'react-router';
import { imageAssets } from '@/assets/imageAssets';
import ResponsiveImage from '@/components/ui/ResponsiveImage';
import { useAuth } from '@/features/auth/AuthProvider';

const guestNavLinkClassName = ({ isActive }: NavLinkRenderProps) =>
  `inline-flex items-center justify-center whitespace-nowrap rounded-control px-3 text-caption font-semibold transition-colors md:px-4 md:text-body ${
    isActive
      ? 'bg-tint font-bold text-primary-hover'
      : 'text-text-2 hover:bg-surface-1 hover:text-text-1'
  }`;

const homeNavLinkClassName = (props: NavLinkRenderProps) =>
  `${guestNavLinkClassName(props)} max-md:hidden`;

const serviceNavLinkClassName = ({ isActive }: NavLinkRenderProps) =>
  `inline-flex items-center whitespace-nowrap border-b-2 px-3.5 text-body transition-colors ${
    isActive
      ? 'border-primary font-bold text-text-1'
      : 'border-transparent font-normal text-text-3 hover:text-text-1'
  }`;

export default function AppHeader() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { session, logout } = useAuth();
  const authAction =
    pathname === '/login'
      ? {
          prompt: '아직 계정이 없나요?',
          to: '/signup',
          label: '회원가입',
        }
      : pathname === '/signup'
        ? {
            prompt: '이미 계정이 있나요?',
            to: '/login',
            label: '로그인',
          }
        : null;

  const handleLogout = () => {
    logout();
    void navigate('/', { replace: true });
  };

  return (
    <header className="sticky top-0 z-20 border-b border-border bg-card lg:static">
      <div
        className={`page-container h-13 items-center lg:h-15 ${
          session
            ? 'grid grid-cols-[1fr_auto] lg:grid-cols-[1fr_auto_1fr]'
            : 'flex justify-between gap-3'
        }`}
      >
        <Link
          to={session ? '/home' : '/'}
          aria-label="CLAsset 홈"
          className="inline-flex h-full w-fit shrink-0 items-center"
        >
          <ResponsiveImage
            asset={imageAssets.logo}
            alt="CLAsset"
            className="h-5.5 w-auto md:h-7"
          />
        </Link>
        {session ? (
          <>
            <nav
              aria-label="주요 메뉴"
              className="hidden h-full justify-center gap-1 lg:flex"
            >
              <NavLink to="/learning" className={serviceNavLinkClassName}>
                학습
              </NavLink>
              <NavLink to="/rehearsal" className={serviceNavLinkClassName}>
                전략 실험실
              </NavLink>
              <NavLink to="/mypage" className={serviceNavLinkClassName}>
                마이 포트폴리오
              </NavLink>
            </nav>
            <div className="flex min-w-0 items-center justify-self-end gap-2.5 lg:gap-3.5">
              <span className="max-w-20 truncate text-caption font-semibold text-text-1 lg:max-w-40 lg:text-sm">
                {session.nickname.trim() || '회원'}님
              </span>
              <span
                aria-hidden="true"
                className="h-3 w-px shrink-0 bg-border lg:h-3.5"
              />
              <button
                type="button"
                onClick={handleLogout}
                className="shrink-0 text-caption text-text-4 transition-colors hover:text-text-1 lg:text-sm"
              >
                로그아웃
              </button>
            </div>
          </>
        ) : authAction ? (
          <div className="flex items-center gap-2.5">
            <span className="hidden text-sm text-text-3 md:inline">
              {authAction.prompt}
            </span>
            <Link
              to={authAction.to}
              className="text-caption font-semibold text-primary-hover transition-colors hover:text-primary md:text-sm"
            >
              {authAction.label}
            </Link>
          </div>
        ) : (
          <nav
            aria-label="주요 메뉴"
            className="flex items-stretch gap-1 self-stretch py-1"
          >
            <NavLink to="/" end className={homeNavLinkClassName}>
              홈
            </NavLink>
            <NavLink to="/diagnosis" className={guestNavLinkClassName}>
              진단
            </NavLink>
            <>
              <NavLink to="/login" className={guestNavLinkClassName}>
                로그인
              </NavLink>
              <NavLink to="/signup" className={guestNavLinkClassName}>
                회원가입
              </NavLink>
            </>
          </nav>
        )}
      </div>
    </header>
  );
}
