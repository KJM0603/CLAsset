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
          to={session ? '/home' : '/'}
          aria-label="CLAsset 홈"
          className="inline-flex h-full w-fit shrink-0 items-center"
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
          {!session && (
            <NavLink
              to={session ? '/home' : '/'}
              end
              className={homeNavLinkClassName}
            >
              홈
            </NavLink>
          )}
          {!session && (
            <NavLink to="/diagnosis" className={navLinkClassName}>
              진단
            </NavLink>
          )}
          {session ? (
            <>
              <div className="hidden lg:flex">
                <NavLink to="/home" end className={navLinkClassName}>
                  홈
                </NavLink>
                <NavLink to="/learning" className={navLinkClassName}>
                  학습
                </NavLink>
                <NavLink to="/rehearsal" className={navLinkClassName}>
                  리허설
                </NavLink>
                <NavLink to="/mypage" className={navLinkClassName}>
                  마이페이지
                </NavLink>
              </div>
              <span className="inline-flex min-w-0 items-center px-1 text-caption font-semibold text-text-2 lg:px-2 lg:text-body">
                <span className="max-w-20 truncate lg:max-w-40">
                  {session.nickname.trim() || '회원'}님
                </span>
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
