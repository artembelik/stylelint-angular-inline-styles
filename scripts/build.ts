import { execFileSync } from 'node:child_process';
import { cp, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

import manifest from '../package.json' with { type: 'json' };

const fields = [
  'name',
  'version',
  'description',
  'keywords',
  'author',
  'license',
  'repository',
  'type',
  'dependencies',
  'peerDependencies',
  'peerDependenciesMeta',
] satisfies (keyof typeof manifest)[];
const metadata = {
  ...Object.fromEntries(fields.map((field) => [field, manifest[field]])),
  engines: { node: '>=20.19.0' },
  exports: {
    '.': './src/css.js',
    './config': './src/config.js',
    './css': './src/css.js',
    './less': './src/less.js',
    './prettier': './src/prettier.js',
    './scss': './src/scss.js',
  },
  types: './src/css.d.ts',
};
const files = ['README.md', 'CHANGELOG.md', 'LICENSE'];
const indent = 2;

await rm('dist', { force: true, recursive: true });
execFileSync(
  process.execPath,
  [fileURLToPath(import.meta.resolve('typescript/bin/tsc')), '-p', 'tsconfig.build.json'],
  { stdio: 'inherit' },
);
await Promise.all(files.map((file) => cp(file, `dist/${file}`, { recursive: true })));
await writeFile('dist/package.json', `${JSON.stringify(metadata, null, indent)}\n`);
