import type { Configuration } from 'lint-staged';

export default {
  '*': 'prettier --write --ignore-unknown',
  '*.{js,mjs,cjs,ts}': 'eslint --fix',
} satisfies Configuration;
