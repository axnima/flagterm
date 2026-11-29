import { setTimeout as sleep } from 'node:timers/promises';
import { chooseOption } from './menu.ts';

export async function hostedReady(origin: string, request = fetch) {
  const response = await request(new URL('/health/liveness/', origin), {
    signal: AbortSignal.timeout(15_000),
    redirect: 'error'
  });
  await response.body?.cancel();
  return response.ok;
}

export async function waitForHostedFlagsmith(origin: string, provider: string) {
  for (;;) {
    console.log(`Waiting for ${provider} to start Flagsmith (up to 15 minutes)…`);
    const started = Date.now();
    let lastUpdate = started;
    while (Date.now() - started < 15 * 60_000) {
      if (await hostedReady(origin).catch(() => false)) return true;
      if (Date.now() - lastUpdate >= 30_000) {
        lastUpdate = Date.now();
        console.log(`Still waiting for Flagsmith · ${Math.floor((lastUpdate - started) / 1000)}s. Check the deployment logs for progress.`);
      }
      await sleep(3000);
    }
    console.log('Flagsmith did not pass its health check. Check the deployment logs and service URL.');
    if (await chooseOption(provider + ' readiness check', ['Retry', 'Cancel']) === 'Cancel') return false;
  }
}
