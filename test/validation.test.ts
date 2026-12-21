import type { Warning } from 'stylelint';

import assert from 'node:assert/strict';
import test from 'node:test';

import { component, componentWithMedia, componentWithStyleArray } from './utils/component.ts';
import {
  escapedLiteralFixtures,
  hexColorFixtures,
  readFixture,
  skippedStyleFixtures,
  unclosedBlockFixtures,
} from './utils/fixtures.ts';
import {
  blankLineBeforeAtRule,
  createPrettierLint,
  fixtureRules,
  hexLengthFixDisabled,
  lint,
  shortHex,
} from './utils/stylelint.ts';

for (const { subject, scenario } of skippedStyleFixtures) {
  test(`validation emits no warnings (${subject})`, async () => {
    const input = await readFixture(scenario);
    assert.deepEqual((await lint(input, shortHex)).warnings, []);
  });
}

for (const { condition, scenario, positions, read, syntax } of hexColorFixtures) {
  test(`reports color-hex-length at TypeScript positions ${condition}`, async () => {
    const input = await read(scenario);
    const { warnings } = await lint(input, shortHex, { customSyntax: syntax });
    assert.deepEqual(
      warnings.map(({ rule, line, column }) => [rule, line, column]),
      positions.map(([line, column]) => ['color-hex-length', line, column]),
    );
  });
}

for (const { behavior, scenario, rules, read, position } of escapedLiteralFixtures) {
  test(`reports the TypeScript position when autofix ${behavior}`, async () => {
    const { warnings } = await lint(await read(scenario), rules);
    assert.deepEqual(
      warnings.map(({ rule, line, column }) => [rule, line, column]),
      [[Object.keys(rules)[0], ...position]],
    );
  });
}

test('reports the original TypeScript position of @media after escaped newlines', async () => {
  const { warnings } = await lint(componentWithMedia('`'), blankLineBeforeAtRule);
  assert.deepEqual(
    warnings.map(({ rule, line, column }) => [rule, line, column]),
    [['at-rule-empty-line-before', 6, 51]],
  );
});

test('disableFix still reports the hex color violation', async () => {
  const input = await readFixture('autofix-shortens-hex-color');
  const { warnings } = await lint(input, hexLengthFixDisabled);
  assert.deepEqual(
    warnings.map(({ rule, line, column }) => [rule, line, column]),
    [['color-hex-length', 10, 14]],
  );
});

test('reports only declaration-no-important after the hex color has been shortened', async () => {
  const expected = await readFixture('autofix-shortens-hex-color', 'expected');
  assert.deepEqual(
    (await lint(expected, fixtureRules)).warnings.map(({ rule }) => rule),
    ['declaration-no-important'],
  );
});

test('reports the range of an unknown property in inline styles', async () => {
  const input = await readFixture('reports-unknown-css-property');
  const { warnings } = await lint(input, { 'property-no-unknown': true });
  assert.deepEqual(
    warnings.map(({ rule, line, column, endLine, endColumn }) => [
      rule,
      line,
      column,
      endLine,
      endColumn,
    ]),
    [['property-no-unknown', 8, 7, 8, 12]],
  );
});

test('reports color-hex-length and declaration-no-important at their TypeScript positions', async () => {
  const input = await readFixture('autofix-shortens-hex-color');
  const { warnings } = await lint(input, fixtureRules);
  assert.deepEqual(
    warnings.map(({ rule, line, column }) => [rule, line, column]),
    [
      ['color-hex-length', 10, 14],
      ['declaration-no-important', 10, 22],
    ],
  );
});

test('reports only declaration-no-important when color-hex-length is disabled', async () => {
  const input = await readFixture('autofix-shortens-hex-color');
  const { warnings } = await lint(input, { ...fixtureRules, 'color-hex-length': null });
  assert.deepEqual(
    warnings.map(({ rule }) => rule),
    ['declaration-no-important'],
  );
});

test('accepts a component with valid styles', async () => {
  const input = await readFixture('validation-accepts-valid-styles');
  assert.deepEqual((await lint(input, fixtureRules)).warnings, []);
});

test('reports the position of an unclosed CSS block in a multiline style literal', async () => {
  const source = component('`\n  img {\n`');
  const [warning] = (await lint(source, shortHex)).warnings;
  assert.ok(warning);
  assert.deepEqual([warning.rule, warning.line, warning.column], ['CssSyntaxError', 7, 3]);
});

for (const { position, scenario, errorLine } of unclosedBlockFixtures) {
  test(`reports CssSyntaxError at the opening of the ${position} style’s unclosed block`, async () => {
    const input = await readFixture(scenario);
    const { warnings } = await lint(input, shortHex);
    assert.deepEqual(
      warnings.map(({ rule, line, column }) => [rule, line, column]),
      [['CssSyntaxError', errorLine, 6]],
    );
  });
}

test('emits no CSS warnings for dynamic styles in a file with a TypeScript syntax error', async () => {
  const code = `${component('theme.styles')}const broken = ;`;
  assert.deepEqual((await lint(code, shortHex)).warnings, []);
});

const assertSpellingRange = (code: string, spelling: string, warning: Warning) => {
  const line = code.split('\n').at(5);
  assert.ok(line);
  const column = line.indexOf(spelling) + 1;
  assert.deepEqual(
    [warning.line, warning.column, warning.endColumn],
    [6, column, column + spelling.length],
  );
};

test('reports the TypeScript range of a forbidden comment word in plain and escaped spellings', async () => {
  for (const spelling of ['TODO', String.raw`T\u004fDO`]) {
    const code = componentWithStyleArray(String.raw`"/* \"foo\" ${spelling} */ a {}"`);
    const {
      warnings: [warning],
    } = await lint(code, { 'comment-word-disallowed-list': ['TODO'] });
    assert.ok(warning);
    assert.equal(warning.rule, 'comment-word-disallowed-list');
    assertSpellingRange(code, spelling, warning);
  }
});

test('reports the full TypeScript escape for a non-breaking space in CSS', async () => {
  const spelling = String.raw`\u00a0`;
  const code = componentWithStyleArray(`"a { color: red${spelling}!important; }"`);
  const {
    warnings: [warning],
  } = await lint(code, { 'no-irregular-whitespace': true });
  assert.ok(warning);
  assert.equal(warning.rule, 'no-irregular-whitespace');
  assertSpellingRange(code, spelling, warning);
});

test('Prettier reports each SCSS template in TypeScript coordinates', async (context) => {
  const lintPrettier = await createPrettierLint(context);
  const { warnings } = await lintPrettier(await readFixture('autofix-formats-inline-scss'), {
    syntax: 'scss',
  });
  assert.deepEqual(
    warnings.map(({ rule, line, column, endColumn }) => [rule, line, column, endColumn]),
    [
      ['angular-inline-styles/prettier', 7, 6, 26],
      ['angular-inline-styles/prettier', 9, 6, 21],
    ],
  );
});
