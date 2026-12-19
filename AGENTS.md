# AGENTS.md

Stylelint custom syntax for inline styles in Angular `@Component({ styles })` strings.

## Repository Structure

```text
.
├── src/                 # Stylelint configuration helper and syntax implementations
│   ├── components.ts    # Finds static style literals in Angular component metadata
│   ├── literal.ts       # Maps string offsets and escapes replacement text
│   └── syntax.ts        # Parses embedded styles with PostCSS and writes fixes back to TypeScript
├── test/                # node:test suites run directly from this directory
│   ├── *.test.ts        # Unit, Stylelint validation, autofix, editor edit, CLI, and npm archive tests
│   ├── fixtures/        # Angular components grouped by behavior, with input.ts.txt and optional expected.ts.txt
│   └── utils/           # Create test components, read fixtures, and run Stylelint
├── scripts/             # build.ts assembles the npm package and defines its public exports
├── dist/                # Generated npm package ready to pack
├── .github/workflows/   # CI and PR title checks
├── .husky/              # Git hooks for staged files, commit messages, and pre-push type checks
└── .vscode/             # Recommended editor extensions
```

## Development Workflow

Check proposed features against the [feature scope criterion](CONTRIBUTING.md#feature-scope). See the same guide for setup, checks, and PR conventions.

Keep diagnostics aligned with the TypeScript source. Autofixes must preserve string delimiters and text outside the edited literals. Cover changes to either behavior with a regression test.

## Release Process

1. From a clean, up-to-date `main`, run `npm run release:preview` to check the version and changelog.
2. At the owner's request, run `npm run release` locally. Staging requires npm 11.15.0 or later, an active npm login, and a `GITHUB_TOKEN` with contents write access for the GitHub release.
3. The owner verifies the staged version on npm and approves it with 2FA.
