import { basename, join } from 'node:path';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { tmpdir } from 'node:os';
import ts from 'typescript';

const stylelintProblemExitCode = 2;
const require = createRequire(import.meta.url);
const cli = fileURLToPath(new URL('../node_modules/stylelint/bin/stylelint.mjs', import.meta.url));

test('Stylelint CLI lints and fixes CSS, SCSS, Less and Stylus both inline and in standalone files', async (context) => {
  const cwd = await mkdtemp(join(tmpdir(), 'stylelint-dialects-'));
  context.after(() => rm(cwd, { recursive: true, force: true }));
  const sheets = {
    css: 'img { color: #ffffff; }',
    scss: '$gap: 1px;\nimg { gap: $gap; color: #ffffff; }',
    less: '@gap: 1px;\n// Less comment\nimg { gap: @gap; color: #ffffff; }',
    stylus: 'gap = 1px\nimg\n  gap gap\n  color #ffffff',
  };
  const external = [
    { files: ['*.scss'], customSyntax: require.resolve('postcss-scss') },
    { files: ['*.less'], customSyntax: require.resolve('postcss-less') },
    { files: ['*.styl'], customSyntax: require.resolve('postcss-styl') },
  ];
  // Exercise the consumer's ESM config: syntax objects contain functions.
  const configUrl = new URL('../src/config.js', import.meta.url).href;
  await writeFile(
    join(cwd, 'stylelint.config.mjs'),
    `
    import { angularInlineStyles } from ${JSON.stringify(configUrl)};
    const embedded = ${JSON.stringify(Object.keys(sheets))}.map(syntax => angularInlineStyles({ files: ['*.' + syntax + '.ts'], syntax }));
    export default { overrides: [...embedded, ...${JSON.stringify(external)}], rules: { 'color-hex-length': 'short' } };
  `,
  );
  const files = {
    'external.css': sheets.css,
    'external.scss': sheets.scss,
    'external.less': sheets.less,
    'external.styl': sheets.stylus,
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

  const run = (args, status) => {
    const result = spawnSync(process.execPath, [cli, ...args, ...Object.keys(files)], {
      cwd,
      encoding: 'utf8',
    });
    assert.equal(result.status, status, result.stderr + result.stdout);
    return result;
  };
  const result = run(['--formatter', 'json'], stylelintProblemExitCode);
  const reports = JSON.parse(result.stdout.trim() || result.stderr.trim());
  assert.equal(reports.length, Object.keys(files).length);
  for (const [name, source] of Object.entries(files)) {
    const { warnings } = reports.find((report) => basename(report.source) === name);
    assert.equal(warnings.length, 1, name);
    assert.equal(warnings[0].rule, 'color-hex-length', name);
    if (name.endsWith('.ts')) {
      const lines = source.slice(0, source.lastIndexOf('#ffffff')).split('\n');
      assert.deepEqual(
        [warnings[0].line, warnings[0].column],
        [lines.length, lines.at(-1).length + 1],
        name,
      );
    }
  }
  const edits = run(['--compute-edit-info', '--formatter', 'json'], stylelintProblemExitCode);
  for (const report of JSON.parse(edits.stdout.trim() || edits.stderr.trim())) {
    const name = basename(report.source);
    if (name.endsWith('.ts')) {
      const [{ fix }] = report.warnings;
      assert.ok(fix, name);
      const source = files[name];
      const edited = source.slice(0, fix.range[0]) + fix.text + source.slice(fix.range[1]);
      assert.equal(
        edited,
        source.replace(/(?<property>color:? )#ffffff/u, '$<property>#fff'),
        name,
      );
      assert.deepEqual(
        ts.transpileModule(edited, { fileName: name, reportDiagnostics: true }).diagnostics,
        [],
      );
    }
  }
  for (let pass = 0; pass < 2; pass += 1) {
    run(['--fix'], 0);
    for (const [name, source] of Object.entries(files)) {
      const expected = source.replace(/(?<property>color:? )#ffffff/u, '$<property>#fff');
      assert.equal(await readFile(join(cwd, name), 'utf8'), expected, name);
    }
  }
  run([], 0);
});
