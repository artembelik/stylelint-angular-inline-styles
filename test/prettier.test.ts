import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { type TestContext } from 'node:test';
import { format } from 'prettier';
import stylelint from 'stylelint';

import { styleLiterals } from '../src/components.ts';
import { angularInlineStyles } from '../src/config.ts';
import css from '../src/css.ts';
import prettierPlugin, { ruleName } from '../src/prettier.ts';
import { component } from './utils/component.ts';
import { lintPrettier, shortHex } from './utils/stylelint.ts';

const unformatted = component('`a{color:red}`');
const formatted = component('`\n    a {\n      color: red;\n    }\n  `');
const manualConfig = {
  customSyntax: css,
  plugins: [prettierPlugin],
  rules: { [ruleName]: true },
};

const prettierWorkspace = async (context: TestContext) => {
  const cwd = await mkdtemp(join(tmpdir(), 'angular-format-'));
  context.after(() => rm(cwd, { force: true, recursive: true }));
  const codeFilename = join(cwd, 'example.ts');
  return {
    cwd,
    config: join(cwd, '.prettierrc.json'),
    lint: (
      code: string,
      mode: Pick<stylelint.LinterOptions, 'computeEditInfo' | 'fix'> = { fix: true },
    ) => stylelint.lint({ code, codeFilename, config: manualConfig, ...mode }),
  };
};

test('the plugin works with manual customSyntax and no filename', async () => {
  const { code } = await stylelint.lint({ code: unformatted, config: manualConfig, fix: true });
  assert.equal(code, formatted);
});

test('the plugin skips non-Angular roots and ordinary strings', async () => {
  const code = 'a{color:red}';
  const report = await stylelint.lint({
    code,
    config: { ...manualConfig, customSyntax: 'postcss-scss' },
    fix: true,
  });
  assert.equal(report.code, code);
  // eslint-disable-next-line no-template-curly-in-string -- The input includes a dynamic template.
  const input = component('[\'a{color:red}\',"b{color:red}",``,`  `,`c{color:${theme}}`]');
  assert.deepEqual(await lintPrettier(input, { fix: true }), { code: input, warnings: [] });
});

const longStyle = '`a{font-family:SomeNameHere,OtherName,ThirdName,sans-serif}`';
for (const [description, styles] of [
  ['a single template', longStyle],
  ['array entries', `[${longStyle}, ${longStyle}]`],
] as const) {
  test(`matches Angular wrapping for ${description}`, async (context) => {
    const { config, lint } = await prettierWorkspace(context);
    const code = component(styles);
    const options = { printWidth: 40 };
    await writeFile(config, JSON.stringify(options));
    const expected = await format(code, { ...options, parser: 'typescript' });
    const actual = await lint(code);
    const bodies = (source: string) => [...styleLiterals(source)].map(({ value }) => value);
    assert.deepEqual(bodies(actual.code ?? ''), bodies(expected));
  });
}

test('rechecks TypeScript overrides, EditorConfig and plugins when linting again', async (context) => {
  const { cwd, config, lint } = await prettierWorkspace(context);
  await writeFile(
    join(cwd, '.editorconfig'),
    'root = true\n[*]\nindent_style = tab\nend_of_line = crlf\n',
  );
  await writeFile(
    join(cwd, 'plugin.mjs'),
    `
    import process from 'node:process';
    import { writeFileSync } from 'node:fs';
    writeFileSync(new URL('./loaded',import.meta.url),process.version);
    export default {};
  `,
  );
  await writeFile(
    config,
    JSON.stringify({
      plugins: ['./plugin.mjs'],
      overrides: [{ files: '*.ts', options: { embeddedLanguageFormatting: 'off' } }],
    }),
  );
  const first = await lint(unformatted);
  assert.equal(first.code, component('`\r\n\t\ta {\r\n\t\t\tcolor: red;\r\n\t\t}\r\n\t`'));
  assert.equal(await readFile(join(cwd, 'loaded'), 'utf8'), process.version);
  await writeFile(
    config,
    JSON.stringify({
      overrides: [{ files: '*.ts', options: { useTabs: false, tabWidth: 2, endOfLine: 'lf' } }],
    }),
  );
  assert.equal((await lint(unformatted)).code, formatted);
});

test('respects .prettierignore without suppressing ordinary Stylelint rules', async () => {
  const input = component('`a{color:#ffffff}`');
  const report = await stylelint.lint({
    code: input,
    codeFilename: 'test/fixtures/ignored.ts',
    config: {
      overrides: [angularInlineStyles({ prettier: true })],
      rules: shortHex,
    },
    fix: true,
  });
  assert.equal(report.code, input.replace('#ffffff', '#fff'));
});

test('keeps a color fix alongside formatting across multiple components', async () => {
  const first = component('`a{color:#ffffff}`');
  const another = '@Component({styles:`b{color:red}`}) export class Other {}';
  const input = first + another;
  const options = { fix: true, rules: shortHex };
  const result = await lintPrettier(input, options);
  const expected =
    formatted.replace('red', '#fff') +
    another.replace('b{color:red}', '\n    b {\n      color: red;\n    }\n  ');
  assert.equal(result.code, expected);
  assert.deepEqual(await lintPrettier(expected, options), { code: expected, warnings: [] });
});

test('reports Prettier errors without changing invalid styles or skipping other templates', async () => {
  const input = component('[`a{color:foo);}`, `b{color:red}`]');
  const { code, warnings } = await lintPrettier(input, { fix: true });
  assert.equal(
    code,
    input.replace('b{color:red}', '\n      b {\n        color: red;\n      }\n    '),
  );
  assert.equal(warnings.length, 1);
  assert.match(warnings[0]?.text ?? '', /Prettier could not format/u);
  assert.equal(warnings[0]?.column, 13);
});

test('disableFix preserves diagnostics and suppresses both kinds of fixes', async () => {
  const config = {
    ...manualConfig,
    rules: { [ruleName]: [true, { disableFix: true, severity: 'warning' as const }] },
  };
  for (const mode of [{ fix: true }, { computeEditInfo: true }]) {
    const result = await stylelint.lint({ code: unformatted, config, ...mode });
    const warning = result.results[0]?.warnings[0];
    assert.equal(warning?.severity, 'warning');
    assert.ok(!warning?.fix);
    assert.equal(result.code ?? unformatted, unformatted);
  }
});

test('reports spaces after an escaped character in the original TypeScript', async () => {
  const input = formatted.replace('color: red;', 'co\\u006cor:red;');
  const { warnings } = await lintPrettier(input);
  assert.equal(warnings.length, 1);
  assert.equal(warnings[0]?.line, 8);
  assert.equal(warnings[0]?.column, 18);
  assert.match(warnings[0]?.text ?? '', /Insert "·"/u);
});

test('preserves the style BOM in full and individual edits', async () => {
  for (const bom of ['\uFEFF', '\\uFEFF']) {
    const input = unformatted.replace('a{', `${bom}a{`);
    const expected = formatted.replace('`\n', `\`${bom}\n`);
    const { warnings } = await lintPrettier(input, { computeEditInfo: true });
    const edit = warnings[0]?.fix;
    assert.ok(edit);
    assert.equal(input.slice(0, edit.range[0]) + edit.text + input.slice(edit.range[1]), expected);
    assert.deepEqual(await lintPrettier(input, { fix: true }), { code: expected, warnings: [] });
  }
});

test('formats escaped templates with physical CRLFs and no spurious carriage return escapes', async (context) => {
  const { config, lint } = await prettierWorkspace(context);
  await writeFile(config, JSON.stringify({ endOfLine: 'auto' }));
  const code = component('`a{content:"\\`"}`', '\r\n');
  const expected = component('`\r\n    a {\r\n      content: "\\`";\r\n    }\r\n  `', '\r\n');
  const result = await lint(code);
  assert.equal(result.code, expected);
  assert.equal((await lint(expected)).code, expected);
  assert.deepEqual((await lint(expected, {})).results[0]?.warnings, []);
});

for (const [option, skipped, enabled] of [
  ['requirePragma', '', '/** @format */\n'],
  ['checkIgnorePragma', '/** @noformat */\n', ''],
] as const) {
  test(`${option} uses the TypeScript file header for all templates`, async (context) => {
    const { config, lint } = await prettierWorkspace(context);
    await writeFile(config, JSON.stringify({ [option]: true }));
    const input = skipped + component('[`a{color:red}`, `b{color:blue}`]');
    assert.equal((await lint(input)).code, input);
    assert.deepEqual((await lint(input, { computeEditInfo: true })).results[0]?.warnings, []);
    assert.equal((await lint(enabled + unformatted)).code, enabled + formatted);
  });
}

test('LF fixes physical CRLFs in an otherwise formatted escaped template', async (context) => {
  const { config, lint } = await prettierWorkspace(context);
  await writeFile(config, JSON.stringify({ endOfLine: 'lf' }));
  const body = '\n    a {\n      color: r\\u0065d;\n    }\n  ';
  const input = component(`\`${body.replaceAll('\n', '\r\n')}\``, '\r\n');
  const expected = component(`\`${body}\``, '\r\n');
  const { results } = await lint(input, { computeEditInfo: true });
  const edits = results[0]?.warnings.filter(({ fix }) => fix);
  assert.equal(edits?.length, 1);
  const edit = edits[0]?.fix;
  assert.ok(edit);
  assert.equal(input.slice(0, edit.range[0]) + edit.text + input.slice(edit.range[1]), expected);
  assert.equal((await lint(input)).code, expected);
  assert.deepEqual((await lint(expected, {})).results[0]?.warnings, []);
});

test('maps a parser error location through TypeScript escapes', async (context) => {
  const { config, cwd, lint } = await prettierWorkspace(context);
  await writeFile(config, JSON.stringify({ plugins: ['./plugin.mjs'] }));
  await writeFile(
    join(cwd, 'plugin.mjs'),
    `export default { parsers: { css: {
      astFormat: 'postcss',
      parse() {
        throw Object.assign(new SyntaxError('Bad color'), { loc: { start: { line: 2, column: 10 } } });
      }
    } } };`,
  );
  for (const [styles, position] of [
    ['`a {\r\n  co\\u006cor: red;\r\n}`', [7, 15]],
    [
      '`a {\\r  color: red;}\n/* stylelint-disable-line angular-inline-styles/prettier */`',
      [6, 26],
    ],
  ] as const) {
    const { results } = await lint(component(styles, '\r\n'), { computeEditInfo: true });
    const warnings = results[0]?.warnings;
    assert.equal(warnings?.length, 1);
    const [warning] = warnings;
    assert.ok(warning);
    assert.match(warning.text, /Bad color/u);
    assert.deepEqual([warning.line, warning.column], position);
    assert.ok(!warning.fix);
  }
});

test('CR formatting keeps TypeScript positions in this and subsequent templates', async (context) => {
  const { config, cwd } = await prettierWorkspace(context);
  await writeFile(config, JSON.stringify({ endOfLine: 'cr' }));
  const options = {
    codeFilename: join(cwd, 'example.ts'),
    config: { ...manualConfig, rules: { ...manualConfig.rules, 'color-no-invalid-hex': true } },
  };
  const input = component('[`a{color:#zz}`, `b{color:#yy}`]');
  const expected = component(
    '[`\r      a {\r        color: #zz;\r      }\r    `, `\r      b {\r        color: #yy;\r      }\r    `]',
  );
  const fixed = await stylelint.lint({ ...options, code: input, fix: true });
  assert.equal(fixed.code, expected);
  const checked = await stylelint.lint({ ...options, code: expected });
  for (const { results } of [fixed, checked]) {
    assert.deepEqual(
      results[0]?.warnings.map(({ line, column }) => [line, column]),
      [
        [8, 16],
        [12, 16],
      ],
    );
  }
});
