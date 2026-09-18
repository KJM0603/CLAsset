/**
 * 숫자가 `<span>`으로 나뉜 문장도 찾을 수 있게, 요소 전체 글자가 같고 더 안쪽 요소는 같지 않은 요소를 고른다.
 * Testing Library의 `getByText` 등에 matcher로 넘긴다.
 */
export function textContentIs(text: string) {
  return (_content: string, element: Element | null) =>
    element !== null &&
    element.textContent === text &&
    Array.from(element.children).every((child) => child.textContent !== text);
}
