import comments from '@eslint-community/eslint-plugin-eslint-comments/configs';
import js from '@eslint/js';
import { importX } from 'eslint-plugin-import-x';
import { configs as perfectionistConfigs } from 'eslint-plugin-perfectionist';
import prettier from 'eslint-plugin-prettier/recommended';
import promise from 'eslint-plugin-promise';
import { defineConfig } from 'eslint/config';
import globals from 'globals';
import { configs as typescriptConfigs } from 'typescript-eslint';

export default defineConfig([
  { ignores: ['.husky/_/', '.integration-*/', 'dist/', 'test/fixtures/'] },
  js.configs.all,
  comments.recommended,
  promise.configs['flat/recommended'],
  importX.flatConfigs.recommended,
  perfectionistConfigs['recommended-natural'],
  {
    languageOptions: { globals: globals.nodeBuiltin },
    rules: {
      'one-var': ['error', 'never'],
      'sort-imports': 'off',
      'sort-keys': 'off',
    },
  },
  {
    extends: [typescriptConfigs.strict, importX.flatConfigs.typescript],
    files: ['**/*.ts'],
  },
  {
    files: ['test/**/*.test.ts'],
    rules: {
      'max-lines-per-function': ['error', { max: 100 }],
      'max-statements': 'off',
      'no-await-in-loop': 'off',
      'no-magic-numbers': 'off',
      'perfectionist/sort-objects': 'off',
    },
  },
  prettier,
]);
