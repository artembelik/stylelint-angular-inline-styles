import { angularInlineStyles } from '../src/config.js';
import assert from 'node:assert/strict';
import stylelint from 'stylelint';
import test from 'node:test';

const css = `a {
  /* stylelint-disable */
  color: #aaaaaa !important;
  /* stylelint-enable */
  outline-color: #bbbbbb;
  /* stylelint-disable-next-line color-hex-length */
  color: #cccccc !important;
  border-color: #dddddd;
}`;

const stylus = `a
  /* stylelint-disable */
  color #aaaaaa !important
  /* stylelint-enable */
  outline-color #bbbbbb
  /* stylelint-disable-next-line color-hex-length */
  color #cccccc !important
  border-color #dddddd`;

for (const [syntax, styles] of Object.entries({ css, scss: css, less: css, stylus })) {
  test(`${syntax} respects disable, enable and disable-next-line inside component styles`, async () => {
    const code = [
      "import { Component } from '@angular/core';",
      '@Component({ styles: `',
      styles,
      '` })',
      'export class Example {}',
    ].join('\n');
    const config = {
      overrides: [angularInlineStyles({ syntax })],
      rules: { 'color-hex-length': 'short', 'declaration-no-important': true },
    };
    const options = { code, codeFilename: 'component.ts', config };
    const diagnostics = await stylelint.lint(options);
    const warnings = [...diagnostics.results[0].warnings]
      .sort((left, right) => left.line - right.line)
      .map(({ line, rule }) => [line, rule]);
    assert.deepEqual(warnings, [
      [7, 'color-hex-length'],
      [9, 'declaration-no-important'],
      [10, 'color-hex-length'],
    ]);
    const expected = code.replace('#bbbbbb', '#bbb').replace('#dddddd', '#ddd');
    assert.equal((await stylelint.lint({ ...options, fix: true })).code, expected);
  });
}
