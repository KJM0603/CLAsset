/**
 * jsdom에는 ResizeObserver가 없고 모든 요소 크기가 0이다.
 * Recharts의 responsive 차트는 관찰 대상의 contentRect로 크기를 정하므로,
 * observe 즉시 고정 크기를 알려 주어 테스트에서도 차트가 그려지게 한다.
 */
const TEST_CHART_SIZE = { width: 760, height: 300 };

if (typeof globalThis.ResizeObserver === 'undefined') {
  class TestResizeObserver implements ResizeObserver {
    constructor(private readonly callback: ResizeObserverCallback) {}

    observe(target: Element) {
      const contentRect = {
        ...TEST_CHART_SIZE,
        x: 0,
        y: 0,
        top: 0,
        left: 0,
        right: TEST_CHART_SIZE.width,
        bottom: TEST_CHART_SIZE.height,
        toJSON: () => ({}),
      } satisfies DOMRectReadOnly;
      this.callback(
        [
          {
            target,
            contentRect,
            borderBoxSize: [],
            contentBoxSize: [],
            devicePixelContentBoxSize: [],
          },
        ],
        this,
      );
    }

    unobserve() {}

    disconnect() {}
  }

  globalThis.ResizeObserver = TestResizeObserver;
}
