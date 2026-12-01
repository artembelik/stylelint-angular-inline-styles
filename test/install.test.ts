import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import project from '../package.json' with { type: 'json' };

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
import css from 'stylelint-angular-inline-styles';
import scss from 'stylelint-angular-inline-styles/scss';
import less from 'stylelint-angular-inline-styles/less';
import { angularInlineStyles } from 'stylelint-angular-inline-styles/config';
`;

const checkPackageTypes = async (cwd: string) => {
  const entries = ['', '/scss', '/less'];
  const consumers = [];
  for (const entry of entries) {
    const file = `consumer${entry.replace('/', '-')}-syntax.mts`;
    await writeFile(
      join(cwd, file),
      `import syntax from 'stylelint-angular-inline-styles${entry}';
export const config = { customSyntax: syntax };
export const language = syntax.language;
`,
    );
    consumers.push(file);
  }
  await writeFile(
    join(cwd, 'consumer.mts'),
    `${syntaxImports}
import type { Config } from 'stylelint';
import type { AngularSyntax, StylesheetLanguage } from 'stylelint-angular-inline-styles/config';
export const syntax = angularInlineStyles().customSyntax satisfies AngularSyntax;
export const language = syntax.language satisfies StylesheetLanguage;
export default {
  overrides: [
    angularInlineStyles({ files: ['**/*.ts'], syntax: 'scss' }),
    ...[css, scss, less].map(customSyntax => ({ files: '**/*.ts', customSyntax })),
  ],
} satisfies Config;
// @ts-expect-error Only CSS, SCSS and Less are supported.
angularInlineStyles({ syntax: 'stylus' });
`,
  );
  // Compile the syntax-only consumers without an explicit /config import in the program.
  for (const files of [consumers, ['consumer.mts']]) {
    execFileSync(
      process.execPath,
      [
        'node_modules/typescript/bin/tsc',
        '--strict',
        '--declaration',
        '--emitDeclarationOnly',
        '--module',
        'NodeNext',
        '--target',
        'ES2022',
        ...files,
      ],
      { cwd, stdio: 'inherit' },
    );
  }
};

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
      execFileSync(
        'npm',
        ['install', '--no-audit', '--no-fund', archive, `stylelint@^${major}`, '@types/node@20'],
        {
          cwd,
        },
      );
      const packageDir = join(cwd, 'node_modules/stylelint-angular-inline-styles');
      const manifest = JSON.parse(await readFile(join(packageDir, 'package.json'), 'utf8'));
      assert.notEqual(manifest.private, true);
      assert.equal(manifest.engines.node, '>=20.19.0');
      assert.notEqual(manifest.engines.node, project.engines.node);
      for (const file of ['README.md', 'LICENSE', 'CHANGELOG.md']) {
        const installed = join(packageDir, file);
        assert.deepEqual(await readFile(installed), await readFile(file), file);
      }
      execFileSync(process.execPath, ['--input-type=module', '--eval', syntaxImports], { cwd });
      await checkPackageTypes(cwd);
      const lint = (args: string[], expectedStatus: number) => {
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
        const [, componentLine] = component.split('\n');
        assert.ok(componentLine);
        assert.deepEqual([line, column], [2, componentLine.indexOf('Times New Roman') + 1], name);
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
