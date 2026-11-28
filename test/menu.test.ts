import assert from 'node:assert/strict';
import { PassThrough } from 'node:stream';
import test from 'node:test';
import type { ReadStream, WriteStream } from 'node:tty';
import { chooseOption, MenuCancelled } from '../src/menu.ts';

test('arrow keys highlight choices, Enter selects, and Esc restores terminal mode', async () => {
  const rawModes: boolean[] = [];
  const input = Object.assign(new PassThrough(), {
    isRaw: false,
    setRawMode(raw: boolean) { this.isRaw = raw; rawModes.push(raw); return this; }
  }) as unknown as ReadStream;
  const output = new PassThrough() as unknown as WriteStream;
  let rendered = '';
  output.on('data', chunk => { rendered += chunk; });
  const choices = ['Google Cloud', 'Render', 'Railway'];
  const selection = chooseOption('Hosting', choices, String, input, output);
  input.write('\u001b[B');
  input.write('\u001b[B');
  input.write('\u001b[A');
  input.write('\r');
  assert.equal(await selection, 'Render');
  assert.match(rendered, /❯ Render/);

  const cancelled = chooseOption('Hosting', choices, String, input, output);
  input.emit('keypress', '', { name: 'escape' });
  await assert.rejects(cancelled, MenuCancelled);
  assert.deepEqual(rawModes, [true, false, true, false]);
  assert.equal(input.listenerCount('keypress'), 0);
});
