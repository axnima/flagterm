import assert from 'node:assert/strict';
import test from 'node:test';
import { renderOrigin, renderReady } from '../src/render.ts';

test('accepts only an HTTPS Render service origin as the sign-in target', () => {
  assert.equal(renderOrigin(' https://flagterm-example.onrender.com/ '), 'https://flagterm-example.onrender.com');
  for (const invalid of [
    'http://demo.onrender.com', 'https://demo.onrender.com.example.com',
    'https://fake@demo.onrender.com', 'https://dashboard.render.com',
    'https://demo.onrender.com/other'
  ]) assert.throws(() => renderOrigin(invalid), /Render dashboard/);
});

test('checks the actual Flagsmith health route and waits on cold starts', async () => {
  const origin = 'https://flagterm-example.onrender.com';
  const request = async (url: URL, init: RequestInit) => {
    assert.equal(url.href, origin + '/health/liveness/');
    assert.equal(init.redirect, 'error');
    return new Response(null, { status: 503 });
  };
  assert.equal(await renderReady(origin, request), false);
  assert.equal(await renderReady(origin, async () => new Response('ok')), true);
});
