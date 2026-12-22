import type { Configuration } from 'lint-staged';

const eslintFiles = '*.{js,mjs,cjs,ts}';

export default {
  [`!(${eslintFiles})`]: 'prettier --write --ignore-unknown',
  [eslintFiles]: 'eslint --fix',
} satisfies Configuration;
