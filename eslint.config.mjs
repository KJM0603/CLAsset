import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['Front/**', '**/node_modules/**', '**/dist/**', '**/build/**'] },
  { ...js.configs.recommended, files: ['*.js', '*.mjs'], languageOptions: { globals: globals.node } },
];
