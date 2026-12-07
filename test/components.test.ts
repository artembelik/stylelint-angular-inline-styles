import assert from 'node:assert/strict';
import test from 'node:test';

import { styleLiterals } from '../src/components.ts';

test('extracts only static Angular style literals and their offsets in source order', () => {
  const source =
    "import * as ng from '@angular/core';\n" +
    "import { Component } from 'other';\n" +
    "@Component({ selector: '', template: '', styles: 'a {color:#ffffff}' }) export class Other {}\n" +
    // eslint-disable-next-line no-template-curly-in-string -- The component source must contain a dynamic style.
    "@ng.Component({ selector: '', template: '', ['styles']: [theme, `a {color:${theme}}`, 'b {color:#ffffff}'] as const }) export class Example {}\n" +
    "@ng.Component({ selector: '', template: '', styles: `c {color:#ffffff}` }) export class SecondExample {}\n";
  const literals = [...styleLiterals(source)];
  assert.deepEqual(
    literals.map(({ value }) => value),
    ['b {color:#ffffff}', 'c {color:#ffffff}'],
  );
  for (const { start, end, value } of literals) {
    assert.equal(source.slice(start, end), value);
  }
});

test('extracts the CSS value and range inside TypeScript type and non-null assertions', () => {
  const source =
    "import { Component as View } from '@angular/core';\n" +
    "@View({ selector: '', template: '', styles: (<string[]>[<string>'a { color: #ffffff; }'!])! }) export class Example {}";
  const literals = [...styleLiterals(source)];
  assert.equal(literals.length, 1);
  const [literal] = literals;
  assert.ok(literal);
  assert.equal(literal.value, 'a { color: #ffffff; }');
  assert.equal(source.slice(literal.start, literal.end), literal.value);
});

test('skips a nested class whose Component decorator shadows the Angular import', () => {
  const source =
    "import { Component } from '@angular/core';\n" +
    "function createHost(Component) { @Component({ selector: '', template: '', styles: 'a {color:#ffffff}' }) class Host {} }\n" +
    "@Component({ selector: '', template: '', styles: 'b {color:#ffffff}' }) export class Example {}\n";
  assert.deepEqual(
    [...styleLiterals(source)].map(({ value }) => value),
    ['b {color:#ffffff}'],
  );
});
