import { lstatSync, mkdirSync, unlinkSync } from 'node:fs';
import { createConnection, createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

function controlPath() {
  const uid = process.getuid?.();
  if (uid === undefined) return;
  const directory = join(tmpdir(), `flagterm-${uid}`);
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const info = lstatSync(directory);
  if (!info.isDirectory() || info.uid !== uid || (info.mode & 0o077) !== 0) {
    throw new Error('The Flagterm control directory must be private to your user account.');
  }
  return join(directory, 'demo.sock');
}

export async function closeLocalDemo() {
  const path = controlPath();
  if (!path) return false;
  return new Promise<boolean>((resolve, reject) => {
    const socket = createConnection(path);
    socket.setTimeout(10_000, () => socket.destroy(new Error('The local demo did not respond to the stop request.')));
    let reply = '';
    socket.on('data', chunk => { reply += chunk; });
    socket.once('end', () => {
      if (reply === 'stopped') resolve(true);
      else reject(new Error('The local demo could not complete shutdown.'));
    });
    socket.once('error', (error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT' || error.code === 'ECONNREFUSED') resolve(false);
      else reject(error);
    });
  });
}

export async function registerDemoShutdown(stop: () => Promise<void>) {
  const path = controlPath();
  if (!path) return;
  try {
    if (lstatSync(path).isSocket()) unlinkSync(path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }

  // The demo already owns its HTTP port, so only one process can register.
  const controller = createServer(socket => {
    socket.on('error', () => {});
    void shutdown().then(() => socket.end('stopped'), () => socket.end('failed'));
  });
  let stopping: Promise<void> | undefined;
  function shutdown() {
    if (!stopping) {
      controller.close();
      process.off('SIGINT', onSignal);
      process.off('SIGTERM', onSignal);
      stopping = stop();
    }
    return stopping;
  }
  function onSignal() {
    void shutdown().catch(error => {
      console.error(error.message);
      process.exitCode = 1;
    });
  }
  await new Promise<void>((resolve, reject) => {
    controller.once('error', reject);
    controller.listen(path, resolve);
  });
  process.once('SIGINT', onSignal);
  process.once('SIGTERM', onSignal);
}
