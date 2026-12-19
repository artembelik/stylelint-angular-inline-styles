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

The rule formats each static template in `styles`, including array entries. Other Stylelint rules still check single- and double-quoted strings. A template can have several formatting warnings and one editor edit.

The rule reports formatting issues on enabled lines but skips the whole-template fix if formatting is disabled anywhere in the template. It also skips the fix if another rule's disabled range starts or ends there, or if the template contains a `stylelint-disable-next-line` directive. Wrapping a declaration could otherwise move it outside the protected range.

Prettier settings, including overrides and EditorConfig, use the component's TypeScript path. The rule respects `.prettierignore` in the working directory and checks `requirePragma` and `checkIgnorePragma` against the TypeScript file header when supported by your Prettier version. After changing formatting settings, run Stylelint once without `--cache` to recheck unchanged files.

You can keep `stylelint-prettier` for external stylesheets. For Less, set `embeddedLanguageFormatting: 'off'` in a Prettier override for the affected TypeScript files to avoid competing with Prettier's built-in SCSS formatting. This also turns off automatic formatting of other embedded languages in those files. The explicitly enabled Stylelint rule still formats `styles`.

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
