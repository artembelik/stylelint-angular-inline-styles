import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import test from 'node:test';

const stylelintProblemExitCode = 2;
const project = fileURLToPath(new URL('../', import.meta.url));
const binaries = {
  stylelint: 'stylelint/bin/stylelint.mjs',
  eslint: 'eslint/bin/eslint.js',
  prettier: 'prettier/bin/prettier.cjs',
};
const workspace = async (context) => {
  const cwd = await mkdtemp(join(project, '.integration-'));
  context.after(() => rm(cwd, { recursive: true, force: true }));
  return {
    write: (name, text) => writeFile(join(cwd, name), text),
    read: (name) => readFile(join(cwd, name), 'utf8'),
    run(tool, args, { expected = 0, env = {} } = {}) {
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
const component =
  "import {Component} from '@angular/core';\n@Component({styles: `a { color: #ffffff; }`})\nexport class A {}\n";

test('file selection, native cache hit and invalidation through the Stylelint CLI', async (context) => {
  const ws = await workspace(context);
  await ws.write(
    'stylelint.config.mjs',
    `
    import { angularInlineStyles } from '../src/config.js';
    export default { ignoreFiles: ['ignored.ts'], overrides: [angularInlineStyles({files:['*.ts']})], rules: {'color-hex-length':'short'} };
  `,
  );
  await ws.write('ignored.ts', component);
  await ws.write('included.ts', component.replace('#ffffff', '#fff'));
  const args = ['*.ts', '--cache', '--cache-strategy', 'content'];
  ws.run('stylelint', args);
  const debug = ws.run('stylelint', args, { env: { DEBUG: 'stylelint:file-cache' } });
  assert.match(debug, /Skip linting .*included\.ts/u);
  await ws.write('included.ts', component);
  assert.match(
    ws.run('stylelint', args, { expected: stylelintProblemExitCode }),
    /color-hex-length/u,
  );
  ws.run('stylelint', [...args, '--fix']);
  assert.equal(await ws.read('included.ts'), component.replace('#ffffff', '#fff'));
  assert.equal(await ws.read('ignored.ts'), component);
});

test('ESLint, Prettier and Stylelint with stylelint-prettier converge on disk', async (context) => {
  const ws = await workspace(context);
  await ws.write(
    'stylelint.config.mjs',
    `
    import { angularInlineStyles } from '../src/config.js';
    import prettier from 'stylelint-prettier';
    const overrides = ['css', 'scss', 'less', 'stylus'].map(syntax => angularInlineStyles({syntax, files: ['*.' + syntax + '.ts']}));
    overrides.push(
      {files: ['*.scss'], customSyntax: 'postcss-scss'},
      {files: ['*.less'], customSyntax: 'postcss-less'},
      {files: ['*.styl'], customSyntax: 'postcss-styl'},
    );
    export default { plugins: [prettier], rules: {'color-hex-length':'short', 'prettier/prettier':true}, overrides };
  `,
  );
  await ws.write(
    'eslint.config.mjs',
    `
    import parser from '@typescript-eslint/parser';
    export default [{files:['**/*.ts'],languageOptions:{parser},rules:{'prefer-const':'error'}}];
  `,
  );
  await ws.write(
    '.prettierrc.json',
    JSON.stringify({
      overrides: [{ files: '*.ts', options: { embeddedLanguageFormatting: 'off' } }],
    }),
  );
  const bodies = {
    css: 'a { color: #ffffff; }',
    scss: '$gap: 1px; a { gap: $gap; color: #ffffff; }',
    less: '@gap: 1px; a { gap: @gap; color: #ffffff; }',
    stylus: 'a\n  color #ffffff',
  };
  const filenames = Object.keys(bodies).map((syntax) => `example.${syntax}.ts`);
  for (const [syntax, body] of Object.entries(bodies)) {
    await ws.write(`example.${syntax}.ts`, `let value=1;\n${component.replace(bodies.css, body)}`);
  }
  // Prettier has no built-in Stylus parser. Stylelint still checks .styl.
  await ws.write('.prettierignore', '*.styl\n');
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
    'external.styl': [
      'gap = 1px\na\n  gap gap\n  color #ffffff\n',
      'gap = 1px\na\n  gap gap\n  color #fff\n',
    ],
  };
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
  const first = await Promise.all(filenames.map(ws.read));
  for (const [index, body] of Object.values(bodies).entries()) {
    assert.match(first[index], /const value = 1;/u);
    assert.ok(first[index].includes(body.replace('#ffffff', '#fff')));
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
