import type { Document, Syntax } from 'postcss';

import { createRequire } from 'node:module';

import prettierPlugin, { ruleName } from './prettier.ts';
import { angularSyntax } from './syntax.ts';

export type AngularInlineStylesOptions = {
  files?: string | string[];
  prettier?: boolean;
  syntax?: StylesheetLanguage;
};
export type AngularSyntax = Required<Syntax<Document>> & { language: StylesheetLanguage };
export type StylesheetLanguage = 'css' | 'less' | 'scss';

const require = createRequire(import.meta.url);
const parsers = new Map<StylesheetLanguage, string>([
  ['css', 'postcss'],
  ['scss', 'postcss-scss'],
  // eslint-disable-next-line perfectionist/sort-maps -- Keep the order used in the validation message.
  ['less', 'postcss-less'],
]);

export const angularInlineStyles = ({
  files = ['**/*.ts'],
  prettier = false,
  syntax = 'css',
}: AngularInlineStylesOptions = {}) => {
  const parser = parsers.get(syntax);
  if (!parser) {
    throw new TypeError(`Expected syntax to be one of: ${[...parsers.keys()].join(', ')}`);
  }
  const override = { customSyntax: angularSyntax(require(parser), syntax), files };
  if (prettier) {
    return { ...override, plugins: [prettierPlugin], rules: { [ruleName]: true as const } };
  }
  return override;
};
