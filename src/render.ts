import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { chooseOption } from './menu.ts';

const blueprint = 'https://render.com/deploy?repo=https://github.com/axnima/flagterm';
const dashboard = 'https://dashboard.render.com/';
type Ask = (prompt: string) => Promise<string>;

function openRenderPage(url: string) {
  const opener = process.platform === 'win32' ? ['rundll32.exe', 'url.dll,FileProtocolHandler']
    : process.platform === 'darwin' ? ['open'] : ['xdg-open'];
  const [command, ...args] = opener;
  const browser = spawn(command, [...args, url], { detached: true, stdio: 'ignore', windowsHide: true });
  browser.on('error', () => {});
  browser.unref();
}

function runRenderCli(args: string[]) {
  const env = { ...process.env };
  delete env.RENDER_API_KEY;
  return new Promise<void>((resolve, reject) => {
    const cli = spawn('render', args, { stdio: 'inherit', env });
    cli.once('error', error => reject((error as NodeJS.ErrnoException).code === 'ENOENT'
      ? new Error('Install the Render CLI and try again. https://render.com/docs/cli#1-install-or-upgrade')
      : error));
    cli.once('close', code => {
      if (code === 0) resolve();
      else reject(new Error('Render CLI could not complete the command. See its output above.'));
    });
  });
}

export async function manageRender(ask: Ask, select = chooseOption, run = runRenderCli) {
  const action = await select('Manage Render', [
    'Cancel a deploy', 'Delete a web service', 'Delete PostgreSQL', 'Open Render dashboard', 'Back'
  ]);
  if (action === 'Back') return;
  if (action === 'Open Render dashboard') {
    openRenderPage(dashboard);
    console.log('Use the dashboard to suspend or resume a web service or disconnect a Blueprint. ' + dashboard);
    return;
  }

  await run(['login']);
  const database = action === 'Delete PostgreSQL';
  await run(database ? ['pg', 'list', '--output', 'text'] : ['services', '--output', 'text']);
  const id = (await ask(database ? 'PostgreSQL ID (blank to cancel): ' : 'Web service ID (blank to cancel): ')).trim();
  if (!id) return;
  if (!(database ? /^dpg-[a-z0-9]+$/ : /^srv-[a-z0-9]+$/).test(id)) {
    throw new Error('Enter the exact resource ID from the Render CLI output.');
  }

  let args: string[];
  let confirmation: string;
  if (action === 'Cancel a deploy') {
    await run(['deploys', 'list', id, '--output', 'text']);
    const deploy = (await ask('Deploy ID (blank to go back): ')).trim();
    if (!deploy) return;
    if (!/^dep-[a-z0-9]+$/.test(deploy)) throw new Error('Enter the exact deploy ID from the Render CLI output.');
    args = ['deploys', 'cancel', id, deploy];
    confirmation = `Cancel deploy ${deploy} for ${id}?`;
  } else {
    args = [database ? 'pg' : 'services', 'delete', id];
    await run([...args, '--output', 'text']);
    console.log('Disconnect the Blueprint in Render before deleting its resources to prevent a later sync from recreating them.');
    confirmation = database ? `Delete ${id} and permanently lose its Flagsmith data?` : `Delete web service ${id}?`;
  }
  if (await select(confirmation, ['Back', action]) === action) await run([...args, '--confirm', '--output', 'text']);
}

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

export async function deployRender(ask: Ask) {
  const action = await chooseOption('Render', ['Deploy a new instance', 'Connect to an existing instance', 'Manage an existing deployment', 'Cancel']);
  if (action === 'Cancel') return;
  if (action === 'Manage an existing deployment') return manageRender(ask);
  if (action === 'Deploy a new instance') {
    openRenderPage(blueprint);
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
