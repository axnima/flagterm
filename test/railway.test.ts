import assert from 'node:assert/strict';
import test from 'node:test';
import { provisionRailway, railwayOrigin } from '../src/railway.ts';

test('accepts only a Railway-generated HTTPS origin for admin sign-in', () => {
  assert.equal(railwayOrigin(' https://flagterm.up.railway.app/ '), 'https://flagterm.up.railway.app');
  for (const url of ['http://flagterm.up.railway.app', 'https://flagterm.up.railway.app.example.org',
    'https://user@flagterm.up.railway.app', 'https://flagterm.up.railway.app/api/']) {
    assert.throws(() => railwayOrigin(url), /Railway/);
  }
});

test('provisions a private PostgreSQL reference and sends admin secrets through stdin', async () => {
  const calls: { args: string[]; input?: string }[] = [];
  const run = async (args: string[], options?: { input?: string }) => {
    calls.push({ args, input: options?.input });
    if (args.includes('--database')) return JSON.stringify({ serviceName: 'Postgres-Test' });
    if (args[0] === 'domain') return JSON.stringify({ domain: 'https://flagterm.up.railway.app' });
    return '';
  };
  const password = 'unique-test-password';
  await assert.rejects(provisionRailway(run, { email: 'admin@example.com', password: 'short' }), /16 characters/);
  await assert.rejects(provisionRailway(run, { email: 'admin@example.com', password: password + '\n' }), /trailing line break/);
  await assert.rejects(provisionRailway(run, { email: 'invalid email', password }), /admin email/);
  assert.deepEqual(calls, []);
  const origin = await provisionRailway(run, { email: 'admin@example.com', password });
  assert.equal(origin, 'https://flagterm.up.railway.app');
  assert.deepEqual(calls.slice(0, 3).map(call => call.args), [
    ['init', '--name', 'flagterm'], ['add', '--database', 'postgres', '--json'], ['add', '--service', 'flagterm-flagsmith', '--json']
  ]);
  assert.ok(calls[3].args.includes('DATABASE_URL=${{Postgres-Test.DATABASE_URL}}'));
  assert.ok(calls[3].args.includes('PREVENT_SIGNUP=true'));
  assert.ok(calls.every(({ args }) => !args.includes(password)));
  assert.deepEqual(calls.find(call => call.input === password)?.args, [
    'variable', 'set', 'FLAGTERM_ADMIN_PASSWORD', '--stdin', '--service', 'flagterm-flagsmith', '--skip-deploys'
  ]);
  assert.deepEqual(calls.slice(-2).map(call => call.args), [
    ['domain', '--service', 'flagterm-flagsmith', '--port', '8000', '--json'],
    ['up', 'image', '--path-as-root', '--service', 'flagterm-flagsmith']
  ]);
});
