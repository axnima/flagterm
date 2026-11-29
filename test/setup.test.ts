import assert from 'node:assert/strict';
import test from 'node:test';
import { configureDemo, localFlagsmithUrl } from '../src/setup.ts';

test('creates the first admin and demo resources, then reuses them on the next run', async () => {
  let hasUsers = false;
  const resources = new Map<string, Record<string, unknown>[]>();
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
    if (path.endsWith('/create-segment-override/')) {
      resources.set('/api/v1/features/feature-segments/', [{ segment: data.feature_segment.segment }]);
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
    '/api/v1/organisations/', '/api/v1/projects/', '/api/v1/environments/',
    '/api/v1/projects/2/features/', '/api/v1/projects/2/features/', '/api/v1/projects/2/features/',
    '/api/v1/projects/2/features/', '/api/v1/projects/2/features/',
    '/api/v1/projects/2/segments/', '/api/v1/environments/demo-key/features/4/create-segment-override/'
  ]);
  assert.deepEqual(resources.get('/api/v1/projects/2/features/')?.map(({ id, api_key, ...feature }) => feature), [
    { name: 'signup_flow', type: 'STANDARD', default_enabled: false },
    { name: 'signup_button_text', type: 'STANDARD', default_enabled: true, initial_value: 'Subscribe' },
    { name: 'signup_privacy_note', type: 'STANDARD', default_enabled: false },
    { name: 'signup_headline', type: 'STANDARD', default_enabled: true, initial_value: 'A little more curiosity.' },
    { name: 'signup_topic_picker', type: 'STANDARD', default_enabled: true }
  ]);
  assert.deepEqual(resources.get('/api/v1/projects/2/segments/')?.[0].rules, [
    { type: 'ALL', conditions: [{ property: 'demo_cohort', operator: 'EQUAL', value: 'beta' }] }
  ]);
  const override = resources.get('/api/v1/environments/demo-key/features/4/create-segment-override/')?.[0];
  assert.equal(override?.enabled, true);
  assert.deepEqual(override?.feature_segment, { segment: 9 });
});

test('requires protected first-admin setup on a hosted instance', async () => {
  await assert.rejects(configureDemo('https://flags.example.com', async () => {
    assert.fail('Credentials must not be requested for unclaimed hosted instances');
  }, async () => Response.json({ self_hosted_data: { has_users: false } })), /protected setup/);
});

test('checks whether the first admin was created when the tunnel drops the response', async () => {
  const paths: string[] = [];
  let created = false;
  const request = async (url: URL, init: RequestInit) => {
    paths.push(url.pathname);
    assert.equal(new Headers(init.headers).get('Connection'), 'close');
    if (url.pathname === '/version/') return Response.json({ self_hosted_data: { has_users: created } });
    if (url.pathname === '/api/v1/auth/users/') {
      created = true;
      throw new TypeError('fetch failed', { cause: Object.assign(new Error('other side closed'), { code: 'UND_ERR_SOCKET' }) });
    }
    if (url.pathname === '/api/v1/auth/login/') return Response.json({ key: 'session' });
    return new Response(null, { status: 403 });
  };
  await assert.rejects(configureDemo('http://127.0.0.1:18000', async () => ({
    email: 'admin@example.com', password: 'test-password'
  }), request, true), /GET \/api\/v1\/organisations\/ returned HTTP 403/);
  assert.deepEqual(paths, [
    '/version/', '/api/v1/auth/users/', '/version/', '/api/v1/auth/login/', '/api/v1/organisations/'
  ]);
});

test('reports the endpoint and socket error when first-admin creation could not be confirmed', async () => {
  await assert.rejects(configureDemo(localFlagsmithUrl, async () => ({
    email: 'admin@example.com', password: 'test-password'
  }), async (url: URL) => {
    if (url.pathname === '/version/') return Response.json({ self_hosted_data: { has_users: false } });
    throw new TypeError('fetch failed', { cause: Object.assign(new Error('other side closed'), { code: 'UND_ERR_SOCKET' }) });
  }), /POST \/api\/v1\/auth\/users\/.*other side closed \(UND_ERR_SOCKET\)/);
});
