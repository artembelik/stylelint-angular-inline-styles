export default {
  '*': 'prettier --write --ignore-unknown',
  '*.{js,mjs,cjs}': 'eslint --fix',
};
