import type { LintResult } from 'stylelint';

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import test, { type TestContext } from 'node:test';
import ts from 'typescript';

import { dialectFixtures, readCrlfFixture } from './utils/fixtures.ts';

const stylelintProblemExitCode = 2;
const require = createRequire(import.meta.url);
const cli = join(import.meta.dirname, '../node_modules/stylelint/bin/stylelint.mjs');

const dialectWorkspace = async (context: TestContext) => {
  const cwd = await mkdtemp(join(tmpdir(), 'stylelint-dialects-'));
  context.after(() => rm(cwd, { recursive: true, force: true }));
  const sheets = {
    css: [dialectFixtures.css, 'img { color: #ffffff; }'],
    scss: [dialectFixtures.scss, '$gap: 1px;\nimg { gap: $gap; color: #ffffff; }'],
    less: [dialectFixtures.less, '@gap: 1px;\n// Less comment\nimg { gap: @gap; color: #ffffff; }'],
  } as const;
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
  const files: Record<string, { expected: string; input: string }> = {};
  for (const [syntax, [scenario, sheet]] of Object.entries(sheets)) {
    files[`component.${syntax}.ts`] = {
      input: await readCrlfFixture(scenario),
      expected: await readCrlfFixture(scenario, 'expected'),
    };
    files[`external.${syntax}`] = { input: sheet, expected: sheet.replace('#ffffff', '#fff') };
  }
  for (const [name, { input }] of Object.entries(files)) {
    await writeFile(join(cwd, name), input);
  }

  const run = (args: string[], status: number) => {
    const result = spawnSync(process.execPath, [cli, ...args, ...Object.keys(files)], {
      cwd,
      encoding: 'utf8',
    });
    assert.equal(result.status, status, result.stderr + result.stdout);
    return result;
  };
  return { cwd, files, run };
};

test('CLI reports long hex colors in inline and standalone CSS, SCSS and Less', async (context) => {
  const { files, run } = await dialectWorkspace(context);
  const result = run(['--formatter', 'json'], stylelintProblemExitCode);
  const reports: LintResult[] = JSON.parse(result.stdout.trim() || result.stderr.trim());
  assert.equal(reports.length, Object.keys(files).length);
  for (const [name, { input: source }] of Object.entries(files)) {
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
});

test('CLI suggests hex color edits at TypeScript offsets for inline CSS, SCSS and Less', async (context) => {
  const { files, run } = await dialectWorkspace(context);
  const edits = run(['--compute-edit-info', '--formatter', 'json'], stylelintProblemExitCode);
  const reports: LintResult[] = JSON.parse(edits.stdout.trim() || edits.stderr.trim());
  const components = Object.entries(files).filter(([name]) => name.endsWith('.ts'));
  for (const [name, { input, expected }] of components) {
    const report = reports.find((entry) => entry.source && basename(entry.source) === name);
    const fix = report?.warnings[0]?.fix;
    assert.ok(fix, name);
    const edited = input.slice(0, fix.range[0]) + fix.text + input.slice(fix.range[1]);
    assert.equal(edited, expected, name);
    assert.deepEqual(
      ts.transpileModule(edited, { fileName: name, reportDiagnostics: true }).diagnostics,
      [],
    );
  }
});

test('Stylelint CLI fixes inline and standalone files idempotently for each dialect', async (context) => {
  const { cwd, files, run } = await dialectWorkspace(context);
  for (let pass = 0; pass < 2; pass += 1) {
    run(['--fix'], 0);
    for (const [name, { expected }] of Object.entries(files)) {
      assert.equal(await readFile(join(cwd, name), 'utf8'), expected, name);
    }
  }
  run([], 0);
});
