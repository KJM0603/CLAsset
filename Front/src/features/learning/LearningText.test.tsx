// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import LearningText from './LearningText';

afterEach(cleanup);

it('keeps ordinary text, line breaks, HTML and other Markdown literal', () => {
  const text =
    '<img src=x onerror=alert(1)>\n[링크](https://example.com) *구매력*';
  const { container } = render(<LearningText text={text} />);
  expect(container.textContent).toBe(text);
  expect(container.querySelector('img, a, em, strong')).toBeNull();
});

it('emphasizes multiple Korean keywords without removing surrounding text', () => {
  const { container } = render(
    <LearningText text={'**구매력**을 보고\n**금리**도 확인해요.'} />,
  );
  expect(container.textContent).toBe('구매력을 보고\n금리도 확인해요.');
  expect(
    [...container.querySelectorAll('strong')].map((el) => el.textContent),
  ).toEqual(['구매력', '금리']);
  expect(container.querySelector('strong')?.className).toContain(
    'text-primary-hover',
  );
});

it('preserves unmatched or empty markers', () => {
  const { container } = render(<LearningText text="**구매력" />);
  expect(container.textContent).toBe('**구매력');
  cleanup();
  const empty = render(<LearningText text="****" />);
  expect(empty.container.textContent).toBe('****');
});
