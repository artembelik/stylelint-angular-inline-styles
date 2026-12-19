# Contributing

## Setup

Use the Node.js version from `.nvmrc`.

```sh
nvm install
npm ci
```

## Checks

```sh
npm run lint         # Check repository code with ESLint.
npm run format:check # Check formatting with Prettier.
```

## Test, typecheck, and build

```sh
npm test          # Run unit, Stylelint API, CLI, and npm package installation tests.
npm run typecheck # Type-check sources, tests, scripts, and tool configurations.
npm run build     # Build the ESM package and its type declarations in dist/.
```

To filter by name, run `node --test --test-name-pattern="multiline SCSS" "test/*.test.ts"`.

## Writing tests

Name each test for the expected behavior and the condition that triggers it. Parameterized cases should read clearly in the test report, including the mode or dialect when it matters.

Use the [component helper](test/utils/component.ts) for inline test cases. For example, `component("':host { color: red; }'")` creates an Angular component with that string literal as its `styles` property.

For file-based tests, follow the [example fixture](test/fixtures/autofix-shortens-hex-color/input.ts.txt) and name the directory after the behavior it checks. Put the component in `input.ts.txt` and the complete autofixed component in `expected.ts.txt`. If the file should stay unchanged, compare the result with `input.ts.txt`.

Keep the `.txt` suffix so CodeQL skips fixtures that intentionally contain invalid TypeScript.

Add a case to the matching [fixture list](test/utils/fixtures.ts). Set `scenario` to the directory name so you can reword the test without renaming files. For example, a new `hexColorFixtures` entry supplies the condition and expected TypeScript positions to all three modes. Set `syntax` or `read` when the case needs a different parser or line endings.

Test each Stylelint mode independently using the same fixtures:

- `validation.test.ts` checks the reported rules and their positions in `input.ts.txt`.
- `edit-info.test.ts` applies the suggested edits from `computeEditInfo` to `input.ts.txt` and compares the result with `expected.ts.txt`.
- `fix.test.ts` runs `fix: true` on a fresh copy of the input and compares the whole file with the same expected result.

Use [applySuggestedEdits](test/utils/edits.ts) with the warnings that should carry edits. It checks ranges and applies edits from right to left. Use [createPrettierLint](test/utils/stylelint.ts) for formatting cases so changes to the repository’s Prettier config do not affect expected output.

In CLI and installation tests, give independent modes their own tests or subtests. Keep consecutive runs together when the behavior depends on an earlier run, such as cache invalidation or a second fix producing no changes.

## Test a local build

Start in the library root, then install the build in a neighboring Angular project.

```sh
npm run build
cd ../your-project
npm install --no-save --install-links ../stylelint-angular-inline-styles/dist
npx stylelint --custom-syntax stylelint-angular-inline-styles/scss path/to/component.ts
```

## Pull requests

### Feature scope

What does this feature help Stylelint check or fix in `@Component({ styles })`? Discuss any expansion of the [package’s purpose](README.md) before implementation.

### Conventions

- Open the PR against `main`.
- Write the title in English using `feat`, `fix`, or `chore` without a scope (e.g. `fix: preserve inline style indentation`). Add `!` before the colon for breaking changes.
- Squash and merge using the PR title as the commit subject.
