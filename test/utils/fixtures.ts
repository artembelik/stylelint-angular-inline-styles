import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

import type { AngularSyntax } from '../../src/config.ts';

import css from '../../src/css.ts';
import less from '../../src/less.ts';
import scss from '../../src/scss.ts';
import { shortHex } from './stylelint.ts';

export const readFixture = (scenario: string, file: 'expected' | 'input' = 'input') =>
  readFile(new URL(`../fixtures/${scenario}/${file}.ts.txt`, import.meta.url), 'utf8');

export const readCrlfFixture: typeof readFixture = async (scenario, file) =>
  (await readFixture(scenario, file)).replaceAll(/\r?\n/gu, '\r\n');

export const dialectFixtures = {
  css: 'autofix-updates-only-first-array-style',
  less: 'autofix-preserves-crlf-in-less',
  scss: 'autofix-preserves-crlf-in-scss',
};

// Keep the surrounding TypeScript on CRLF while the literal continues across LF.
const readLfContinuation: typeof readFixture = async (scenario, file) =>
  (await readCrlfFixture(scenario, file)).replace('\\\r\n', '\\\n');

const readMissingComma: typeof readFixture = async (scenario, file) => {
  const source = await readFixture(scenario, file);
  assert.match(source, /template: ''\r?\n\s*styles:/u);
  return source;
};

export const skippedStyleFixtures = [
  { scenario: 'skips-component-without-styles', subject: 'component without styles' },
  { scenario: 'skips-styles-from-constant', subject: 'styles from constant' },
  { scenario: 'skips-template-from-constant', subject: 'style template from constant' },
  { scenario: 'skips-commented-out-styles', subject: 'commented-out styles' },
  {
    scenario: 'skips-unterminated-single-quoted-style',
    subject: 'unterminated single-quoted style',
  },
  {
    scenario: 'skips-unterminated-double-quoted-style',
    subject: 'unterminated double-quoted style',
  },
  {
    scenario: 'skips-unterminated-backtick-quoted-style',
    subject: 'unterminated backtick-quoted style',
  },
];

/* eslint-disable no-magic-numbers -- These are expected line and column numbers in the fixture files. */
export const escapedLiteralFixtures = [
  {
    behavior: 'escapes inserted font-family quotes',
    position: [6, 38],
    read: readCrlfFixture,
    rules: { 'font-family-name-quotes': 'always-where-recommended' },
    scenario: 'escapes-inserted-font-family-quotes',
  },
  {
    behavior: 'preserves escaped URL quotes',
    position: [6, 55],
    read: readCrlfFixture,
    rules: shortHex,
    scenario: 'preserves-escaped-url-quotes',
  },
  {
    behavior: 'preserves line continuation (LF)',
    position: [7, 12],
    read: readLfContinuation,
    rules: shortHex,
    scenario: 'preserves-line-continuation',
  },
  {
    behavior: 'preserves line continuation (CRLF)',
    position: [7, 12],
    read: readCrlfFixture,
    rules: shortHex,
    scenario: 'preserves-line-continuation',
  },
  {
    behavior: 'preserves BOM at start of style string',
    position: [6, 33],
    read: readCrlfFixture,
    rules: shortHex,
    scenario: 'preserves-bom-at-start-of-style-string',
  },
  {
    behavior: 'preserves escaped BOM at start of style string',
    position: [6, 38],
    read: readCrlfFixture,
    rules: shortHex,
    scenario: 'preserves-escaped-bom-at-start-of-style-string',
  },
] as const;

export const unclosedBlockFixtures = [
  { errorLine: 7, position: 'first', scenario: 'skips-autofix-with-unclosed-first-block' },
  { errorLine: 8, position: 'second', scenario: 'skips-autofix-with-unclosed-second-block' },
];

type HexColorFixture = {
  condition: string;
  positions: [line: number, column: number][];
  read?: typeof readFixture;
  scenario: string;
  syntax?: AngularSyntax;
};

const damagedStyle = (scenario: string, damage: string, lastLine: number): HexColorFixture => ({
  condition: `on both sides of the ${damage} in the styles array`,
  positions: [
    [7, 17],
    [lastLine, 22],
  ],
  read: readCrlfFixture,
  scenario,
});

const unclosedArrays = [
  ['bare', 'stops-at-bare-key-in-unclosed-styles-array'],
  ['quoted', 'stops-at-quoted-key-in-unclosed-styles-array'],
  ['computed', 'stops-at-computed-key-in-unclosed-styles-array'],
] as const;

const multilineSyntaxes = [
  ['Less', dialectFixtures.less, less],
  ['SCSS', dialectFixtures.scss, scss],
] as const;

const hexColorCases: HexColorFixture[] = [
  {
    condition: 'after a missing comma between template and styles',
    positions: [[6, 27]],
    read: readMissingComma,
    scenario: 'autofix-after-missing-comma-before-styles',
  },
  damagedStyle('skips-unterminated-string-between-styles', 'unterminated string', 10),
  damagedStyle('skips-invalid-hex-escape-between-styles', 'invalid hex escape', 9),
  damagedStyle('skips-invalid-unicode-escape-between-styles', 'invalid Unicode escape', 9),
  damagedStyle('skips-octal-escape-between-styles', 'octal escape', 9),
  ...unclosedArrays.map(([key, scenario]): HexColorFixture => ({
    condition: `in component styles when a ${key} key follows an unclosed styles array`,
    positions: [
      [5, 24],
      [14, 23],
    ],
    scenario,
  })),
  {
    condition: 'in the next component when a quoted key follows a missing styles value',
    positions: [[12, 23]],
    scenario: 'skips-quoted-key-after-missing-styles-value',
  },
  {
    condition: 'in unambiguous styles after a missing array comma',
    positions: [
      [6, 80],
      [13, 23],
    ],
    scenario: 'skips-adjacent-style-literals-without-comma',
  },
  {
    condition: 'only in the first array element',
    positions: [[7, 21]],
    scenario: dialectFixtures.css,
  },
  {
    condition: 'only in the second array element',
    positions: [[8, 21]],
    scenario: 'autofix-updates-only-second-array-style',
  },
  {
    condition: 'in literals on both sides of a constant',
    positions: [
      [9, 21],
      [11, 20],
    ],
    scenario: 'autofix-updates-literals-around-constant',
  },
  {
    condition: 'after an escaped newline and quotes',
    positions: [[6, 46]],
    scenario: 'autofix-preserves-escaped-newline-and-quotes',
  },
  ...multilineSyntaxes.map(([name, scenario, syntax]): HexColorFixture => ({
    condition: `in multiline ${name} with CRLF`,
    positions: [[8, 23]],
    read: readCrlfFixture,
    scenario,
    syntax,
  })),
  {
    condition: 'when a TypeScript syntax error follows the component',
    positions: [[6, 23]],
    read: readCrlfFixture,
    scenario: 'autofix-with-typescript-error-after-component',
  },
];
/* eslint-enable no-magic-numbers */

export const hexColorFixtures = hexColorCases.map((fixture) => ({
  read: readFixture,
  syntax: css,
  ...fixture,
}));
