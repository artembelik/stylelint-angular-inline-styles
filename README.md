# stylelint-angular-inline-styles

[![npm version](https://img.shields.io/npm/v/stylelint-angular-inline-styles?color=brightgreen)](https://www.npmjs.com/package/stylelint-angular-inline-styles)

This package lets Stylelint apply your configured rules to static style literals in `@Component({ styles })` on top-level Angular classes. Diagnostics point to the original TypeScript, and autofixes change only the contents of those literals. [Angular component styling](https://angular.dev/guide/components/styling)

![Stylelint flags the invalid hex color #f0g in an Angular component’s inline styles in VS Code](https://raw.githubusercontent.com/artembelik/stylelint-angular-inline-styles/main/docs/images/vscode-inline-styles.png)

## Install

```sh
npm install --save-dev stylelint-angular-inline-styles stylelint
```

## Configure

Choose either override in `stylelint.config.mjs`. Both examples lint inline SCSS.

**With `angularInlineStyles`**

```js
import { angularInlineStyles } from 'stylelint-angular-inline-styles/config';

export default {
  rules: { 'color-no-invalid-hex': true },
  overrides: [angularInlineStyles({ files: ['src/**/*.ts'], syntax: 'scss' })],
};
```

**With `customSyntax`**

```js
export default {
  rules: { 'color-no-invalid-hex': true },
  overrides: [{ files: ['src/**/*.ts'], customSyntax: 'stylelint-angular-inline-styles/scss' }],
};
```

| Language | `syntax` in `angularInlineStyles` | `customSyntax`                                                             |
| -------- | --------------------------------- | -------------------------------------------------------------------------- |
| CSS      | `'css'` (default)                 | `stylelint-angular-inline-styles/css` or `stylelint-angular-inline-styles` |
| SCSS     | `'scss'`                          | `stylelint-angular-inline-styles/scss`                                     |
| Less     | `'less'`                          | `stylelint-angular-inline-styles/less`                                     |

If you scope rules to stylesheet files, include the component `.ts` files in those overrides too.

Use multiline template literals for `stylelint-disable-line` and `stylelint-disable-next-line`. These directives follow line numbers in the TypeScript file.

## Prettier

To check formatting in static template literals (backticks), install Prettier 3.2.5 or later in the 3.x series. Skip this step if your project already has a compatible version.

```sh
npm install --save-dev prettier@^3.2.5
```

Enable `prettier: true` in your override. The helper registers the `angular-inline-styles/prettier` rule and uses your selected CSS, SCSS or Less parser.

```js
import { angularInlineStyles } from 'stylelint-angular-inline-styles/config';

export default {
  rules: { 'color-no-invalid-hex': true },
  overrides: [angularInlineStyles({ syntax: 'scss', prettier: true })],
};
```

With a manual `customSyntax` override, register the plugin directly.

```js
import prettier from 'stylelint-angular-inline-styles/prettier';

export default {
  rules: { 'color-no-invalid-hex': true },
  overrides: [
    {
      files: ['**/*.ts'],
      customSyntax: 'stylelint-angular-inline-styles/scss',
      plugins: [prettier],
      rules: { 'angular-inline-styles/prettier': true },
    },
  ],
};
```

For example, `stylelint --fix` expands `` styles: `a{color:red}` `` inside a component.

```ts
@Component({
  styles: `
    a {
      color: red;
    }
  `,
})
export class Example {}
```

The rule formats static template literals (backticks) in `styles`, including array entries. It respects your Prettier configuration, `.editorconfig` and `.prettierignore`. Other Stylelint rules still check single- and double-quoted strings.

For Less, set `embeddedLanguageFormatting: 'off'` in your Prettier configuration for TypeScript files to avoid conflicts with Prettier's built-in SCSS formatting.

## Run Stylelint

From the project root, check inline styles in Angular components:

```sh
npx stylelint "src/**/*.ts"
```

Add `--fix` to apply available fixes and report any remaining violations:

```sh
npx stylelint "src/**/*.ts" --fix
```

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
