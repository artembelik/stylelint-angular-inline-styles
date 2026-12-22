# stylelint-angular-inline-styles

[![npm version](https://img.shields.io/npm/v/stylelint-angular-inline-styles?color=brightgreen)](https://www.npmjs.com/package/stylelint-angular-inline-styles)

Lint and autofix CSS, SCSS and Less in [Angular](https://angular.dev/guide/components/styling) `@Component({ styles })` with [Stylelint](https://stylelint.io/). Diagnostics point to the original TypeScript. Fixes edit only the contents of static style literals.

![Stylelint flags the invalid hex color #f0g in an Angular component’s inline styles in VS Code](https://raw.githubusercontent.com/artembelik/stylelint-angular-inline-styles/main/docs/images/vscode-inline-styles.png)

## Install

```sh
npm install --save-dev stylelint-angular-inline-styles stylelint
```

## Configure

Choose one of these configurations for `stylelint.config.mjs`.

```js
import { angularInlineStyles } from 'stylelint-angular-inline-styles/config';

export default {
  rules: { 'color-no-invalid-hex': true },
  overrides: [angularInlineStyles({ files: ['src/**/*.ts'], syntax: 'scss' })],
};
```

`syntax` accepts `'css'` (default), `'scss'` or `'less'`. `files` defaults to `['**/*.ts']`.

<details>
<summary>CSS with <code>customSyntax</code></summary>

```js
export default {
  rules: { 'color-no-invalid-hex': true },
  overrides: [{ files: ['src/**/*.ts'], customSyntax: 'stylelint-angular-inline-styles/css' }],
};
```

</details>

<details>
<summary>SCSS with <code>customSyntax</code></summary>

```js
export default {
  rules: { 'color-no-invalid-hex': true },
  overrides: [{ files: ['src/**/*.ts'], customSyntax: 'stylelint-angular-inline-styles/scss' }],
};
```

</details>

<details>
<summary>Less with <code>customSyntax</code></summary>

```js
export default {
  rules: { 'color-no-invalid-hex': true },
  overrides: [{ files: ['src/**/*.ts'], customSyntax: 'stylelint-angular-inline-styles/less' }],
};
```

</details>

If your rules target only stylesheet files, include component `.ts` files too.

## Prettier

> [!TIP]
> For both linting and formatting, write styles directly in `@Component` using backticks without interpolation. Stylelint can still check and autofix single- and double-quoted strings. The plugin skips references to constants and dynamic expressions.

Install [Prettier](https://prettier.io/docs/install) and pass `prettier: true` to `angularInlineStyles`.

```sh
npm install --save-dev prettier@^3.2.5
```

```js
import { angularInlineStyles } from 'stylelint-angular-inline-styles/config';

export default {
  rules: { 'color-no-invalid-hex': true },
  overrides: [angularInlineStyles({ files: ['src/**/*.ts'], syntax: 'scss', prettier: true })],
};
```

<details>
<summary>CSS with <code>customSyntax</code></summary>

```js
export default {
  rules: { 'color-no-invalid-hex': true },
  overrides: [
    {
      files: ['src/**/*.ts'],
      customSyntax: 'stylelint-angular-inline-styles/css',
      plugins: ['stylelint-angular-inline-styles/prettier'],
      rules: { 'angular-inline-styles/prettier': true },
    },
  ],
};
```

</details>

<details>
<summary>SCSS with <code>customSyntax</code></summary>

```js
export default {
  rules: { 'color-no-invalid-hex': true },
  overrides: [
    {
      files: ['src/**/*.ts'],
      customSyntax: 'stylelint-angular-inline-styles/scss',
      plugins: ['stylelint-angular-inline-styles/prettier'],
      rules: { 'angular-inline-styles/prettier': true },
    },
  ],
};
```

</details>

<details>
<summary>Less with <code>customSyntax</code></summary>

```js
export default {
  rules: { 'color-no-invalid-hex': true },
  overrides: [
    {
      files: ['src/**/*.ts'],
      customSyntax: 'stylelint-angular-inline-styles/less',
      plugins: ['stylelint-angular-inline-styles/prettier'],
      rules: { 'angular-inline-styles/prettier': true },
    },
  ],
};
```

</details>

<details>
<summary>Less and Prettier</summary>

If you also run Prettier on TypeScript files, add this override to `.prettierrc.json` so Prettier doesn't reformat Less as SCSS. Limit it to components using Less, as it also disables formatting for inline templates.

```json
{
  "overrides": [
    {
      "files": "src/**/*.ts",
      "options": { "embeddedLanguageFormatting": "off" }
    }
  ]
}
```

</details>

## Run Stylelint

From the project root, check inline styles in Angular components:

```sh
npx stylelint "src/**/*.ts"
```

Add `--fix` to apply available fixes and report any remaining violations:

```sh
npx stylelint "src/**/*.ts" --fix
```

## lint-staged

[lint-staged](https://github.com/lint-staged/lint-staged#task-concurrency) runs tasks for different globs in parallel by default. Use non-overlapping globs and list commands for the same files in an array so they run in order.

These `.lintstagedrc.json` examples assume Stylelint is configured for CSS and SCSS files and `angularInlineStyles` uses its default `files` pattern (`**/*.ts`).

```json
{
  "*.ts": ["eslint --fix", "stylelint --fix", "prettier --write"],
  "*.js": ["eslint --fix", "prettier --write"],
  "*.{css,scss}": ["stylelint --fix", "prettier --write"],
  "!(*.js|*.ts|*.css|*.scss)": "prettier --write --ignore-unknown"
}
```

<details>
<summary>Run all tasks sequentially</summary>

If your globs overlap, run `npx lint-staged --concurrent false` in your pre-commit hook to prevent tools from overwriting each other's fixes.

```json
{
  "*.{js,ts}": "eslint --fix",
  "*.{ts,css,scss}": "stylelint --fix",
  "*": "prettier --write --ignore-unknown"
}
```

</details>

## VSCode

Install the [Stylelint extension](https://marketplace.visualstudio.com/items?itemName=stylelint.vscode-stylelint). In `.vscode/settings.json`, add `typescript` to the languages you already validate and enable fixes on explicit save.

```json
{
  "stylelint.validate": ["css", "postcss", "scss", "less", "typescript"],
  "editor.codeActionsOnSave": {
    "source.fixAll.stylelint": "explicit"
  }
}
```
