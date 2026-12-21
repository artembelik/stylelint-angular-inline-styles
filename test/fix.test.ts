import assert from 'node:assert/strict';
import test from 'node:test';
import ts from 'typescript';

import { styleLiterals } from '../src/components.ts';
import { angularInlineStyles } from '../src/config.ts';
import { component, componentWithMedia } from './utils/component.ts';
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
  test(`autofix leaves the component unchanged (${subject})`, async () => {
    const input = await readFixture(scenario);
    assert.equal((await lint(input, shortHex, { fix: true })).code, input);
  });
}

for (const { position, scenario } of unclosedBlockFixtures) {
  test(`autofix leaves both styles unchanged when the ${position} CSS block is unclosed`, async () => {
    const input = await readFixture(scenario);
    const { code } = await lint(input, shortHex, { fix: true });
    assert.equal(code ?? input, input);
  });
}

for (const { condition, scenario, read, syntax } of hexColorFixtures) {
  test(`autofix shortens hex colors ${condition}`, async () => {
    const input = await read(scenario);
    const expected = await read(scenario, 'expected');
    const options = { customSyntax: syntax, fix: true };
    const fixed = await lint(input, shortHex, options);
    assert.equal(fixed.code, expected);
    assert.equal((await lint(fixed.code, shortHex, options)).code, expected);
  });
}

for (const { behavior, scenario, rules: configRules, read } of escapedLiteralFixtures) {
  test(`autofix ${behavior}`, async () => {
    const input = await read(scenario);
    const { code } = await lint(input, configRules, { fix: true });
    assert.equal(code, await read(scenario, 'expected'));
    assert.deepEqual(
      ts.transpileModule(code, { fileName: 'example.ts', reportDiagnostics: true }).diagnostics,
      [],
    );
  });
}

for (const [description, quote, blankLine] of [
  ['single-quoted string', "'", '\\n\\n'],
  ['double-quoted string', '"', '\\n\\n'],
  ['template literal', '`', '\n\n'],
] as const) {
  test(`autofix inserts a blank line before @media in a ${description}`, async () => {
    const { code } = await lint(componentWithMedia(quote), blankLineBeforeAtRule, { fix: true });
    assert.equal(code, componentWithMedia(quote, blankLine));
    assert.deepEqual(
      [...styleLiterals(code)].map(({ value }) => value),
      ['a { color: red; }\n\nb { color: blue; }\n\n@media print { p { color: black; } }'],
    );
    assert.deepEqual((await lint(code, blankLineBeforeAtRule)).warnings, []);
  });
}

test('Prettier expands escaped blank lines between selectors and before @media', async (context) => {
  const lintPrettier = await createPrettierLint(context);
  const scenario = 'formats-escaped-blank-lines';
  const expected = await readFixture(scenario, 'expected');
  const options = { fix: true, rules: blankLineBeforeAtRule };
  const { code } = await lintPrettier(await readFixture(scenario), options);
  assert.equal(code, expected);
  assert.deepEqual(await lintPrettier(code, options), { code: expected, warnings: [] });
});

test('Prettier keeps the blank line Stylelint inserts before @media', async (context) => {
  const lintPrettier = await createPrettierLint(context);
  const { code } = await lintPrettier(componentWithMedia('`'), {
    fix: true,
    rules: blankLineBeforeAtRule,
  });
  assert.equal(code, await readFixture('formats-escaped-blank-lines', 'expected'));
});

for (const syntax of ['css', 'scss', 'less'] as const) {
  test(`${syntax} autofix respects Stylelint disable directives`, async () => {
    const scenario = 'autofix-respects-stylelint-directives';
    const input = await readFixture(scenario);
    const { customSyntax } = angularInlineStyles({ syntax });
    const { code } = await lint(input, fixtureRules, { customSyntax, fix: true });
    assert.equal(code, await readFixture(scenario, 'expected'));
  });
}

test('disableFix preserves the input', async () => {
  const input = await readFixture('autofix-shortens-hex-color');
  const fixed = await lint(input, hexLengthFixDisabled, { fix: true });
  assert.equal(fixed.code, input);
});

test('autofix shortens the color only inside styles', async () => {
  const scenario = 'autofix-shortens-hex-color';
  const input = await readFixture(scenario);
  const expected = await readFixture(scenario, 'expected');
  const fixed = await lint(input, fixtureRules, { fix: true });
  assert.equal(fixed.code, expected);
  assert.equal((await lint(fixed.code, fixtureRules, { fix: true })).code, expected);
});

test('autofix leaves valid inline styles unchanged', async () => {
  const valid = await readFixture('validation-accepts-valid-styles');
  assert.equal((await lint(valid, fixtureRules, { fix: true })).code, valid);
});

test('autofix preserves a long hex color when color-hex-length is disabled', async () => {
  const input = await readFixture('autofix-shortens-hex-color');
  assert.equal((await lint(input, { 'color-hex-length': null }, { fix: true })).code, input);
});

for (const [description, source] of [
  ['a TypeScript file without an Angular component', 'export const styles = "#ffffff";'],
  ['a component with an empty styles array', component('[]')],
  ['a valid component with a leading file BOM', `\uFEFF${component('`a { color: red; }`')}`],
] as const) {
  test(`autofix preserves ${description}`, async () => {
    assert.equal((await lint(source, shortHex, { fix: true })).code, source);
  });
}

test('Prettier formats SCSS templates once and preserves delimiters and surrounding TypeScript', async (context) => {
  const lintPrettier = await createPrettierLint(context);
  const scenario = 'autofix-formats-inline-scss';
  const expected = await readFixture(scenario, 'expected');
  const options = { fix: true, syntax: 'scss' } as const;
  const { code } = await lintPrettier(await readFixture(scenario), options);
  assert.equal(code, expected);
  assert.deepEqual(await lintPrettier(code, options), { code: expected, warnings: [] });
});

test('formatting preserves a next-line directive targeting the following template', async (context) => {
  const lintPrettier = await createPrettierLint(context);
  const input = component(
    '[`/* stylelint-disable-next-line color-hex-length */`,\n`a{color:#ffffff}`]',
  );
  assert.equal((await lintPrettier(input, { fix: true, rules: shortHex })).code, input);
});
