import { execFileSync, spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import test from 'node:test';
import { tmpdir } from 'node:os';

const component = `import { Component } from '@angular/core';
@Component({ styles: ["$selector: a; #{$selector} { font-family: Times New Roman; }"] })
export class Example {}
`;
const expected = component.replace('Times New Roman', String.raw`\"Times New Roman\"`);
const overrides = {
  angularInlineStyles: "angularInlineStyles({ files: ['src/**/*.ts'], syntax: 'scss' })",
  customSyntax: "{ files: ['src/**/*.ts'], customSyntax: 'stylelint-angular-inline-styles/scss' }",
};

const syntaxImports = `
import 'stylelint-angular-inline-styles';
import 'stylelint-angular-inline-styles/scss';
import 'stylelint-angular-inline-styles/less';
import 'stylelint-angular-inline-styles/stylus';
`;

test('install the packed distribution in a consumer project', async (context) => {
  const workspace = await mkdtemp(join(tmpdir(), 'angular-inline-styles-'));
  context.after(() => rm(workspace, { recursive: true, force: true }));
  execFileSync('npm', ['run', 'build']);
  const packed = execFileSync(
    'npm',
    ['pack', './dist', '--json', '--pack-destination', workspace],
    {
      encoding: 'utf8',
    },
  );
  const [{ filename }] = JSON.parse(packed);
  const archive = join(workspace, filename);

  for (const major of [17, 18]) {
    await context.test(`Stylelint ${major}`, async () => {
      const cwd = join(workspace, `stylelint-${major}`);
      const source = join(cwd, 'src/example.ts');
      await mkdir(join(cwd, 'src'), { recursive: true });
      await writeFile(join(cwd, 'package.json'), '{"private":true}\n');
      execFileSync('npm', ['install', '--no-audit', '--no-fund', archive, `stylelint@^${major}`], {
        cwd,
      });
      const packageDir = join(cwd, 'node_modules/stylelint-angular-inline-styles');
      const manifest = JSON.parse(await readFile(join(packageDir, 'package.json'), 'utf8'));
      assert.notEqual(manifest.private, true);
      for (const file of ['README.md', 'LICENSE', 'CHANGELOG.md']) {
        const installed = join(packageDir, file);
        assert.deepEqual(await readFile(installed), await readFile(file), file);
      }
      execFileSync(process.execPath, ['--input-type=module', '--eval', syntaxImports], { cwd });
      const lint = (args, expectedStatus) => {
        const result = spawnSync(
          process.execPath,
          ['node_modules/stylelint/bin/stylelint.mjs', 'src/example.ts', ...args],
          { cwd, encoding: 'utf8' },
        );
        const output = result.stdout + result.stderr;
        assert.equal(result.status, expectedStatus, output);
        return output;
      };
      for (const [name, override] of Object.entries(overrides)) {
        const config = `import { angularInlineStyles } from 'stylelint-angular-inline-styles/config';
export default {
  overrides: [${override}],
  rules: { 'font-family-name-quotes': 'always-where-recommended' },
};`;
        await writeFile(join(cwd, 'stylelint.config.mjs'), config);
        await writeFile(source, component);
        const [{ warnings }] = JSON.parse(lint(['--compute-edit-info', '--formatter', 'json'], 2));
        assert.equal(warnings.length, 1, name);
        const [{ line, column, rule, fix }] = warnings;
        assert.equal(rule, 'font-family-name-quotes', name);
        assert.deepEqual(
          [line, column],
          [2, component.split('\n')[1].indexOf('Times New Roman') + 1],
          name,
        );
        assert.ok(fix, name);
        const [start, end] = fix.range;
        assert.equal(component.slice(0, start) + fix.text + component.slice(end), expected, name);
        lint(['--fix'], 0);
        assert.equal(await readFile(source, 'utf8'), expected, name);
        lint([], 0);
      }
    });
  }
});
