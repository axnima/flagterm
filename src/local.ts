import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const compose = ['compose', '-f', fileURLToPath(new URL('../compose.yaml', import.meta.url)), '--env-file', '.env.flagterm'];

export function ensureSecrets(path: string) {
  const keys = ['FLAGTERM_DB_PASSWORD', 'FLAGTERM_APP_SECRET', 'FLAGTERM_WAREHOUSE_SECRET'];
  const contents = keys.map(key => key + '=' + randomBytes(32).toString('hex')).join('\n');
  try {
    writeFileSync(path, contents + '\n', { flag: 'wx', mode: 0o600 });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
  }
}

export async function startLocal() {
  ensureSecrets('.env.flagterm');
  execFileSync('docker', [...compose, 'up', '-d'], { stdio: 'inherit' });
  console.log('Waiting for the Flagsmith API…');
  for (let attempt = 0; attempt < 60; attempt++) {
    try {
      const response = await fetch('http://127.0.0.1:8000/health/liveness/', {
        signal: AbortSignal.timeout(2000), redirect: 'error'
      });
      await response.body?.cancel();
      if (response.status === 200) return;
    } catch {
      // The API may still be starting.
    }
    await sleep(1000);
  }
  throw new Error('Flagsmith did not become healthy. Inspect the flagterm-flagsmith-1 and flagterm-migrate-db-1 container logs.');
}

export function stopLocal() {
  execFileSync('docker', [...compose, 'down'], { stdio: 'inherit' });
}
