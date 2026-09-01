// 커밋 메시지 형식: type(A607-티켓번호): 변경 내용
// 예시: feat(A607-123): 카카오 로그인 API 구현
module.exports = {
  extends: ['@commitlint/config-conventional'],
  rules: {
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
