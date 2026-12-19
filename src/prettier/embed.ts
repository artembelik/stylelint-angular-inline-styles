import type { Doc, Plugin } from 'prettier';

import type { StylesheetLanguage } from '../config.ts';
import type { Configuration } from './configuration.ts';

type Style = { inArray: boolean; language: StylesheetLanguage };

const parser = 'angular-inline-style';
const startOfStyle = 0;

export const formatStyle = (
  text: string,
  { inArray, language }: Style,
  { options, prettier }: Configuration,
) => {
  const { group, hardline, indent } = prettier.doc.builders;
  // Prettier falls back to print() on failure. Preserve the error for Stylelint.
  let failure: unknown = new Error('Failed to format inline styles');
  const plugin: Plugin<{ text: string }> = {
    parsers: {
      [parser]: {
        astFormat: parser,
        locEnd: (node) => node.text.length,
        locStart: () => startOfStyle,
        parse: (source) => ({ text: source }),
      },
    },
    printers: {
      [parser]: {
        embed: () => async (textToDoc, _print, path) => {
          try {
            const body = await textToDoc(path.node.text, { parser: language });
            // Include the decorator and optional array in Prettier's line breaking.
            let literal: Doc = indent([indent([hardline, body]), hardline]);
            if (inArray) {
              literal = indent(literal);
            }
            return group(literal);
          } catch (error) {
            failure = error;
            throw error;
          }
        },
        getVisitorKeys: () => [],
        print() {
          throw failure;
        },
      },
    },
  };
  return prettier.format(text, {
    ...options,
    embeddedLanguageFormatting: 'auto',
    parser,
    plugins: [...(options.plugins ?? []), plugin],
  });
};
