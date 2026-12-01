import assert from 'node:assert/strict';
import test from 'node:test';
import stylelint from 'stylelint';

import css from '../src/css.ts';
import less from '../src/less.ts';
import scss from '../src/scss.ts';

const rules = { 'color-hex-length': 'short' };
const component = (styles: string) =>
  `import {Component as View} from '@angular/core';\n` +
  `@View({template: \`#ffffff\`, styles: ${styles}})\nexport class Demo {}\n`;

const lint = async (code: string, customSyntax = css, fix = false) => {
  const report = await stylelint.lint({
    code,
    codeFilename: 'example.ts',
    fix,
    config: { rules, customSyntax },
  });
  const [result] = report.results;
  assert.ok(result);
  return { code: report.code, warnings: result.warnings };
};

for (const { name, syntax, body } of [
  { name: 'CSS', syntax: css, body: 'img { color: #ffffff; }' },
  {
    name: 'SCSS',
    syntax: scss,
    body: '$size: 1px;\n// comment\nimg { width: $size; color: #ffffff; }',
  },
  {
    name: 'Less',
    syntax: less,
    body: '@size: 1px;\n// comment\nimg { width: @size; color: #ffffff; }',
  },
]) {
  test(`${name} reports TypeScript positions and preserves everything around the fix`, async () => {
    const source = component(`[\`${body}\`, \`p { color: red; }\`]`).replaceAll('\n', '\r\n');
    const [warn] = (await lint(source, syntax)).warnings;
    assert.ok(warn);
    const before = source.slice(0, source.lastIndexOf('#ffffff')).split('\n');
    const line = before.at(-1);
    assert.ok(typeof line === 'string');
    assert.deepEqual(
      [warn.rule, warn.line, warn.column],
      ['color-hex-length', before.length, line.length + 1],
    );
    const lastLine = body.split('\n').at(-1);
    assert.ok(lastLine);
    const expected = source.replace(lastLine, lastLine.replace('#ffffff', '#fff'));
    assert.equal((await lint(source, syntax, true)).code, expected);
    assert.equal((await lint(expected, syntax, true)).code, expected);
  });
}

test('checks static literals in order across components, skipping unrelated and dynamic code', async () => {
  const source =
    "import * as ng from '@angular/core';\n" +
    "import {Component} from 'other';\n" +
    "@Component({styles: 'a {color:#ffffff}'}) class Other {}\n" +
    // eslint-disable-next-line no-template-curly-in-string -- The component source must contain a dynamic style.
    "@ng.Component({['styles']: [theme, `a {color:${theme}}`, 'b {color:#ffffff}'] as const}) class B {}\n" +
    '@ng.Component({styles: `c {color:#ffffff}`}) class C {}\n';
  const expected = source.replaceAll(/(?<prefix>[bc] \{color:)#ffffff/gu, '$<prefix>#fff');
  assert.equal((await lint(source, css, true)).code, expected);
});

test('finds style literals through TypeScript type and non-null assertions', async () => {
  const source = component("(<string[]>[<string>'a { color: #ffffff; }'!])!");
  assert.equal((await lint(source, css, true)).code, source.replace('#ffffff; }', '#fff; }'));
});

test('leaves nested class decorators alone, including shadowed Angular imports', async () => {
  const source =
    "import { Component } from '@angular/core';\n" +
    "function createHost(Component) { @Component({ styles: 'a {color:#ffffff}' }) class Host {} }\n" +
    "@Component({ styles: 'b {color:#ffffff}' }) class Badge {}\n";
  assert.equal(
    (await lint(source, css, true)).code,
    source.replace('b {color:#ffffff}', 'b {color:#fff}'),
  );
});

test('maps and safely re-encodes escaped TypeScript string literals', async () => {
  const source = component(String.raw`'a {\n content: \"sample\"; color: #ffffff; }'`);
  const result = await lint(source);
  const [, line] = source.split('\n');
  assert.ok(line);
  assert.equal(result.warnings[0]?.column, line.lastIndexOf('#ffffff') + 1);
  const fixed = (await lint(source, css, true)).code;
  assert.ok(fixed);
  assert.ok(fixed.includes('color: #fff;'));
  assert.ok(fixed.includes('\\n'));
  assert.equal((await lint(fixed, css, true)).code, fixed);
});

test('reports CSS syntax errors in the TypeScript file', async () => {
  const source = component('`\n  img {\n`');
  const [warning] = (await lint(source)).warnings;
  assert.ok(warning);
  assert.deepEqual([warning.rule, warning.line, warning.column], ['CssSyntaxError', 3, 3]);
});

test('lints and fixes styles when the surrounding TypeScript has a syntax error', async () => {
  const code = `${component("'a { color: #aaaaaa }'")}const broken = ;`.replaceAll('\n', '\r\n');
  const { warnings } = await lint(code);
  const [, componentLine] = code.split('\n');
  assert.ok(componentLine);
  assert.deepEqual(
    warnings.map(({ rule, line, column }) => [rule, line, column]),
    [['color-hex-length', 2, componentLine.indexOf('#aaaaaa') + 1]],
  );
  assert.equal((await lint(code, css, true)).code, code.replace('#aaaaaa', '#aaa'));
});

test('skips TypeScript syntax errors in components with only dynamic styles', async () => {
  const code = `${component('theme.styles')}const broken = ;`;
  assert.deepEqual((await lint(code)).warnings, []);
});

test('round trips files without an inline block and TypeScript BOM', async () => {
  for (const source of [
    'export const styles = "#ffffff";',
    component('[]'),
    `\uFEFF${component('`a { color: red; }`')}`,
  ]) {
    assert.equal((await lint(source, css, true)).code, source);
  }
});

test('fixes creating backslashes, quotes or template substitutions keep the original TS value', async () => {
  const { encodeBody, readLiteral } = await import('../src/literal.ts');
  const ts = (await import('typescript')).default;
  for (const [raw, body, fixed] of [
    ["'old'", 'old', "a { content: 'new'; }"],
    ['"old"', 'old', 'line 1\nline "2"'],
    // eslint-disable-next-line no-template-curly-in-string -- The encoder must preserve this text literally.
    ['`hello $x`', 'hello $x', 'hello ${value}'],
    ['`old`', 'old', 'a { content: "`"; }'],
    [String.raw`'a\u{1F600} b'`, 'a😀 b', 'a😀 \\b'],
    [String.raw`'a\r b'`, 'a\r b', 'a\r c'],
  ] as const) {
    const literal = readLiteral(raw, { start: 1, end: raw.length - 1, value: body });
    const encoded = raw[0] + encodeBody(fixed, literal) + raw[0];
    const source = `const x = ${encoded}`;
    const { diagnostics } = ts.transpileModule(source, { reportDiagnostics: true });
    assert.deepEqual(diagnostics, []);
    const file = ts.createSourceFile('literal.ts', source, ts.ScriptTarget.Latest);
    const [statement] = file.statements;
    assert.ok(statement && ts.isVariableStatement(statement));
    const initializer = statement.declarationList.declarations[0]?.initializer;
    assert.ok(initializer && ts.isStringLiteralLike(initializer));
    assert.equal(initializer.text, fixed);
  }
});
