import type { LintResult } from 'stylelint';

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import test from 'node:test';
import ts from 'typescript';

const stylelintProblemExitCode = 2;
const require = createRequire(import.meta.url);
const cli = join(import.meta.dirname, '../node_modules/stylelint/bin/stylelint.mjs');

test('Stylelint CLI lints and fixes CSS, SCSS and Less both inline and in standalone files', async (context) => {
  const cwd = await mkdtemp(join(tmpdir(), 'stylelint-dialects-'));
  context.after(() => rm(cwd, { recursive: true, force: true }));
  const sheets = {
    css: 'img { color: #ffffff; }',
    scss: '$gap: 1px;\nimg { gap: $gap; color: #ffffff; }',
    less: '@gap: 1px;\n// Less comment\nimg { gap: @gap; color: #ffffff; }',
  };
  const external = [
    { files: ['*.scss'], customSyntax: require.resolve('postcss-scss') },
    { files: ['*.less'], customSyntax: require.resolve('postcss-less') },
  ];
  // Exercise the consumer's ESM config: syntax objects contain functions.
  const configUrl = new URL('../src/config.ts', import.meta.url).href;
  await writeFile(
    join(cwd, 'stylelint.config.mjs'),
    `
    import { angularInlineStyles } from ${JSON.stringify(configUrl)};
    const embedded = ${JSON.stringify(Object.keys(sheets))}.map(syntax => angularInlineStyles({ files: ['*.' + syntax + '.ts'], syntax }));
    export default { overrides: [...embedded, ...${JSON.stringify(external)}], rules: { 'color-hex-length': 'short' } };
  `,
  );
  const files: Record<string, string> = {
    'external.css': sheets.css,
    'external.scss': sheets.scss,
    'external.less': sheets.less,
  };
  for (const [syntax, body] of Object.entries(sheets)) {
    files[`component.${syntax}.ts`] = [
      "import {Component} from '@angular/core';",
      `@Component({ template: \`#ffffff\`, styles: [\`${body}\`, \`a {color:red}\`] })`,
      'export class Example {}',
      '',
    ]
      .join('\n')
      .replaceAll('\n', '\r\n');
  }
  for (const [name, source] of Object.entries(files)) {
    await writeFile(join(cwd, name), source);
  }

  const run = (args: string[], status: number) => {
    const result = spawnSync(process.execPath, [cli, ...args, ...Object.keys(files)], {
      cwd,
      encoding: 'utf8',
    });
    assert.equal(result.status, status, result.stderr + result.stdout);
    return result;
  };
  const result = run(['--formatter', 'json'], stylelintProblemExitCode);
  const reports: LintResult[] = JSON.parse(result.stdout.trim() || result.stderr.trim());
  assert.equal(reports.length, Object.keys(files).length);
  for (const [name, source] of Object.entries(files)) {
    const report = reports.find((entry) => entry.source && basename(entry.source) === name);
    assert.ok(report, name);
    const { warnings } = report;
    assert.equal(warnings.length, 1, name);
    const [warning] = warnings;
    assert.ok(warning, name);
    assert.equal(warning.rule, 'color-hex-length', name);
    if (name.endsWith('.ts')) {
      const lines = source.slice(0, source.lastIndexOf('#ffffff')).split('\n');
      const lastLine = lines.at(-1);
      assert.ok(typeof lastLine === 'string');
      assert.deepEqual([warning.line, warning.column], [lines.length, lastLine.length + 1], name);
    }
  }
  const edits = run(['--compute-edit-info', '--formatter', 'json'], stylelintProblemExitCode);
  const editReports: LintResult[] = JSON.parse(edits.stdout.trim() || edits.stderr.trim());
  for (const report of editReports) {
    assert.ok(report.source);
    const name = basename(report.source);
    if (name.endsWith('.ts')) {
      const fix = report.warnings[0]?.fix;
      assert.ok(fix, name);
      const source = files[name];
      assert.ok(typeof source === 'string', name);
      const edited = source.slice(0, fix.range[0]) + fix.text + source.slice(fix.range[1]);
      assert.equal(edited, source.replace('color: #ffffff', 'color: #fff'), name);
      assert.deepEqual(
        ts.transpileModule(edited, { fileName: name, reportDiagnostics: true }).diagnostics,
        [],
      );
    }
  }
  for (let pass = 0; pass < 2; pass += 1) {
    run(['--fix'], 0);
    for (const [name, source] of Object.entries(files)) {
      const expected = source.replace('color: #ffffff', 'color: #fff');
      assert.equal(await readFile(join(cwd, name), 'utf8'), expected, name);
    }
  }
  run([], 0);
});
