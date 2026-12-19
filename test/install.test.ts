import type { LintResult } from 'stylelint';

import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import test, { type TestContext } from 'node:test';

import { component as createComponent } from './utils/component.ts';
import { applySuggestedEdits } from './utils/edits.ts';
import { readFixture } from './utils/fixtures.ts';
import { createWorkspace } from './utils/workspace.ts';

const overrides = {
  angularInlineStyles: "angularInlineStyles({ files: ['src/**/*.ts'], syntax: 'scss' })",
  customSyntax: "{ files: ['src/**/*.ts'], customSyntax: 'stylelint-angular-inline-styles/scss' }",
};

const syntaxImports = `
import prettierPlugin from 'stylelint-angular-inline-styles/prettier';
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
    angularInlineStyles({ files: ['**/*.ts'], syntax: 'scss', prettier: true }),
    { files: 'manual.ts', customSyntax: css, plugins: [prettierPlugin], rules: { 'angular-inline-styles/prettier': true } },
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

const runLint = (cwd: string) => (args: string[], expectedStatus: number) => {
  const result = spawnSync(
    process.execPath,
    ['node_modules/stylelint/bin/stylelint.mjs', 'src/example.ts', ...args],
    { cwd, encoding: 'utf8' },
  );
  const output = result.stdout + result.stderr;
  assert.equal(result.status, expectedStatus, output);
  return output;
};

const lintWarning = (lint: ReturnType<typeof runLint>, ...args: string[]) => {
  const [{ warnings }]: [LintResult] = JSON.parse(lint([...args, '--formatter', 'json'], 2));
  assert.equal(warnings.length, 1);
  const [warning] = warnings;
  assert.ok(warning);
  return warning;
};

const checkPrettier = async (version: TestContext, cwd: string) => {
  const lint = runLint(cwd);
  const source = join(cwd, 'src/example.ts');
  const input = createComponent('`a{color:red}`');
  const expected = createComponent('`\n    a {\n      color: red;\n    }\n  `');
  const helper = `import { angularInlineStyles } from 'stylelint-angular-inline-styles/config';
export default {
  rules: { 'color-hex-length': 'short' },
  overrides: [angularInlineStyles({ prettier: true })]
};`;
  const manual = `import prettier from 'stylelint-angular-inline-styles/prettier';
export default {
  rules: {},
  overrides: [{
    files: ['**/*.ts'],
    customSyntax: 'stylelint-angular-inline-styles/scss',
    plugins: [prettier],
    rules: { 'angular-inline-styles/prettier': true }
  }]
};`;
  const configFile = join(cwd, 'stylelint.config.mjs');
  await writeFile(configFile, helper);
  await version.test('explains how to install the optional peer when enabled', async () => {
    await writeFile(source, input);
    assert.match(lint([], 1), /npm install -D prettier/u);
  });
  for (const range of ['3.2.5', '^3']) {
    execFileSync('npm', ['install', '--no-audit', '--no-fund', `prettier@${range}`], { cwd });
    for (const [mode, config] of Object.entries({ helper, manual })) {
      await writeFile(configFile, config);
      await version.test(`${mode} with Prettier ${range} suggests a TypeScript edit`, async () => {
        await writeFile(source, input);
        const warning = lintWarning(lint, '--compute-edit-info');
        assert.equal(warning.rule, 'angular-inline-styles/prettier');
        assert.deepEqual([warning.line, warning.column], [6, 12]);
        assert.equal(applySuggestedEdits(input, [warning]), expected);
      });
      await version.test(
        `${mode} with Prettier ${range} fixes only the style and passes a second check`,
        async () => {
          await writeFile(source, input);
          lint(['--fix'], 0);
          assert.equal(await readFile(source, 'utf8'), expected);
          lint([], 0);
        },
      );
    }
    await version.test(`Prettier ${range} reads the TypeScript pragma`, async (context) => {
      const file = join(cwd, '.prettierrc.json');
      await writeFile(configFile, helper);
      await writeFile(file, JSON.stringify({ requirePragma: true }));
      context.after(() => rm(file));
      await context.test('skips validation without a pragma', async () => {
        await writeFile(source, input);
        lint([], 0);
      });
      await context.test('formats a file with a pragma', async () => {
        const pragma = '/** @format */\n';
        await writeFile(source, pragma + input);
        lint(['--fix'], 0);
        assert.equal(await readFile(source, 'utf8'), pragma + expected);
      });
    });
  }
  await version.test('formatting keeps a disabled color declaration intact', async () => {
    const disabled = createComponent(
      '`/* stylelint-disable-next-line color-hex-length */\na{color:#ffffff}`',
    );
    await writeFile(configFile, helper);
    await writeFile(source, disabled);
    assert.match(lint(['--fix'], 2), /angular-inline-styles\/prettier/u);
    assert.equal(await readFile(source, 'utf8'), disabled);
  });
};

test('the packed npm package works in a consumer project', async (context) => {
  const scenario = 'autofix-escapes-font-family-quotes-in-scss';
  const component = await readFixture(scenario);
  const expected = await readFixture(scenario, 'expected');
  const workspace = await createWorkspace(context);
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
          assert.equal(manifest.peerDependencies.prettier, '^3.2.5');
          assert.equal(manifest.peerDependenciesMeta.prettier.optional, true);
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
      const lint = runLint(cwd);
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
            const { line, column, rule } = lintWarning(lint);
            assert.equal(rule, 'font-family-name-quotes');
            assert.ok(component.split('\n')[line - 1]?.startsWith('Times New Roman', column - 1));
          },
        );
        await version.test(
          `${name} suggests escaped quotes around the SCSS font family`,
          async () => {
            await writeFile(source, component);
            const warning = lintWarning(lint, '--compute-edit-info');
            assert.equal(applySuggestedEdits(component, [warning]), expected);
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
      await checkPrettier(version, cwd);
    });
  }
});
