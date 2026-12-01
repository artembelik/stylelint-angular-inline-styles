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

`npm test` runs the TypeScript tests directly on the Node.js version in `.nvmrc`.
`npm run typecheck` checks the sources, tests, scripts, and tool configurations.
`npm run build` generates the ESM package and its type declarations in `dist/`.

To test the local build in a neighboring project, start in the library root and lint a component with inline styles:

```sh
npm run build
cd ../your-project
npm install --no-save --install-links ../stylelint-angular-inline-styles/dist
npx stylelint --custom-syntax stylelint-angular-inline-styles/scss path/to/component.ts
```

## Pull requests

- Open the PR against `main`.
- Write the title in English using `feat`, `fix`, or `chore` without a scope (e.g. `fix: preserve inline style indentation`). Add `!` before the colon for breaking changes.
- Squash and merge using the PR title as the commit subject.
