import { cp, mkdir, rm, writeFile } from 'node:fs/promises';
import manifest from '../package.json' with { type: 'json' };

const fields = [
  'name',
  'version',
  'description',
  'author',
  'license',
  'repository',
  'type',
  'engines',
  'dependencies',
  'peerDependencies',
];
const metadata = {
  ...Object.fromEntries(fields.map((field) => [field, manifest[field]])),
  exports: {
    '.': './src/css.js',
    './config': './src/config.js',
    './less': './src/less.js',
    './scss': './src/scss.js',
    './stylus': './src/stylus.js',
  },
};
const files = ['src', 'README.md', 'CHANGELOG.md', 'LICENSE'];
const indent = 2;

await rm('dist', { force: true, recursive: true });
await mkdir('dist');
await Promise.all(files.map((file) => cp(file, `dist/${file}`, { recursive: true })));
await writeFile('dist/package.json', `${JSON.stringify(metadata, null, indent)}\n`);
