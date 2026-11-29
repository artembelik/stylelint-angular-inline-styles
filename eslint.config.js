import globals from 'globals';
import js from '@eslint/js';
import prettier from 'eslint-plugin-prettier/recommended';

export default [
  { ignores: ['.husky/_/', '.integration-*/', 'dist/'] },
  js.configs.all,
  { languageOptions: { globals: globals.nodeBuiltin }, rules: { 'one-var': ['error', 'never'] } },
  {
    files: ['test/**/*.test.{js,mjs,cjs}'],
    rules: {
      'max-lines-per-function': ['error', { max: 100 }],
      'max-statements': 'off',
      'no-await-in-loop': 'off',
      'no-magic-numbers': 'off',
      'sort-keys': 'off',
    },
  },
  prettier,
];
