import assert from 'node:assert/strict';
import test from 'node:test';
import { configureDemo, localFlagsmithUrl } from '../src/setup.ts';

test('creates the first admin and demo resources, then reuses them on the next run', async () => {
  let hasUsers = false;
  const resources = new Map<string, object[]>();
  const created: string[] = [];
  const request = async (input: URL, init: RequestInit) => {
    const path = input.pathname;
    if (path === '/version/') return Response.json({ self_hosted_data: { has_users: hasUsers } });
    if (path === '/api/v1/auth/users/') {
      assert.equal(JSON.parse(String(init.body)).superuser, true);
      assert.equal(hasUsers, false);
      hasUsers = true;
      return Response.json({ key: 'session' });
    }
    if (path === '/api/v1/auth/login/') {
      assert.equal(hasUsers, true);
      return Response.json({ key: 'session' });
    }
    assert.equal((init.headers as Record<string, string>).Authorization, 'Token session');
    const items = resources.get(path) ?? [];
    if (init.method === 'GET') return Response.json({ results: items, next: null });
    const data = JSON.parse(String(init.body));
    if (path.endsWith('/features/')) {
      assert.equal(data.name, 'signup_flow');
      assert.equal(data.default_enabled, false);
    }
    const item = { ...data, id: created.length + 1, api_key: 'demo-key' };
    resources.set(path, [...items, item]);
    created.push(path);
    return Response.json(item, { status: 201 });
  };
  const prompted: boolean[] = [];
  const credentials = async (creating: boolean) => {
    prompted.push(creating);
    return { email: 'demo@example.com', password: 'example-only-password' };
  };
  assert.equal(await configureDemo(localFlagsmithUrl, credentials, request), 'demo-key');
  assert.equal(await configureDemo(localFlagsmithUrl, credentials, request), 'demo-key');
  assert.deepEqual(prompted, [true, false]);
  assert.deepEqual(created, [
    '/api/v1/organisations/', '/api/v1/projects/', '/api/v1/environments/', '/api/v1/projects/2/features/'
  ]);
});

test('requires protected first-admin setup on a hosted instance', async () => {
  await assert.rejects(configureDemo('https://flags.example.com', async () => {
    assert.fail('Credentials must not be requested for unclaimed hosted instances');
  }, async () => Response.json({ self_hosted_data: { has_users: false } })), /protected setup/);
});
