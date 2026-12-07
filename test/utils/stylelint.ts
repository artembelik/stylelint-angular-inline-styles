import assert from 'node:assert/strict';
import stylelint from 'stylelint';

import css from '../../src/css.ts';

export const shortHex = { 'color-hex-length': 'short' };
export const fixtureRules = { ...shortHex, 'declaration-no-important': true };
export const hexLengthFixDisabled = { 'color-hex-length': ['short', { disableFix: true }] };

type LintOptions = Pick<stylelint.LinterOptions, 'computeEditInfo' | 'customSyntax' | 'fix'>;

export const lint = async (
  code: string,
  rules: NonNullable<stylelint.Config['rules']>,
  { customSyntax = css, ...options }: LintOptions = {},
) => {
  const report = await stylelint.lint({
    code,
    codeFilename: 'example.ts',
    config: { customSyntax, rules },
    ...options,
  });
  const [result] = report.results;
  assert.ok(result);
  return { code: report.code, warnings: result.warnings };
};
