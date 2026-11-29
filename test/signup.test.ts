import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { createDemoServer } from '../demo/server.ts';

test('loads both signup variants and stores each valid email once', async t => {
  const database = new DatabaseSync(':memory:');
  t.after(() => database.close());
  database.exec(`CREATE TABLE subscribers (email TEXT PRIMARY KEY, name TEXT NOT NULL);
    INSERT INTO subscribers VALUES ('legacy@example.com', 'Legacy');`);
  const flagsUrl = 'http://flagsmith.test/api/v1/flags/';
  const page = '<div id="root"></div>';
  const assets = new Map<string, [string, string]>([['/', ['text/html', page]]]);
  const server = createDemoServer({ database, environmentKey: 'demo', flagsUrl, assets });
  let enabled = false;
  let extraFlags: object[] = [];
  t.mock.method(globalThis, 'fetch', (url, options) => {
    assert.equal(options.headers['X-Environment-Key'], 'demo');
    if (options.method === 'POST') {
      assert.equal(String(url), 'http://flagsmith.test/api/v1/identities/');
      assert.deepEqual(JSON.parse(options.body), {
        identifier: 'flagterm-beta-preview', transient: true,
        traits: [{ trait_key: 'demo_cohort', trait_value: 'beta', transient: true }]
      });
      return Promise.resolve(Response.json({ flags: [{ feature: { name: 'signup_flow' }, enabled: true }] }));
    }
    assert.equal(url, flagsUrl);
    return Promise.resolve(Response.json([{ feature: { name: 'signup_flow' }, enabled }, ...extraFlags]));
  });
  function request(url: string, body?: object) {
    const input = Object.assign(Readable.from(body ? [JSON.stringify(body)] : []), {
      url, method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json' }
    });
    return new Promise<[number, unknown]>(resolve => {
      let status: number;
      let contentType: string;
      server.emit('request', input, {
        writeHead(code: number, headers: Record<string, string>) {
          status = code;
          contentType = headers['Content-Type'];
        },
        end(payload: string) { resolve([status, contentType === 'application/json' ? JSON.parse(payload) : payload]); }
      });
    });
  }
  assert.deepEqual(await request('/?audience=beta'), [200, page]);
  const defaults = { twoStep: false, buttonText: 'Subscribe', headline: 'A little more curiosity.', showPrivacyNote: false, topics: [] };
  assert.deepEqual(await request('/api/flow'), [200, defaults]);
  assert.deepEqual(await request('/api/flow?audience=beta'), [200, { ...defaults, twoStep: true }]);
  enabled = true;
  extraFlags = [
    { feature: { name: 'signup_button_text' }, enabled: true, feature_state_value: ' Join Field Notes ' },
    { feature: { name: 'signup_privacy_note' }, enabled: true },
    { feature: { name: 'signup_headline' }, enabled: true, feature_state_value: 'See familiar places differently.' },
    { feature: { name: 'signup_topic_picker' }, enabled: true }
  ];
  assert.deepEqual(await request('/api/flow'), [200, {
    twoStep: true, buttonText: 'Join Field Notes', headline: 'See familiar places differently.',
    showPrivacyNote: true, topics: ['Design', 'Places', 'Culture']
  }]);
  extraFlags = [{ feature: { name: 'signup_button_text' }, enabled: true, feature_state_value: 'x'.repeat(41) }];
  assert.deepEqual(await request('/api/flow'), [200, { ...defaults, twoStep: true }]);
  const [invalid] = await request('/api/subscribe', { email: 'bad', name: 'Test' });
  assert.equal(invalid, 400);
  assert.equal((await request('/api/subscribe', { email: 'tester@example.com', name: 'Test', topics: ['Other'] }))[0], 400);
  for (const [email, topics] of [['Tester@example.com', ['Design', 'Culture']], ['tester@example.com', []]] as const) {
    assert.deepEqual(await request('/api/subscribe', { email, name: 'Test', topics }), [200, { subscribed: true }]);
  }
  assert.deepEqual(database.prepare('SELECT email, name, topics FROM subscribers ORDER BY email').all().map(row => ({ ...row })), [
    { email: 'legacy@example.com', name: 'Legacy', topics: '[]' },
    { email: 'tester@example.com', name: 'Test', topics: '["Design","Culture"]' }
  ]);
});
