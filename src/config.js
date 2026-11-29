import { angularSyntax } from './syntax.js';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const parsers = new Map([
  ['css', 'postcss'],
  ['scss', 'postcss-scss'],
  ['less', 'postcss-less'],
  ['stylus', 'postcss-styl'],
]);

export const angularInlineStyles = ({ files = ['**/*.ts'], syntax = 'css' } = {}) => {
  const parser = parsers.get(syntax);
  if (!parser) {
    throw new TypeError(`Expected syntax to be one of: ${[...parsers.keys()].join(', ')}`);
  }
  return { customSyntax: angularSyntax(require(parser), syntax), files };
};
