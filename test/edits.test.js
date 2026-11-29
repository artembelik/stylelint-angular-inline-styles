import { angularInlineStyles } from '../src/config.js';
import assert from 'node:assert/strict';
import stylelint from 'stylelint';
import test from 'node:test';
import ts from 'typescript';

const makeConfig = (rules) => ({ overrides: [angularInlineStyles()], rules });
const wrap = (literal) =>
  `import {Component} from '@angular/core';\r\n` +
  `@Component({template: \`#ffffff\`, styles: ['p {}', ${literal}]})\r\n` +
  `export class Profile {}\r\n`;

const lint = (code, rules, options) =>
  stylelint.lint({
    code,
    codeFilename: 'profile.ts',
    config: makeConfig(rules),
    ...options,
  });

test('the config passes a syntax object directly to the Stylelint loader', () => {
  for (const syntax of ['css', 'scss', 'less', 'stylus']) {
    const { customSyntax } = angularInlineStyles({ syntax });
    assert.equal(customSyntax.language, syntax);
    assert.equal(typeof customSyntax.parse, 'function');
    assert.equal(typeof customSyntax.stringify, 'function');
  }
});

test('syntax defaults to CSS and rejects unsupported values', () => {
  assert.equal(angularInlineStyles().customSyntax.language, 'css');
  assert.throws(() => angularInlineStyles({ syntax: 'sass' }), /Expected syntax/u);
});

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
  ...[
    ['a leading LF line continuation', '\\\n'],
    ['a leading CRLF line continuation', '\\\r\n'],
    ['a leading byte order mark', '\uFEFF'],
    ['an escaped leading byte order mark', String.raw`\uFEFF`],
  ].map(([name, prefix]) => [
    name,
    'color-hex-length',
    'short',
    `'${prefix}a { color: #ffffff; }'`,
    `'${prefix}a { color: #fff; }'`,
  ]),
]) {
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
    const [warning] = result.results[0].warnings;
    assert.equal(warning.rule, rule);
    const {
      range: [start, end],
      text,
    } = warning.fix;
    const edited = source.slice(0, start) + text + source.slice(end);
    assert.equal(edited, full.code);
  });
}

test('word diagnostics map decoded CSS words once, including escaped letters', async () => {
  for (const spelling of ['TODO', String.raw`T\u004fDO`]) {
    const code = wrap(String.raw`"/* \"foo\" ${spelling} */ a {}"`);
    const { results } = await lint(code, { 'comment-word-disallowed-list': ['TODO'] });
    const [warning] = results[0].warnings;
    assert.equal(warning.rule, 'comment-word-disallowed-list');
    const column = code.split('\n')[1].indexOf(spelling) + 1;
    assert.deepEqual(
      [warning.line, warning.column, warning.endColumn],
      [2, column, column + spelling.length],
    );
  }
});

test('root-level whitespace validation reads the decoded CSS', async () => {
  const spelling = String.raw`\u00a0`;
  const code = wrap(`"a { color: red${spelling}!important; }"`);
  const { results } = await lint(code, { 'no-irregular-whitespace': true });
  const [warning] = results[0].warnings;
  assert.equal(warning.rule, 'no-irregular-whitespace');
  const column = code.split('\n')[1].indexOf(spelling) + 1;
  assert.deepEqual(
    [warning.line, warning.column, warning.endColumn],
    [2, column, column + spelling.length],
  );
});

test('an implicit Stylus separator is preserved by the whole-file fallback', async () => {
  const source = wrap('`a\n  color #ffffff\n  display block`');
  const config = {
    overrides: [angularInlineStyles({ syntax: 'stylus' })],
    rules: { 'color-hex-length': 'short' },
  };
  const options = { code: source, codeFilename: 'profile.ts', config };
  const { results } = await stylelint.lint({ ...options, computeEditInfo: true });
  const [warning] = results[0].warnings;
  assert.equal(warning.rule, 'color-hex-length');
  assert.equal(typeof warning.fix, 'undefined');
  assert.equal(
    (await stylelint.lint({ ...options, fix: true })).code,
    source.replace('color #ffffff', 'color #fff'),
  );
});
