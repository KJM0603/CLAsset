import { expect, it } from 'vitest';

/** 결과 해석·AI 튜터 화면 코드(테스트 제외)의 원문. 고정 문구와 주석까지 함께 본다. */
const sources = {
  ...import.meta.glob<string>(['./*.{ts,tsx}', '!./*.test.{ts,tsx}'], {
    query: '?raw',
    import: 'default',
    eager: true,
  }),
  ...import.meta.glob<string>(
    ['../tutor/*.{ts,tsx}', '!../tutor/*.test.{ts,tsx}'],
    { query: '?raw', import: 'default', eager: true },
  ),
};

/** 채점, 추천·최적화처럼 읽히는 표현, 계산하지 않는 지표 */
const FORBIDDEN = ['정답', '최적', '추천', '적중', '변동성'];

it('결과 해석·AI 튜터 고정 문구에 채점·추천·없는 지표 표현이 없다', () => {
  const files = Object.keys(sources);
  expect(files).toEqual(
    expect.arrayContaining([
      './InterpretationSection.tsx',
      './ReflectionQuestion.tsx',
      './ScopeButtons.tsx',
      '../tutor/TutorComposer.tsx',
      '../tutor/TutorConversation.tsx',
      '../tutor/TutorLauncher.tsx',
      '../tutor/TutorReply.tsx',
      '../tutor/TutorWidget.tsx',
      '../tutor/TutorWindow.tsx',
    ]),
  );
  for (const [file, source] of Object.entries(sources)) {
    for (const word of FORBIDDEN) {
      expect(source.includes(word), `${file}에 "${word}"`).toBe(false);
    }
  }
});
