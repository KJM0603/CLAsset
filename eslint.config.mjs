// 레포 공통 ESLint 설정
// Front 프로젝트가 세팅되면 프레임워크별 규칙을 이 파일에서 확장한다
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import globals from 'globals';

export default [
  {
    ignores: ['**/node_modules/**', '**/dist/**', '**/build/**', '**/.wrangler/**']
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['Front/**/*.{js,jsx,ts,tsx}'],
    languageOptions: {
      globals: {
        ...globals.browser
      }
    },
    rules: {
      'no-console': 'warn'
    }
  }
];
