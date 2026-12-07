import assert from 'node:assert/strict';
import test from 'node:test';
import ts from 'typescript';

import { encodeBody, rawOffset, readLiteral } from '../src/literal.ts';

test('encoded literals parse as TypeScript and decode to the replacement CSS', () => {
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

test('maps decoded UTF-16 boundaries to the original string spelling', () => {
  const raw = String.raw`'A\u{1F600}B'`;
  const literal = readLiteral(raw, { start: 1, end: raw.length - 1, value: 'A😀B' });
  assert.equal(literal.body, 'A😀B');
  assert.deepEqual(
    [0, 1, 2, 3, 4].map((index) => rawOffset(literal, index)),
    [0, 1, 1, 10, 11],
  );
});
