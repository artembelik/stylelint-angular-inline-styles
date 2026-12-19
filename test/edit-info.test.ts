import type { Warning } from 'stylelint';

import assert from 'node:assert/strict';
import test from 'node:test';

import { component } from './utils/component.ts';
import { escapedLiteralFixtures, readFixture, recoveredStyleFixtures } from './utils/fixtures.ts';
import {
  fixtureRules,
  hexLengthFixDisabled,
  lint,
  lintPrettier,
  shortHex,
} from './utils/stylelint.ts';

const applySuggestedEdits = (input: string, warnings: Warning[]) => {
  let edited = input;
  for (const { fix } of [...warnings].reverse()) {
    assert.ok(fix);
    const [start, end] = fix.range;
    edited = edited.slice(0, start) + fix.text + edited.slice(end);
  }
  return edited;
};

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

for (const { condition, scenario, positions, read = readFixture } of recoveredStyleFixtures) {
  test(`suggested edits shorten hex colors ${condition}`, async () => {
    const input = await read(scenario);
    const { warnings } = await lint(input, shortHex, { computeEditInfo: true });
    assert.equal(warnings.length, positions.length);
    assert.equal(applySuggestedEdits(input, warnings), await read(scenario, 'expected'));
  });
}

test('Prettier edits reproduce the complete fixed component from the original SCSS', async () => {
  const scenario = 'autofix-formats-inline-scss';
  const input = await readFixture(scenario);
  const { warnings } = await lintPrettier(input, { syntax: 'scss', computeEditInfo: true });
  assert.equal(applySuggestedEdits(input, warnings), await readFixture(scenario, 'expected'));
});

test('two formatting diagnostics in a template share one editor edit', async () => {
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

test('a color edit prevents overlapping formatting edits only in its own template', async () => {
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
