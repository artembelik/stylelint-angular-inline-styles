# Contributing

## Setup

Use the Node.js version from `.nvmrc`.

```sh
nvm install
npm ci
```

## Checks

```sh
npm run lint
npm run typecheck
npm run format:check
npm test
```

## Pull requests

- Open the PR against `main`.
- Write the title in English using `feat`, `fix`, or `chore` without a scope (e.g. `fix: preserve inline style indentation`). Add `!` before the colon for breaking changes.
- Squash and merge using the PR title as the commit subject.
