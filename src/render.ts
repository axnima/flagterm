import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { chooseOption } from './menu.ts';

const blueprint = 'https://render.com/deploy?repo=https://github.com/axnima/flagterm';

export function renderOrigin(input: string) {
  const url = URL.parse(input.trim());
  if (!url || url.protocol !== 'https:' || !/^[a-z0-9-]+\.onrender\.com$/.test(url.hostname) ||
    url.port || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('Enter the HTTPS .onrender.com service URL from your Render dashboard.');
  }
  return url.origin;
}

export async function renderReady(origin: string, request = fetch) {
  const response = await request(new URL('/health/liveness/', origin), {
    signal: AbortSignal.timeout(15_000),
    redirect: 'error'
  });
  await response.body?.cancel();
  return response.ok;
}

export async function deployRender(ask: (prompt: string) => Promise<string>) {
  const action = await chooseOption('Render', ['Deploy a new instance', 'Connect to an existing instance', 'Cancel']);
  if (action === 'Cancel') return;
  if (action === 'Deploy a new instance') {
    const opener = process.platform === 'win32' ? ['rundll32.exe', 'url.dll,FileProtocolHandler']
      : process.platform === 'darwin' ? ['open'] : ['xdg-open'];
    const [command, ...args] = opener;
    const browser = spawn(command, [...args, blueprint], { detached: true, stdio: 'ignore', windowsHide: true });
    browser.on('error', () => {});
    browser.unref();
    console.log(`Sign in to Render in your browser and review the Blueprint. If it does not open, use this link:\n${blueprint}\n
Confirm both the web service and PostgreSQL are on the Free plan.
Enter FLAGTERM_ADMIN_EMAIL and a FLAGTERM_ADMIN_PASSWORD of at least 16 characters, then deploy.
Free PostgreSQL expires after 30 days. The public web service can sleep when idle.
Render can charge for usage beyond included bandwidth or build limits if a payment method is on file.
Wait for Render to show the service URL, then paste it here.`);
  }

  let origin: string;
  for (;;) {
    const input = await ask('Render service URL (blank to cancel): ');
    if (!input.trim()) return;
    try {
      origin = renderOrigin(input);
      break;
    } catch (error) {
      console.log((error as Error).message);
    }
  }

  for (;;) {
    console.log('Waiting for Render to finish migrations and start Flagsmith (up to 15 minutes)…');
    const started = Date.now();
    let lastUpdate = started;
    while (Date.now() - started < 15 * 60_000) {
      if (await renderReady(origin).catch(() => false)) return { origin };
      if (Date.now() - lastUpdate >= 30_000) {
        lastUpdate = Date.now();
        console.log(`Still waiting for Flagsmith · ${Math.floor((lastUpdate - started) / 1000)}s. Check the service's Events and Logs pages for progress.`);
      }
      await sleep(3000);
    }
    console.log('Flagsmith did not pass its health check. Check the Render service logs and verify the pasted URL.');
    if (await chooseOption('Render readiness check', ['Retry', 'Cancel']) === 'Cancel') return;
  }
}
