import type { TestContext } from 'node:test';

import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const createWorkspace = async (context: TestContext, parent = tmpdir()) => {
  const cwd = await mkdtemp(join(parent, '.integration-'));
  context.after(() => rm(cwd, { force: true, recursive: true }));
  return cwd;
};
