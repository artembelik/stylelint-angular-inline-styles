import assert from 'node:assert/strict';
import test from 'node:test';
import stylelint from 'stylelint';

import { angularInlineStyles } from '../src/config.ts';
import { readFixture } from './utils/fixtures.ts';
import { fixtureRules, lint } from './utils/stylelint.ts';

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
