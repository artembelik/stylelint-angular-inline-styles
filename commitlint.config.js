const error = 2;

export default {
  defaultIgnores: false,
  extends: ['@commitlint/config-conventional'],
  rules: {
    'scope-empty': [error, 'always'],
    'type-enum': [error, 'always', ['feat', 'fix', 'chore']],
  },
};
