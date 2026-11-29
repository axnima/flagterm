import assert from 'node:assert/strict';
import test from 'node:test';
import { manageRender, renderOrigin, renderReady } from '../src/render.ts';
import type { chooseOption } from '../src/menu.ts';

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

test('logs in through the CLI and previews database deletion before confirmation', async () => {
  const calls: string[][] = [];
  const run = async (args: string[]) => { calls.push(args); };
  let confirm = false;
  const select: typeof chooseOption = async (prompt, options) => prompt === 'Manage Render'
    ? options[2] : options[confirm ? 1 : 0];

  await manageRender(async () => 'dpg-test', select, run);
  const preview = [
    ['login'], ['pg', 'list', '--output', 'text'], ['pg', 'delete', 'dpg-test', '--output', 'text']
  ];
  assert.deepEqual(calls, preview);

  confirm = true;
  await manageRender(async () => 'dpg-test', select, run);
  assert.deepEqual(calls.slice(preview.length), [...preview, ['pg', 'delete', 'dpg-test', '--confirm', '--output', 'text']]);
});

test('cancels only the selected deploy after confirmation', async () => {
  const calls: string[][] = [];
  const ids = ['srv-test', 'dep-test'];
  const select: typeof chooseOption = async (prompt, options) => options[prompt === 'Manage Render' ? 0 : 1];
  await manageRender(async () => ids.shift()!, select, async args => { calls.push(args); });
  assert.deepEqual(calls, [
    ['login'], ['services', '--output', 'text'], ['deploys', 'list', 'srv-test', '--output', 'text'],
    ['deploys', 'cancel', 'srv-test', 'dep-test', '--confirm', '--output', 'text']
  ]);
});
