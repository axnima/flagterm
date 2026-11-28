import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { createDemoServer } from '../demo/server.ts';

test('loads both signup variants and stores each valid email once', async t => {
  const database = new DatabaseSync(':memory:');
  t.after(() => database.close());
  const flagsUrl = 'http://flagsmith.test/api/v1/flags/';
  const server = createDemoServer({ database, environmentKey: 'demo', flagsUrl, assets: new Map() });
  let enabled = false;
  t.mock.method(globalThis, 'fetch', (url, options) => {
    assert.equal(url, flagsUrl);
    assert.equal(options.headers['X-Environment-Key'], 'demo');
    return Promise.resolve(Response.json([{ feature: { name: 'signup_flow' }, enabled }]));
  });
  function request(url: string, body?: object) {
    const input = Object.assign(Readable.from(body ? [JSON.stringify(body)] : []), {
      url, method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json' }
    });
    return new Promise<[number, unknown]>(resolve => {
      let status: number;
      server.emit('request', input, {
        writeHead(code: number) { status = code; },
        end(payload: string) { resolve([status, JSON.parse(payload)]); }
      });
    });
  }
  assert.deepEqual(await request('/api/flow'), [200, { twoStep: false }]);
  enabled = true;
  assert.deepEqual(await request('/api/flow'), [200, { twoStep: true }]);
  const [invalid] = await request('/api/subscribe', { email: 'bad', name: 'Test' });
  assert.equal(invalid, 400);
  for (const email of ['Tester@example.com', 'tester@example.com']) {
    assert.deepEqual(await request('/api/subscribe', { email, name: 'Test' }), [200, { subscribed: true }]);
  }
  assert.equal(database.prepare('SELECT count(*) AS total FROM subscribers').get()?.total, 1);
});
