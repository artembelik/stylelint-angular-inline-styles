import assert from 'node:assert/strict';
import test from 'node:test';

import { angularInlineStyles } from '../src/config.ts';
import { component } from './utils/component.ts';
import { applySuggestedEdits } from './utils/edits.ts';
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
  test(`editor reports no warnings or edits (${subject})`, async () => {
    const input = await readFixture(scenario);
    assert.deepEqual((await lint(input, shortHex, { computeEditInfo: true })).warnings, []);
  });
}

for (const { position, scenario } of unclosedBlockFixtures) {
  test(`editor suggests no edits when the ${position} CSS block is unclosed`, async () => {
    const input = await readFixture(scenario);
    const { warnings } = await lint(input, shortHex, { computeEditInfo: true });
    assert.equal(warnings.length, 1);
    assert.equal(warnings[0]?.rule, 'CssSyntaxError');
    assert.ok(!warnings[0].fix);
  });
}

test('editor suggests no edits for valid inline styles', async () => {
  const input = await readFixture('validation-accepts-valid-styles');
  assert.deepEqual((await lint(input, fixtureRules, { computeEditInfo: true })).warnings, []);
});

for (const syntax of ['css', 'scss', 'less'] as const) {
  test(`${syntax} editor edits respect Stylelint disable directives`, async () => {
    const scenario = 'autofix-respects-stylelint-directives';
    const input = await readFixture(scenario);
    const { customSyntax } = angularInlineStyles({ syntax });
    const { warnings } = await lint(input, fixtureRules, { customSyntax, computeEditInfo: true });
    const edits = warnings.filter(({ fix }) => fix);
    assert.deepEqual(
      edits.map(({ line }) => line),
      [11, 14],
    );
    assert.equal(applySuggestedEdits(input, edits), await readFixture(scenario, 'expected'));
  });
}

test('applies the suggested hex color edit to the original component', async () => {
  const scenario = 'autofix-shortens-hex-color';
  const input = await readFixture(scenario);
  const { warnings } = await lint(input, fixtureRules, { computeEditInfo: true });
  const edits = warnings.filter(({ fix }) => fix);
  assert.deepEqual(
    edits.map(({ rule }) => rule),
    ['color-hex-length'],
  );
  assert.equal(applySuggestedEdits(input, edits), await readFixture(scenario, 'expected'));
});

test('disableFix suppresses the suggested edit', async () => {
  const input = await readFixture('autofix-shortens-hex-color');
  const { warnings } = await lint(input, hexLengthFixDisabled, { computeEditInfo: true });
  assert.equal(warnings.length, 1);
  assert.equal(warnings[0]?.rule, 'color-hex-length');
  assert.ok(!warnings[0].fix);
});

for (const { behavior, scenario, rules, read } of escapedLiteralFixtures) {
  test(`the suggested edit ${behavior}`, async () => {
    const input = await read(scenario);
    const { warnings } = await lint(input, rules, { computeEditInfo: true });
    assert.deepEqual(
      warnings.map(({ rule }) => rule),
      Object.keys(rules),
    );
    assert.equal(applySuggestedEdits(input, warnings), await read(scenario, 'expected'));
  });
}

for (const { condition, scenario, positions, read, syntax } of hexColorFixtures) {
  test(`suggested edits shorten hex colors ${condition}`, async () => {
    const input = await read(scenario);
    const { warnings } = await lint(input, shortHex, {
      customSyntax: syntax,
      computeEditInfo: true,
    });
    assert.deepEqual(
      warnings.map(({ rule }) => rule),
      positions.map(() => 'color-hex-length'),
    );
    assert.equal(applySuggestedEdits(input, warnings), await read(scenario, 'expected'));
  });
}

test('Prettier edits reproduce the complete fixed component from the original SCSS', async (context) => {
  const lintPrettier = await createPrettierLint(context);
  const scenario = 'autofix-formats-inline-scss';
  const input = await readFixture(scenario);
  const { warnings } = await lintPrettier(input, { syntax: 'scss', computeEditInfo: true });
  const edits = warnings.filter(({ fix }) => fix);
  assert.deepEqual(
    edits.map(({ fix }) => {
      assert.ok(fix);
      return input.slice(...fix.range);
    }),
    ['$gap:1px;a{gap:$gap}', 'c{content:"\\`"}'],
  );
  assert.equal(applySuggestedEdits(input, edits), await readFixture(scenario, 'expected'));
});

test('the Prettier edit expands escaped blank lines between selectors and before @media', async (context) => {
  const lintPrettier = await createPrettierLint(context);
  const scenario = 'formats-escaped-blank-lines';
  const input = await readFixture(scenario);
  const { warnings } = await lintPrettier(input, {
    computeEditInfo: true,
    rules: blankLineBeforeAtRule,
  });
  assert.deepEqual(
    warnings.map(({ rule }) => rule),
    ['angular-inline-styles/prettier'],
  );
  assert.equal(applySuggestedEdits(input, warnings), await readFixture(scenario, 'expected'));
});

test('two formatting diagnostics in a template share one editor edit', async (context) => {
  const lintPrettier = await createPrettierLint(context);
  const input = component('`\n    a {\n      color:red;\n      margin:0;\n    }\n  `');
  const { warnings } = await lintPrettier(input, { computeEditInfo: true });
  assert.deepEqual(
    warnings.map(({ line, column }) => [line, column]),
    [
      [8, 13],
      [9, 14],
    ],
  );
  const edits = warnings.filter(({ fix }) => fix);
  assert.equal(edits.length, 1);
  assert.equal(
    applySuggestedEdits(input, edits),
    component('`\n    a {\n      color: red;\n      margin: 0;\n    }\n  `'),
  );
});

test('a color edit prevents overlapping formatting edits only in its own template', async (context) => {
  const lintPrettier = await createPrettierLint(context);
  const input = component('[`a{color:#ffffff}`, `b{color:red}`]');
  const { warnings } = await lintPrettier(input, { computeEditInfo: true, rules: shortHex });
  const edits = warnings.filter(({ fix }) => fix);
  assert.deepEqual(
    edits.map(({ rule }) => rule),
    ['color-hex-length', 'angular-inline-styles/prettier'],
  );
  assert.ok(warnings.some(({ rule, fix }) => rule === 'angular-inline-styles/prettier' && !fix));
  assert.equal(
    applySuggestedEdits(input, edits),
    component('[`a{color:#fff}`, `\n      b {\n        color: red;\n      }\n    `]'),
  );
});
