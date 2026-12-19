import assert from 'node:assert/strict';
import test from 'node:test';

import { angularInlineStyles } from '../src/config.ts';

for (const syntax of ['css', 'scss', 'less'] as const) {
  test(`config provides a ${syntax} syntax object with parse and stringify methods`, () => {
    const { customSyntax } = angularInlineStyles({ syntax });
    assert.equal(customSyntax.language, syntax);
    assert.equal(typeof customSyntax.parse, 'function');
    assert.equal(typeof customSyntax.stringify, 'function');
  });
}

test('config defaults to CSS for TypeScript files', () => {
  const { customSyntax, files } = angularInlineStyles();
  assert.equal(customSyntax.language, 'css');
  assert.deepEqual(files, ['**/*.ts']);
});

test('config uses the supplied file glob', () => {
  assert.equal(angularInlineStyles({ files: 'app/**/*.ts' }).files, 'app/**/*.ts');
});

test('config rejects an unsupported style language', () => {
  // @ts-expect-error JavaScript callers can pass an unsupported syntax.
  assert.throws(() => angularInlineStyles({ syntax: 'stylus' }), /Expected syntax/u);
});

test('config only registers the Prettier plugin when requested', () => {
  for (const config of [angularInlineStyles(), angularInlineStyles({ prettier: false })]) {
    assert.ok(!('plugins' in config));
    assert.ok(!('rules' in config));
  }
  const override = angularInlineStyles({ prettier: true });
  assert.ok('plugins' in override);
  assert.equal(override.plugins.length, 1);
  assert.deepEqual(override.rules, { 'angular-inline-styles/prettier': true });
});
