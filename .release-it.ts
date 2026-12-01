import type { Config } from 'release-it';

// Release-it expands these placeholders after choosing the version.
/* eslint-disable no-template-curly-in-string */
export default {
  git: {
    commitMessage: 'chore: release ${version}',
    pushArgs: ['--follow-tags', '--atomic'],
    requireBranch: 'main',
    tagName: 'v${version}',
  },
  github: { release: true, releaseName: 'v${version}' },
  /* eslint-enable no-template-curly-in-string */
  hooks: {
    'before:git:release': [
      'npm run build',
      'npm stage publish ./dist --access public --ignore-scripts',
    ],
  },
  npm: { allowSameVersion: true, ignoreVersion: true, publish: false },
  plugins: {
    '@release-it/conventional-changelog': { infile: 'CHANGELOG.md', preset: 'conventionalcommits' },
  },
} satisfies Config;
