import type { TestContext } from 'node:test';

import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import stylelint from 'stylelint';

import { angularInlineStyles, type StylesheetLanguage } from '../../src/config.ts';
import css from '../../src/css.ts';
import { createWorkspace } from './workspace.ts';

export const shortHex = { 'color-hex-length': 'short' };
export const blankLineBeforeAtRule = { 'at-rule-empty-line-before': 'always' };
export const fixtureRules = { ...shortHex, 'declaration-no-important': true };
export const hexLengthFixDisabled = { 'color-hex-length': ['short', { disableFix: true }] };

export type LintMode = Pick<stylelint.LinterOptions, 'computeEditInfo' | 'fix'>;

const run = async (
  code: string,
  config: stylelint.Config,
  options: LintMode & { codeFilename?: string },
) => {
  const report = await stylelint.lint({ code, codeFilename: 'example.ts', config, ...options });
  const [result] = report.results;
  assert.ok(result);
  return { code: report.code, warnings: result.warnings };
};

export const lint = (
  code: string,
  rules: NonNullable<stylelint.Config['rules']>,
  { customSyntax = css, ...options }: LintMode & Pick<stylelint.LinterOptions, 'customSyntax'> = {},
) => run(code, { customSyntax, rules }, options);

export const createPrettierLint = async (context: TestContext) => {
  const cwd = await createWorkspace(context);
  const filename = join(cwd, 'example.ts');
  await writeFile(join(cwd, '.prettierrc.json'), JSON.stringify({ singleQuote: true }));
  return (
    code: string,
    {
      rules = {},
      syntax = 'css',
      ...options
    }: LintMode & {
      rules?: stylelint.Config['rules'];
      syntax?: StylesheetLanguage;
    } = {},
  ) =>
    run(
      code,
      { overrides: [angularInlineStyles({ prettier: true, syntax })], rules },
      { ...options, codeFilename: filename },
    );
};
