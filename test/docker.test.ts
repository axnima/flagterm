import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { checkDocker } from '../src/cli.ts';
import { ensureSecrets } from '../src/local.ts';

test('checks the CLI, Compose and engine without starting containers', () => {
  const calls: string[][] = [];
  checkDocker(args => { calls.push(args); return 'test version'; });
  assert.deepEqual(calls, [['--version'], ['compose', 'version', '--short'], ['info', '--format', '{{.ServerVersion}}']]);
});

test('reports the failing prerequisite and its original error', () => {
  assert.throws(() => checkDocker(args => {
    if (args[0] === 'info') throw new Error('permission denied');
    return 'test version';
  }), /Docker engine check failed[\s\S]*permission denied/);
});

test('keeps generated credentials when setup runs again', t => {
  const dir = mkdtempSync(join(tmpdir(), 'flagterm-'));
  t.after(() => rmSync(dir, { recursive: true }));
  const file = join(dir, '.env.flagterm');
  ensureSecrets(file);
  const original = readFileSync(file, 'utf8');
  assert.match(original, /^FLAGTERM_DB_PASSWORD=[a-f0-9]{64}$/m);
  ensureSecrets(file);
  assert.equal(readFileSync(file, 'utf8'), original);
});
