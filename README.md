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
  "stylelint.validate": ["scss", "typescript"],
  "editor.codeActionsOnSave": {
    "source.fixAll.stylelint": "explicit"
  }
}
```

## TODO

- [ ] Support linting and autofixing inline styles referenced by a constant, e.g. `@Component({ styles: inlineStyles })`.
- [ ] Investigate how to make the `prettier/prettier` rule from `stylelint-prettier` check inline styles in `@Component({ styles })`.
