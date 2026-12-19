import { readFile } from 'node:fs/promises';

import type { AngularSyntax } from '../../src/config.ts';

import less from '../../src/less.ts';
import scss from '../../src/scss.ts';
import { shortHex } from './stylelint.ts';

const directoryName = (behavior: string) => behavior.toLowerCase().replaceAll(' ', '-');

export const readFixture = (scenario: string, file: 'expected' | 'input' = 'input') =>
  readFile(new URL(`../fixtures/${scenario}/${file}.ts.txt`, import.meta.url), 'utf8');

export const readCrlfFixture: typeof readFixture = async (scenario, file) =>
  (await readFixture(scenario, file)).replaceAll(/\r?\n/gu, '\r\n');

const arrayStyleFixture = (position: string) => `autofix-updates-only-${position}-array-style`;

export const dialectFixtures = {
  css: arrayStyleFixture('first'),
  less: 'autofix-preserves-crlf-in-less',
  scss: 'autofix-preserves-crlf-in-scss',
};

// Keep the surrounding TypeScript on CRLF while the literal continues across LF.
const readLfContinuation: typeof readFixture = async (scenario, file) =>
  (await readCrlfFixture(scenario, file)).replace('\\\r\n', '\\\n');

const fontQuotes = { 'font-family-name-quotes': 'always-where-recommended' };
const escapedLiterals = [
  ['escapes inserted font-family quotes', fontQuotes],
  ['preserves escaped URL quotes', shortHex],
  ['preserves line continuation', shortHex, readLfContinuation, ' (LF)'],
  ['preserves line continuation', shortHex, readCrlfFixture, ' (CRLF)'],
  ['preserves BOM at start of style string', shortHex],
  ['preserves escaped BOM at start of style string', shortHex],
] as const;

export const escapedLiteralFixtures = escapedLiterals.map(
  ([behavior, rules, read = readCrlfFixture, variant = '']) => ({
    behavior: behavior + variant,
    read,
    rules,
    scenario: directoryName(behavior),
  }),
);

export const skippedStyleFixtures = [
  'component without styles',
  'styles from constant',
  'commented-out styles',
  'unterminated single-quoted style',
  'unterminated double-quoted style',
  'unterminated backtick-quoted style',
].map((subject) => ({ scenario: directoryName(`skips ${subject}`), subject }));

/* eslint-disable no-magic-numbers -- These are expected line and column numbers in the fixture files. */
export const unclosedBlockFixtures = Object.entries({ first: 7, second: 8 }).map(
  ([position, errorLine]) => ({
    errorLine,
    position,
    scenario: `skips-autofix-with-unclosed-${position}-block`,
  }),
);

type HexColorFixture = {
  condition: string;
  positions: [line: number, column: number][];
  read?: typeof readFixture;
  scenario: string;
  syntax?: AngularSyntax;
};

const damagedStyle = (damage: string, lastLine: number): HexColorFixture => ({
  condition: `on both sides of the ${damage} in the styles array`,
  positions: [
    [7, 17],
    [lastLine, 22],
  ],
  read: readCrlfFixture,
  scenario: directoryName(`skips ${damage} between styles`),
});

export const recoveredStyleFixtures: HexColorFixture[] = [
  damagedStyle('unterminated string', 10),
  damagedStyle('invalid hex escape', 9),
  damagedStyle('invalid Unicode escape', 9),
  damagedStyle('octal escape', 9),
  ...['bare', 'quoted', 'computed'].map((key): HexColorFixture => ({
    condition: `in component styles when a ${key} key follows an unclosed styles array`,
    positions: [
      [5, 24],
      [14, 23],
    ],
    scenario: `stops-at-${key}-key-in-unclosed-styles-array`,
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
];

const multilineSyntaxes = [
  ['Less', dialectFixtures.less, less],
  ['SCSS', dialectFixtures.scss, scss],
] as const;

export const hexColorFixtures: HexColorFixture[] = [
  ...recoveredStyleFixtures,
  ...Object.entries({ first: 7, second: 8 }).map(([position, line]): HexColorFixture => ({
    condition: `only in the ${position} array element`,
    positions: [[line, 21]],
    scenario: arrayStyleFixture(position),
  })),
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
