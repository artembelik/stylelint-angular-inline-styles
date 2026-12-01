import assert from 'node:assert/strict';
import test from 'node:test';
import stylelint from 'stylelint';
import ts from 'typescript';

import { angularInlineStyles } from '../src/config.ts';

const wrap = (literal: string) =>
  `import {Component} from '@angular/core';\r\n` +
  `@Component({template: \`#ffffff\`, styles: ['p {}', ${literal}]})\r\n` +
  `export class Profile {}\r\n`;

const lint = async (
  code: string,
  rules: NonNullable<stylelint.Config['rules']>,
  options?: Pick<stylelint.LinterOptions, 'computeEditInfo' | 'fix'>,
) => {
  const report = await stylelint.lint({
    code,
    codeFilename: 'profile.ts',
    config: { overrides: [angularInlineStyles()], rules },
    ...options,
  });
  const [result] = report.results;
  assert.ok(result);
  return { code: report.code, warnings: result.warnings };
};

test('the config passes a syntax object directly to the Stylelint loader', () => {
  for (const syntax of ['css', 'scss', 'less'] as const) {
    const { customSyntax } = angularInlineStyles({ syntax });
    assert.equal(customSyntax.language, syntax);
    assert.equal(typeof customSyntax.parse, 'function');
    assert.equal(typeof customSyntax.stringify, 'function');
  }
});

test('syntax defaults to CSS and rejects unsupported values', () => {
  assert.equal(angularInlineStyles().customSyntax.language, 'css');
  // @ts-expect-error JavaScript callers can pass an unsupported syntax.
  assert.throws(() => angularInlineStyles({ syntax: 'stylus' }), /Expected syntax/u);
});

const prefixes = [
  ['a leading LF line continuation', '\\\n'],
  ['a leading CRLF line continuation', '\\\r\n'],
  ['a leading byte order mark', '\uFEFF'],
  ['an escaped leading byte order mark', String.raw`\uFEFF`],
] as const;

for (const [description, rule, option, literal, expected] of [
  [
    'quotes inserted by font-family-name-quotes',
    'font-family-name-quotes',
    'always-where-recommended',
    '"a { font-family: Times New Roman; }"',
    String.raw`"a { font-family: \"Times New Roman\"; }"`,
  ],
  [
    'escaped quotes in a URL',
    'color-hex-length',
    'short',
    String.raw`'a { background: url(\'icon.svg\') #ffffff; }'`,
    String.raw`'a { background: url(\'icon.svg\') #fff; }'`,
  ],
  ...prefixes.map(
    ([name, prefix]) =>
      [
        name,
        'color-hex-length',
        'short',
        `'${prefix}a { color: #ffffff; }'`,
        `'${prefix}a { color: #fff; }'`,
      ] as const,
  ),
] as const) {
  test(`individual edits and whole-file fixes preserve ${description}`, async () => {
    const source = wrap(literal);
    const rules = { [rule]: option };
    const full = await lint(source, rules, { fix: true });
    assert.equal(full.code, wrap(expected));
    assert.deepEqual(
      ts.transpileModule(full.code, { fileName: 'profile.ts', reportDiagnostics: true })
        .diagnostics,
      [],
    );
    const result = await lint(source, rules, { computeEditInfo: true });
    const [warning] = result.warnings;
    assert.ok(warning);
    assert.equal(warning.rule, rule);
    assert.ok(warning.fix);
    const {
      range: [start, end],
      text,
    } = warning.fix;
    const edited = source.slice(0, start) + text + source.slice(end);
    assert.equal(edited, full.code);
  });
}

for (const [description, damaged] of [
  ['unterminated string', "'b { color: #bbbbbb } \r\n"],
  ['invalid hexadecimal escape', String.raw`"/* \xZZ */ b { color: #bbbbbb }"`],
  ['out-of-range Unicode escape in a template', '`/* \\u{110000} */ b { color: #bbbbbb }`'],
  ['legacy octal escape in a template', '`/* \\01 */ b { color: #bbbbbb }`'],
] as const) {
  test(`skips a damaged style (${description}) while reporting and fixing its neighboring literals`, async () => {
    const source = wrap(
      ["'a { color: #aaaaaa }'", damaged, '`c { \\u0063olor: #cccccc }`'].join(',\r\n'),
    );
    const expected = source.replace('#aaaaaa', '#aaa').replace('#cccccc', '#ccc');
    const rules = { 'color-hex-length': 'short' };
    const { warnings } = await lint(source, rules, { computeEditInfo: true });
    assert.deepEqual(
      warnings.map(({ rule, line, column }) => [
        rule,
        source.split('\n')[line - 1]?.slice(column - 1, column + 6),
      ]),
      [
        ['color-hex-length', '#aaaaaa'],
        ['color-hex-length', '#cccccc'],
      ],
    );
    let edited = source;
    for (const { fix } of [...warnings].reverse()) {
      assert.ok(fix);
      edited = edited.slice(0, fix.range[0]) + fix.text + edited.slice(fix.range[1]);
    }
    assert.equal(edited, expected);
    assert.equal((await lint(source, rules, { fix: true })).code, expected);
  });
}

test('a missing styles bracket does not turn later metadata into fixable CSS', async () => {
  for (const key of ['template', "'template'", "['template']"]) {
    const source = [
      "import { Component } from '@angular/core';",
      "@Component({ styles: ['a { color: #aaaaaa }',",
      `  ${key}: 'b { color: #bbbbbb }', other: 'c { color: #cccccc }' }) class A {}`,
      "@Component({ styles: 'd { color: #dddddd }' }) class B {}",
    ].join('\n');
    const expected = source.replace('#aaaaaa', '#aaa').replace('#dddddd', '#ddd');
    const rules = { 'color-hex-length': 'short' };
    const { warnings } = await lint(source, rules, { computeEditInfo: true });
    assert.deepEqual(
      warnings.map(({ line }) => line),
      [2, 4],
    );
    let edited = source;
    for (const { fix } of [...warnings].reverse()) {
      assert.ok(fix);
      edited = edited.slice(0, fix.range[0]) + fix.text + edited.slice(fix.range[1]);
    }
    assert.equal(edited, expected);
    assert.equal((await lint(source, rules, { fix: true })).code, expected);
  }
});

for (const [description, metadata] of [
  ['a missing styles value before a quoted key', 'styles: "template" /* key */ : "<p></p>"'],
  [
    'a missing comma between style literals',
    "styles: ['a{color:#aaaaaa}' /* missing comma */ 'b{color:#bbbbbb}', 'c{color:#cccccc}']",
  ],
] as const) {
  test(`recovers from ${description} and fixes only unambiguous styles`, async () => {
    const source = [
      "import { Component } from '@angular/core';",
      `@Component({ ${metadata} }) class A {}`,
      "@Component({ styles: 'd{color:#dddddd}' }) class B {}",
    ].join('\n');
    const expected = source.replace('#cccccc', '#ccc').replace('#dddddd', '#ddd');
    const rules = { 'color-hex-length': 'short' };
    const { warnings } = await lint(source, rules, { computeEditInfo: true });
    let edited = source;
    for (const { rule, line, column, fix } of [...warnings].reverse()) {
      assert.equal(rule, 'color-hex-length');
      assert.match(source.split('\n')[line - 1]?.slice(column - 1) ?? '', /^#(?:cccccc|dddddd)/u);
      assert.ok(fix);
      edited = edited.slice(0, fix.range[0]) + fix.text + edited.slice(fix.range[1]);
    }
    assert.equal(edited, expected);
    assert.equal((await lint(source, rules, { fix: true })).code, expected);
  });
}

test('word diagnostics map decoded CSS words once, including escaped letters', async () => {
  for (const spelling of ['TODO', String.raw`T\u004fDO`]) {
    const code = wrap(String.raw`"/* \"foo\" ${spelling} */ a {}"`);
    const {
      warnings: [warning],
    } = await lint(code, { 'comment-word-disallowed-list': ['TODO'] });
    assert.ok(warning);
    assert.equal(warning.rule, 'comment-word-disallowed-list');
    const [, line] = code.split('\n');
    assert.ok(line);
    const column = line.indexOf(spelling) + 1;
    assert.deepEqual(
      [warning.line, warning.column, warning.endColumn],
      [2, column, column + spelling.length],
    );
  }
});

test('root-level whitespace validation reads the decoded CSS', async () => {
  const spelling = String.raw`\u00a0`;
  const code = wrap(`"a { color: red${spelling}!important; }"`);
  const {
    warnings: [warning],
  } = await lint(code, { 'no-irregular-whitespace': true });
  assert.ok(warning);
  assert.equal(warning.rule, 'no-irregular-whitespace');
  const [, line] = code.split('\n');
  assert.ok(line);
  const column = line.indexOf(spelling) + 1;
  assert.deepEqual(
    [warning.line, warning.column, warning.endColumn],
    [2, column, column + spelling.length],
  );
});
