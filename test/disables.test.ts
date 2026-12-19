import assert from 'node:assert/strict';
import test from 'node:test';
import stylelint from 'stylelint';

import { angularInlineStyles } from '../src/config.ts';
import { ruleName } from '../src/prettier.ts';
import { component } from './utils/component.ts';
import { applySuggestedEdits } from './utils/edits.ts';
import { readFixture } from './utils/fixtures.ts';
import { createPrettierLint, fixtureRules, lint, shortHex } from './utils/stylelint.ts';

test('ignoreDisables reports suppressed colors at their TypeScript positions', async () => {
  const code = await readFixture('reports-invalid-disable-comments');
  const {
    results: [result],
  } = await stylelint.lint({
    code,
    codeFilename: 'example.ts',
    config: {
      ignoreDisables: true,
      overrides: [angularInlineStyles()],
      rules: { 'color-hex-length': 'short' },
    },
  });
  assert.ok(result);
  assert.deepEqual(
    result.warnings.map(({ rule, line, column }) => [rule, line, column]),
    [
      ['color-hex-length', 9, 14],
      ['color-hex-length', 15, 21],
      ['color-hex-length', 17, 22],
    ],
  );
});

test('reportDisables points to comments that disable the configured rule', async () => {
  const code = await readFixture('reports-invalid-disable-comments');
  const { warnings } = await lint(code, {
    'color-hex-length': ['short', { reportDisables: true }],
  });
  assert.deepEqual(
    warnings.map(({ rule, line, column }) => [rule, line, column]),
    [
      ['reportDisables', 8, 7],
      ['reportDisables', 10, 7],
      ['reportDisables', 14, 7],
      ['reportDisables', 16, 7],
    ],
  );
});

for (const syntax of ['css', 'scss', 'less'] as const) {
  test(`${syntax} reports only violations left enabled by inline Stylelint directives`, async () => {
    const scenario = 'autofix-respects-stylelint-directives';
    const code = await readFixture(scenario);
    const config = {
      overrides: [angularInlineStyles({ syntax })],
      rules: fixtureRules,
    };
    const options = { code, codeFilename: 'component.ts', config };
    const diagnostics = await stylelint.lint(options);
    const [result] = diagnostics.results;
    assert.ok(result);
    const warnings = [...result.warnings]
      .sort((left, right) => left.line - right.line)
      .map(({ line, rule }) => [line, rule]);
    assert.deepEqual(warnings, [
      [11, 'color-hex-length'],
      [13, 'declaration-no-important'],
      [14, 'color-hex-length'],
    ]);
  });

  test(`${syntax} locates needless, invalid-scope, descriptionless and unscoped disables`, async () => {
    const code = await readFixture('reports-invalid-disable-comments');
    const options = { code, codeFilename: 'example.ts' };
    const config = {
      overrides: [angularInlineStyles({ syntax })],
      rules: { 'color-hex-length': 'short' },
    };
    const baseline = await stylelint.lint({ ...options, config });
    assert.deepEqual(baseline.results[0]?.warnings, []);

    const report = await stylelint.lint({
      ...options,
      config: {
        ...config,
        reportNeedlessDisables: true,
        reportInvalidScopeDisables: true,
        reportDescriptionlessDisables: true,
        reportUnscopedDisables: true,
      },
    });
    const [result] = report.results;
    assert.ok(result);
    const warnings = [...result.warnings]
      .sort((left, right) => left.line - right.line || left.rule.localeCompare(right.rule))
      .map(({ rule, line, column }) => [line, column, rule]);
    assert.deepEqual(warnings, [
      [10, 7, '--report-needless-disables'],
      [12, 7, '--report-invalid-scope-disables'],
      [12, 7, '--report-needless-disables'],
      [14, 7, '--report-descriptionless-disables'],
      [16, 7, '--report-unscoped-disables'],
    ]);
  });
}

test('a disabled line blocks whole-template edits while enabled diagnostics remain visible', async (context) => {
  const lintPrettier = await createPrettierLint(context);
  const input = component(
    '`a{color:red}\n/* stylelint-disable-next-line angular-inline-styles/prettier */\nb{color:blue}`',
  );
  const { warnings } = await lintPrettier(input, { computeEditInfo: true });
  assert.ok(warnings.some(({ line }) => line === 6));
  assert.ok(warnings.every(({ line, fix }) => line !== 8 && !fix));
  assert.equal((await lintPrettier(input, { fix: true })).code, input);
});

for (const [directive, style] of [
  ['disable-next-line', '/* stylelint-disable-next-line color-hex-length */\na{color:#ffffff}'],
  ['disable-line', 'a{color:#ffffff} /* stylelint-disable-line color-hex-length */'],
  ['a trailing disable', 'a{color:#ffffff} /* stylelint-disable color-hex-length */'],
  [
    'a leading enable',
    '/* stylelint-disable color-hex-length */\n/* stylelint-enable color-hex-length */ a{color:#ffffff}',
  ],
]) {
  test(`formatting preserves the scope of ${directive} for other rules`, async (context) => {
    const lintPrettier = await createPrettierLint(context);
    const input = component(`\`${style}\``);
    const { warnings } = await lintPrettier(input, { computeEditInfo: true, rules: shortHex });
    assert.ok(warnings.length);
    assert.ok(warnings.every(({ rule, fix }) => rule === ruleName && !fix));
    assert.equal((await lintPrettier(input, { fix: true, rules: shortHex })).code, input);
  });
}

test('a disable on the opening line does not hide a formatter error on the next line', async (context) => {
  const lintPrettier = await createPrettierLint(context);
  const input = component(
    '`/* stylelint-disable-line angular-inline-styles/prettier */\n  a{color:foo);}`',
  );
  const { warnings } = await lintPrettier(input, { computeEditInfo: true });
  assert.equal(warnings.length, 1);
  assert.match(warnings[0]?.text ?? '', /Unbalanced parenthesis/u);
  assert.deepEqual([warnings[0]?.line, warnings[0]?.column], [7, 3]);
  assert.ok(!warnings[0]?.fix);
});

test('a disabled invalid style does not produce a formatter error on the preceding line', async (context) => {
  const lintPrettier = await createPrettierLint(context);
  const input = component(
    '`\n/* stylelint-disable-next-line angular-inline-styles/prettier */\na{color:foo);}`',
  );
  assert.deepEqual(await lintPrettier(input, { fix: true }), { code: input, warnings: [] });
});

test('a protected declaration does not block formatting a different template', async (context) => {
  const lintPrettier = await createPrettierLint(context);
  const input = component(
    '[`/* stylelint-disable-next-line color-hex-length */\na{color:#ffffff}`,\n`b{color:red}`]',
  );
  const expected = input.replace('b{color:red}', '\n      b {\n        color: red;\n      }\n    ');
  const { warnings } = await lintPrettier(input, { computeEditInfo: true, rules: shortHex });
  const edits = warnings.filter(({ fix }) => fix);
  assert.equal(edits.length, 1);
  assert.equal(applySuggestedEdits(input, edits), expected);
  assert.equal((await lintPrettier(input, { fix: true, rules: shortHex })).code, expected);
});

for (const scope of ['', ' angular-inline-styles/prettier']) {
  test(`a stylelint-disable${scope} block keeps only enabled formatting diagnostics`, async (context) => {
    const lintPrettier = await createPrettierLint(context);
    const input = component(
      `\`a{color:red}\n/* stylelint-disable${scope} */\nb{color:blue}\n/* stylelint-enable${scope} */\nc{color:green}\``,
    );
    const options = { computeEditInfo: true };
    const { warnings } = await lintPrettier(input, options);
    assert.deepEqual(
      warnings.map(({ line }) => line),
      [6, 10],
    );
    assert.ok(warnings.every(({ fix }) => !fix));
    assert.equal((await lintPrettier(input, { fix: true })).code, input);
  });
}

for (const [description, body] of [
  [
    'before',
    'a { color: red; }\n/* stylelint-disable-next-line angular-inline-styles/prettier */\nb{color:foo);}',
  ],
  [
    'after',
    '/* stylelint-disable-next-line angular-inline-styles/prettier */\nb{color:foo);}\na { color: red; }',
  ],
  [
    'around',
    'a {\n/* stylelint-disable-next-line angular-inline-styles/prettier */\ncolor:foo);\n}',
  ],
]) {
  test(`a disabled parser failure does not flag valid CSS ${description} it`, async (context) => {
    const lintPrettier = await createPrettierLint(context);
    const input = component(`\`${body}\``);
    assert.deepEqual((await lintPrettier(input)).warnings, []);
    assert.deepEqual(await lintPrettier(input, { fix: true }), { code: input, warnings: [] });
  });
}

test('an active parser failure remains visible alongside a disabled declaration', async (context) => {
  const lintPrettier = await createPrettierLint(context);
  const input = component(
    '`/* stylelint-disable-next-line angular-inline-styles/prettier */\na{color:red}\nb{color:foo);}`',
  );
  const { warnings } = await lintPrettier(input);
  assert.equal(warnings.length, 1);
  assert.equal(warnings[0]?.line, 8);
  assert.match(warnings[0]?.text ?? '', /Unbalanced parenthesis/u);
});
