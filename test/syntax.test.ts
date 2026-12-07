import assert from 'node:assert/strict';
import test from 'node:test';

import css from '../src/css.ts';
import { readFixture } from './utils/fixtures.ts';

test('parses only inline styles and round-trips the original TypeScript', async () => {
  const input = await readFixture('autofix-shortens-hex-color');
  const document = css.parse(input);
  assert.equal(document.nodes.length, 1);
  const declarations: string[] = [];
  document.walkDecls((decl) => {
    declarations.push(decl.toString());
  });
  assert.deepEqual(declarations, ['color: #ffffff !important']);
  assert.equal(document.toString(css.stringify), input);
});
