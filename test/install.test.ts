import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { readFixture } from './utils/fixtures.ts';

const overrides = {
  angularInlineStyles: "angularInlineStyles({ files: ['src/**/*.ts'], syntax: 'scss' })",
  customSyntax: "{ files: ['src/**/*.ts'], customSyntax: 'stylelint-angular-inline-styles/scss' }",
};

const syntaxImports = `
import root from 'stylelint-angular-inline-styles';
import css from 'stylelint-angular-inline-styles/css';
import scss from 'stylelint-angular-inline-styles/scss';
import less from 'stylelint-angular-inline-styles/less';
import { angularInlineStyles } from 'stylelint-angular-inline-styles/config';
`;

const checkPackageTypes = async (cwd: string) => {
  const entries = ['', '/css', '/scss', '/less'];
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
    ...[root, css, scss, less].map(customSyntax => ({ files: '**/*.ts', customSyntax })),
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

const packDistribution = (workspace: string) => {
  execFileSync('npm', ['run', 'build']);
  const packed = execFileSync(
    'npm',
    ['pack', './dist', '--json', '--pack-destination', workspace],
    {
      encoding: 'utf8',
    },
  );
  const [{ filename }] = JSON.parse(packed);
  return join(workspace, filename);
};

test('the packed npm package works in a consumer project', async (context) => {
  const scenario = 'autofix-escapes-font-family-quotes-in-scss';
  const component = await readFixture(scenario);
  const expected = await readFixture(scenario, 'expected');
  const workspace = await mkdtemp(join(tmpdir(), 'angular-inline-styles-'));
  context.after(() => rm(workspace, { recursive: true, force: true }));
  const archive = packDistribution(workspace);

  for (const major of [17, 18]) {
    await context.test(`Stylelint ${major}`, async (version) => {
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
      await version.test(
        'installs the public manifest, README, license and changelog',
        async () => {
          const packageDir = join(cwd, 'node_modules/stylelint-angular-inline-styles');
          const manifest = JSON.parse(await readFile(join(packageDir, 'package.json'), 'utf8'));
          assert.notEqual(manifest.private, true);
          assert.equal(manifest.engines.node, '>=20.19.0');
          for (const file of ['README.md', 'LICENSE', 'CHANGELOG.md']) {
            assert.deepEqual(await readFile(join(packageDir, file)), await readFile(file), file);
          }
        },
      );
      await version.test(
        'resolves public ESM exports and compiles their TypeScript declarations',
        async () => {
          const checkExports = `${syntaxImports}
import assert from 'node:assert/strict';
assert.equal(root, css);
assert.equal(css.language, 'css');
`;
          execFileSync(process.execPath, ['--input-type=module', '--eval', checkExports], { cwd });
          await checkPackageTypes(cwd);
        },
      );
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
        await version.test(
          `${name} reports the unquoted SCSS font family at its TypeScript position`,
          async () => {
            await writeFile(source, component);
            const [{ warnings }] = JSON.parse(lint(['--formatter', 'json'], 2));
            assert.equal(warnings.length, 1);
            const [{ line, column, rule }] = warnings;
            assert.equal(rule, 'font-family-name-quotes');
            assert.ok(component.split('\n')[line - 1]?.startsWith('Times New Roman', column - 1));
          },
        );
        await version.test(
          `${name} suggests escaped quotes around the SCSS font family`,
          async () => {
            await writeFile(source, component);
            const [{ warnings }] = JSON.parse(
              lint(['--compute-edit-info', '--formatter', 'json'], 2),
            );
            assert.equal(warnings.length, 1);
            const [{ fix }] = warnings;
            assert.ok(fix);
            const [start, end] = fix.range;
            assert.equal(component.slice(0, start) + fix.text + component.slice(end), expected);
          },
        );
        await version.test(
          `${name} writes the quoted font family and the fixed component passes lint`,
          async () => {
            await writeFile(source, component);
            lint(['--fix'], 0);
            assert.equal(await readFile(source, 'utf8'), expected);
            lint([], 0);
          },
        );
      }
    });
  }
});
