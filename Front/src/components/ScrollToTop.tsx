import { useLayoutEffect } from 'react';
import { useLocation, useNavigationType } from 'react-router';

/**
 * 화면을 옮기면 스크롤을 맨 위로 되돌린다.
 * 주소만 갈아끼우는 방식이라 브라우저가 대신 해 주지 않고, 그대로 두면 새 화면이
 * 직전 화면에서 내려둔 높이에서 시작한다.
 *
 * 세 가지를 지킨다.
 * - 경로가 바뀔 때만 움직인다. 랜딩의 #lab 같은 같은 화면 안 이동과 이슈 상세의
 *   검색 파라미터는 경로가 그대로라 건드리지 않는다.
 * - 뒤로·앞으로 이동은 건너뛰고 브라우저에 맡긴다. 보던 자리로 돌아왔는데 맨 위로
 *   튕기면 지금 고치려는 불편이 반대로 생긴다.
 * - instant로 움직인다. globals.css가 scroll-behavior: smooth라서 이걸 빼면
 *   화면을 옮길 때마다 스크롤이 주르륵 올라간다.
 *
 * 이미 제목으로 초점까지 옮기는 화면들(학습·진단 등)은 그대로 둔다. 그쪽은 주소가 아니라
 * 내용이 도착한 시점에 맞춰 돌고, 진단 문항처럼 주소가 아예 바뀌지 않는 경우도 있다.
 */
export default function ScrollToTop() {
  const { pathname } = useLocation();
  const navigationType = useNavigationType();

  useLayoutEffect(() => {
    if (navigationType === 'POP') return;
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [navigationType, pathname]);

  return null;
}
