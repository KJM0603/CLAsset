// 커밋 메시지 형식: type(S15P21A607-티켓번호): 변경 내용
// 예시: feat(S15P21A607-123): 카카오 로그인 API 구현
// Jira 티켓 형식: 프로젝트 키(대문자·숫자) + '-' + 번호. 프로젝트 키가 바뀌어도 이 규칙은 그대로 둔다.
const JIRA_SCOPE = /^[A-Z][A-Z0-9]+-\d+$/;

module.exports = {
  extends: ['@commitlint/config-conventional'],
  plugins: [
    {
      rules: {
        // scope가 Jira 티켓 번호 형식인지 검사한다. scope-empty만으로는 feat(abc): 도 통과하기 때문.
        'scope-jira-ticket': ({ scope }) => [
          JIRA_SCOPE.test(scope || ''),
          'scope는 Jira 티켓 번호여야 합니다. 예: feat(프로젝트키-123): 내용'
        ]
      }
    }
  ],
  rules: {
    'scope-jira-ticket': [2, 'always'],
    'type-enum': [
      2,
      'always',
      ['feat', 'fix', 'docs', 'style', 'refactor', 'test', 'perf', 'build', 'ci', 'chore', 'revert']
    ],
    'scope-empty': [2, 'never'],
    'scope-case': [0],
    'subject-case': [0],
    'header-max-length': [2, 'always', 72]
  }
};
