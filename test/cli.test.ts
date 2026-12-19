import type { LintResult } from 'stylelint';

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import test, { type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';

import { component } from './utils/component.ts';
import { applySuggestedEdits } from './utils/edits.ts';
import { readFixture } from './utils/fixtures.ts';
import { createWorkspace } from './utils/workspace.ts';

const stylelintProblemExitCode = 2;
const project = fileURLToPath(new URL('../', import.meta.url));
const binaries = {
  stylelint: 'stylelint/bin/stylelint.mjs',
  eslint: 'eslint/bin/eslint.js',
  prettier: 'prettier/bin/prettier.cjs',
};
const workspace = async (context: TestContext) => {
  const cwd = await createWorkspace(context, project);
  return {
    write: (name: string, text: string) => writeFile(join(cwd, name), text),
    read: (name: string) => readFile(join(cwd, name), 'utf8'),
    run(
      tool: keyof typeof binaries,
      args: string[],
      { expected = 0, env = {} }: { env?: NodeJS.ProcessEnv; expected?: number } = {},
    ) {
      const result = spawnSync(
        process.execPath,
        [join(project, 'node_modules', binaries[tool]), ...args],
        {
          cwd,
          encoding: 'utf8',
          env: { ...process.env, ...env },
        },
      );
      assert.equal(result.status, expected, result.stdout + result.stderr);
      return result.stdout + result.stderr;
    },
  };
};

const ignoredInput = component('`a{color:#ffffff}`');
const shortened = ignoredInput.replace('#ffffff', '#fff');
const ignoredWorkspace = async (context: TestContext) => {
  const ws = await workspace(context);
  await ws.write(
    'stylelint.config.mjs',
    `
    import { angularInlineStyles } from '../src/config.ts';
    export default {
      overrides: [angularInlineStyles({ prettier: true })],
      rules: { 'color-hex-length': 'short' },
    };
  `,
  );
  await ws.write('.prettierrc.json', '{}');
  await ws.write('.prettierignore', 'ignored.ts\n');
  await ws.write('ignored.ts', ignoredInput);
  return ws;
};

for (const mode of ['validation', 'editor']) {
  test(`.prettierignore suppresses only formatting in ${mode} mode`, async (context) => {
    const ws = await ignoredWorkspace(context);
    const args = ['ignored.ts', '--formatter', 'json'];
    if (mode === 'editor') {
      args.push('--compute-edit-info');
    }
    const output = ws.run('stylelint', args, { expected: stylelintProblemExitCode });
    const [report]: LintResult[] = JSON.parse(output);
    assert.ok(report);
    assert.deepEqual(
      report.warnings.map(({ rule }) => rule),
      ['color-hex-length'],
    );
    if (mode === 'editor') {
      assert.equal(applySuggestedEdits(ignoredInput, report.warnings), shortened);
    }
  });
}

test('.prettierignore allows only the color autofix', async (context) => {
  const ws = await ignoredWorkspace(context);
  ws.run('stylelint', ['ignored.ts', '--fix']);
  assert.equal(await ws.read('ignored.ts'), shortened);
});

test('CLI reuses its cache, rechecks a changed component and leaves ignored files untouched', async (context) => {
  const ws = await workspace(context);
  await ws.write(
    'stylelint.config.mjs',
    `
    import { angularInlineStyles } from '../src/config.ts';
    export default { ignoreFiles: ['ignored.ts'], overrides: [angularInlineStyles({files:['*.ts']})], rules: {'color-hex-length':'short'} };
  `,
  );
  const scenario = 'autofix-shortens-hex-color';
  const input = await readFixture(scenario);
  const expected = await readFixture(scenario, 'expected');
  await ws.write('ignored.ts', input);
  await ws.write('included.ts', expected);
  const args = ['*.ts', '--cache', '--cache-strategy', 'content'];
  ws.run('stylelint', args);
  const debug = ws.run('stylelint', args, { env: { DEBUG: 'stylelint:file-cache' } });
  assert.match(debug, /Skip linting .*included\.ts/u);
  await ws.write('included.ts', input);
  assert.match(
    ws.run('stylelint', args, { expected: stylelintProblemExitCode }),
    /color-hex-length/u,
  );
  ws.run('stylelint', [...args, '--fix']);
  assert.equal(await ws.read('included.ts'), expected);
  assert.equal(await ws.read('ignored.ts'), input);
});

test('switching from SCSS to CSS invalidates a cached component', async (context) => {
  const ws = await workspace(context);
  await ws.write(
    'stylelint.config.mjs',
    `
    import { angularInlineStyles } from '../src/config.ts';
    export default {
      overrides: [angularInlineStyles({ syntax: process.env.STYLE_LANGUAGE })],
      rules: { 'color-hex-length': 'short' },
    };
  `,
  );
  await ws.write('example.ts', component('`a { // comment\n color: red; }`'));
  const args = ['example.ts', '--cache', '--cache-strategy', 'content'];
  const scss = { env: { STYLE_LANGUAGE: 'scss', DEBUG: 'stylelint:file-cache' } };
  ws.run('stylelint', args, scss);
  assert.match(ws.run('stylelint', args, scss), /Skip linting .*example\.ts/u);
  const css = ws.run('stylelint', args, {
    env: { STYLE_LANGUAGE: 'css' },
    expected: stylelintProblemExitCode,
  });
  assert.match(css, /CssSyntaxError/u);
});

test('a second ESLint, Prettier and Stylelint pass leaves components and stylesheets unchanged', async (context) => {
  const ws = await workspace(context);
  await ws.write(
    'stylelint.config.mjs',
    `
    import { angularInlineStyles } from '../src/config.ts';
    import prettier from 'stylelint-prettier';
    const overrides = ['css', 'scss', 'less'].map(syntax => angularInlineStyles({syntax, files: ['*.' + syntax + '.ts']}));
    overrides.push(
      {files: ['*.scss'], customSyntax: 'postcss-scss'},
      {files: ['*.less'], customSyntax: 'postcss-less'},
    );
    export default { plugins: [prettier], rules: {'color-hex-length':'short', 'prettier/prettier':true}, overrides };
  `,
  );
  await ws.write(
    'eslint.config.mjs',
    `
    import tseslint from 'typescript-eslint';
    export default [{files:['**/*.ts'],languageOptions:{parser:tseslint.parser},rules:{'prefer-const':'error'}}];
  `,
  );
  await ws.write(
    '.prettierrc.json',
    JSON.stringify({
      overrides: [{ files: '*.ts', options: { embeddedLanguageFormatting: 'off' } }],
    }),
  );
  const bodies = {
    'example.css.ts': 'a { color: #ffffff; }',
    'example.scss.ts': '$gap: 1px; a { gap: $gap; color: #ffffff; }',
    'example.less.ts': '@gap: 1px; a { gap: @gap; color: #ffffff; }',
  };
  const filenames = Object.keys(bodies);
  for (const [name, body] of Object.entries(bodies)) {
    await ws.write(name, `let value=1;\n${component(`\`${body}\``)}`);
  }
  const external = {
    'external.css': ['a{color:#ffffff}', 'a {\n  color: #fff;\n}\n'],
    'external.scss': [
      '$gap:1px;a{gap:$gap;color:#ffffff}',
      '$gap: 1px;\na {\n  gap: $gap;\n  color: #fff;\n}\n',
    ],
    'external.less': [
      '@gap:1px;a{gap:@gap;color:#ffffff}',
      '@gap: 1px;\na {\n  gap: @gap;\n  color: #fff;\n}\n',
    ],
  } as const;
  for (const [name, [source]] of Object.entries(external)) {
    await ws.write(name, source);
  }
  const allFiles = [...filenames, ...Object.keys(external)];
  const fix = () => {
    ws.run('eslint', ['--fix', ...filenames]);
    ws.run('prettier', ['--write', ...filenames]);
    ws.run('stylelint', ['--fix', ...allFiles]);
  };
  fix();
  for (const [name, body] of Object.entries(bodies)) {
    const source = await ws.read(name);
    assert.match(source, /const value = 1;/u);
    assert.ok(source.includes(body.replace('#ffffff', '#fff')));
  }
  for (const [name, [, expected]] of Object.entries(external)) {
    assert.equal(await ws.read(name), expected, name);
  }
  const firstPass = await Promise.all(allFiles.map(ws.read));
  fix();
  assert.deepEqual(await Promise.all(allFiles.map(ws.read)), firstPass);
  ws.run('prettier', ['--check', ...allFiles]);
  ws.run('stylelint', allFiles);
});

for (const firstTool of ['stylelint', 'prettier']) {
  test(`inline formatting works with stylelint-prettier when ${firstTool} runs first`, async (context) => {
    const ws = await workspace(context);
    await ws.write(
      'stylelint.config.mjs',
      `
    import { angularInlineStyles } from '../src/config.ts';
    import prettier from 'stylelint-prettier';
    export default {
      plugins: [prettier],
      rules: { 'color-hex-length': 'short', 'prettier/prettier': true },
      overrides: ['css','scss','less'].map(syntax => angularInlineStyles({
        syntax, files: ['*.' + syntax + '.ts'], prettier: true
      })),
    };
  `,
    );
    await ws.write(
      '.prettierrc.json',
      JSON.stringify({
        singleQuote: true,
        overrides: [{ files: '*.less.ts', options: { embeddedLanguageFormatting: 'off' } }],
      }),
    );
    const files = ['a.css.ts', 'b.scss.ts', 'c.less.ts', 'external.css'];
    await ws.write('a.css.ts', component('`a{color:#ffffff}`'));
    await ws.write('b.scss.ts', component('`$gap:1px;a{gap:$gap}`'));
    await ws.write('c.less.ts', component('`@gap:1px;a{gap:@gap}`'));
    await ws.write('external.css', 'a{color:#ffffff}');
    if (firstTool === 'prettier') {
      ws.run('prettier', ['--write', ...files]);
    }
    ws.run('stylelint', ['--fix', ...files]);
    const first = await Promise.all(files.map(ws.read));
    assert.deepEqual(first, [
      component('`\n    a {\n      color: #fff;\n    }\n  `'),
      component('`\n    $gap: 1px;\n    a {\n      gap: $gap;\n    }\n  `'),
      component('`\n    @gap: 1px;\n    a {\n      gap: @gap;\n    }\n  `'),
      'a {\n  color: #fff;\n}\n',
    ]);
    ws.run('prettier', ['--write', ...files]);
    assert.deepEqual(await Promise.all(files.map(ws.read)), first);
    ws.run('stylelint', ['--fix', ...files]);
    assert.deepEqual(await Promise.all(files.map(ws.read)), first);
    ws.run('stylelint', files);
  });
}
