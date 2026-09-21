import { Component, type ReactNode } from 'react';
import Button from '@/components/ui/Button';
import ErrorState from '@/components/ui/ErrorState';

/**
 * 화면이 통째로 흰 화면이 되는 것만 막는다.
 *
 * 배포하면 index.html은 새 청크 해시를 가리키는데 이전 배포의 청크는 404가 된다
 * (nginx root가 릴리스 디렉터리를 가리키는 current 심링크라 갈아끼우는 순간 사라진다).
 * 탭을 열어 둔 사용자가 라우트를 옮기면 lazy import가 실패하고, 받아 줄 경계가 없으면
 * React가 루트를 통째로 언마운트한다. 새로고침하면 새 index.html을 받아 복구된다.
 *
 * 새로고침 버튼만 준다. 자동 새로고침은 청크 오류가 아닌 렌더 버그일 때 무한 반복이 되고,
 * 라우트가 바뀔 때 오류 화면을 접는 것도 소용이 적다. React.lazy가 거부를 캐시해 같은
 * 라우트로 돌아오면 또 실패하기 때문이다. 오류 로그는 React가 이미 콘솔에 남긴다.
 */
export default class ErrorBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <ErrorState
        headingLevel={1}
        className="page-container py-20"
        title="화면을 여는 중 문제가 생겼어요"
        description="방금 새 버전이 배포됐다면 새로고침 한 번으로 해결돼요."
        action={
          <Button onClick={() => window.location.reload()}>새로고침</Button>
        }
      />
    );
  }
}
