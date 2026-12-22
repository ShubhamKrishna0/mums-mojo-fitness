import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// A PR can contain many commits or a merge from main. Check its entire diff,
// rather than just the last commit (which may have no frontend changes).
const event = process.env.GITHUB_EVENT_PATH
  ? JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8')) : null;
const base = event?.pull_request?.base?.sha
  ? execFileSync('git', ['merge-base', event.pull_request.base.sha, 'HEAD'], { encoding: 'utf8' }).trim()
  : 'HEAD^1';
const changedFiles = execFileSync(
  'git',
  ['diff', '--name-only', '--diff-filter=ACMR', base, 'HEAD'],
  { encoding: 'utf8' },
)
  .split(/\r?\n/)
  .filter((file) => /\.(m?[jt]sx?)$/.test(file))
  .filter((file) => !file.startsWith('functions/'))
  .filter((file) => existsSync(file));

if (changedFiles.length === 0) {
  console.log('No changed frontend JavaScript or TypeScript files to lint.');
  process.exit(0);
}

console.log(`Linting ${changedFiles.length} changed frontend file(s).`);
// The repository has a pre-existing any/unused-variable backlog. Keep this
// PR gate focused on syntax, hooks, and other actionable regressions while a
// separate cleanup can address that backlog without mixing scopes.
execFileSync(
  process.execPath,
  [
    resolve('node_modules/eslint/bin/eslint.js'),
    '--rule',
    '@typescript-eslint/no-explicit-any: off',
    '--rule',
    '@typescript-eslint/no-unused-vars: off',
    '--rule',
    'no-empty: off',
    ...changedFiles,
  ],
  {
  stdio: 'inherit',
  },
);
