import assert from 'node:assert/strict';
import stylelint from 'stylelint';

import { angularInlineStyles, type StylesheetLanguage } from '../../src/config.ts';
import css from '../../src/css.ts';

export const shortHex = { 'color-hex-length': 'short' };
export const fixtureRules = { ...shortHex, 'declaration-no-important': true };
export const hexLengthFixDisabled = { 'color-hex-length': ['short', { disableFix: true }] };

type LintOptions = Pick<stylelint.LinterOptions, 'computeEditInfo' | 'customSyntax' | 'fix'>;

const run = async (code: string, config: stylelint.Config, options: LintOptions) => {
  const report = await stylelint.lint({ code, codeFilename: 'example.ts', config, ...options });
  const [result] = report.results;
  assert.ok(result);
  return { code: report.code, warnings: result.warnings };
};

export const lint = (
  code: string,
  rules: NonNullable<stylelint.Config['rules']>,
  { customSyntax = css, ...options }: LintOptions = {},
) => run(code, { customSyntax, rules }, options);

export const lintPrettier = (
  code: string,
  {
    rules = {},
    syntax = 'css',
    ...options
  }: Omit<LintOptions, 'customSyntax'> & {
    rules?: stylelint.Config['rules'];
    syntax?: StylesheetLanguage;
  } = {},
) => run(code, { overrides: [angularInlineStyles({ prettier: true, syntax })], rules }, options);
