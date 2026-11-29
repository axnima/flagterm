import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { waitForHostedFlagsmith } from './hosted.ts';
import { chooseOption } from './menu.ts';

const service = 'flagterm-flagsmith';
const dashboard = 'https://railway.com/dashboard';
const install = 'https://docs.railway.com/cli#installing-the-cli';
type Credentials = { email: string; password: string };
type Run = (args: string[], options?: { capture?: boolean; input?: string }) => Promise<string>;

export function railwayOrigin(input: string) {
  const url = URL.parse(input.trim());
  if (!url || url.protocol !== 'https:' || !/^[a-z0-9-]+\.up\.railway\.app$/.test(url.hostname) ||
      url.port || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('Enter the HTTPS *.up.railway.app service URL from Railway.');
  }
  return url.origin;
}

function railwayCli(cwd: string): Run {
  const env = { ...process.env };
  for (const key of ['RAILWAY_TOKEN', 'RAILWAY_API_TOKEN', 'FLAGTERM_ADMIN_EMAIL', 'FLAGTERM_ADMIN_PASSWORD']) delete env[key];
  return (args, { capture = false, input } = {}) => new Promise((resolve, reject) => {
    const child = spawn('railway', args, {
      cwd, env, stdio: [input === undefined ? 'inherit' : 'pipe', capture ? 'pipe' : 'inherit', 'inherit']
    });
    let output = '';
    child.stdout?.setEncoding('utf8').on('data', chunk => { output += chunk; });
    child.stdin?.on('error', reject);
    child.stdin?.end(input);
    child.once('error', error => reject((error as NodeJS.ErrnoException).code === 'ENOENT'
      ? new Error('Install the Railway CLI, then rerun Flagterm. ' + install) : error));
    child.once('close', code => {
      if (code === 0) resolve(output.trim());
      else reject(new Error(`Railway CLI failed while running ${args.slice(0, 2).join(' ')}. See its output above.`));
    });
  });
}

async function deployService(run: Run) {
  const result = JSON.parse(await run(['domain', '--service', service, '--port', '8000', '--json'], { capture: true }));
  const address = result.domain ?? result.domains?.find((url: string) => url.endsWith('.up.railway.app'));
  if (typeof address !== 'string') throw new Error('Railway did not return a generated service domain. Check Networking in the service dashboard.');
  const origin = railwayOrigin(address);
  console.log('Railway service URL: ' + origin);
  await run(['up', 'image', '--path-as-root', '--service', service]);
  return origin;
}

export async function provisionRailway(run: Run, { email, password }: Credentials) {
  if (!/^[^\s@]+@[^\s@]+$/.test(email)) throw new Error('Enter a valid Flagsmith admin email.');
  if (password.length < 16 || /[\r\n]$/.test(password)) {
    throw new Error('Choose a Flagsmith admin password with at least 16 characters and no trailing line break.');
  }
  await run(['init', '--name', 'flagterm']);
  console.log('Adding Railway PostgreSQL. Keep the project link printed above for recovery or cleanup.');
  const { serviceName } = JSON.parse(await run(['add', '--database', 'postgres', '--json'], { capture: true }));
  if (typeof serviceName !== 'string' || !serviceName) throw new Error('Railway did not return the PostgreSQL service name.');
  await run(['add', '--service', service, '--json'], { capture: true });
  const target = ['--service', service, '--skip-deploys'];
  await run(['variable', 'set', ...target,
    'DATABASE_URL=${{' + serviceName + '.DATABASE_URL}}', 'PORT=8000',
    'GUNICORN_WORKERS=1', 'GUNICORN_THREADS=2', 'TASK_RUN_METHOD=SYNCHRONOUSLY',
    'USE_POSTGRES_FOR_ANALYTICS=true', 'PREVENT_SIGNUP=true',
    'ALLOW_REGISTRATION_WITHOUT_INVITE=false', 'ALLOW_ADMIN_INITIATION_VIA_URL=false']);
  for (const [key, value] of Object.entries({
    DJANGO_SECRET_KEY: randomBytes(32).toString('hex'),
    WAREHOUSE_CREDENTIALS_SECRET: randomBytes(32).toString('hex'),
    FLAGTERM_ADMIN_EMAIL: email,
    FLAGTERM_ADMIN_PASSWORD: password
  })) {
    await run(['variable', 'set', key, '--stdin', ...target], { input: value });
  }
  return deployService(run);
}

export async function deployRailway(ask: (prompt: string) => Promise<string>, getAdmin: () => Promise<Credentials>) {
  const action = await chooseOption('Railway', [
    'Deploy a new instance', 'Connect to an existing instance', 'Redeploy Flagsmith',
    'Stop Flagsmith', 'Delete a Flagterm project', 'Cancel'
  ]);
  if (action === 'Cancel') return;
  if (action === 'Connect to an existing instance') {
    for (;;) {
      const input = await ask('Railway service URL (blank to cancel): ');
      if (!input.trim()) return;
      let origin: string;
      try {
        origin = railwayOrigin(input);
      } catch (error) {
        console.log((error as Error).message);
        continue;
      }
      if (await waitForHostedFlagsmith(origin, 'Railway')) return { origin };
      return;
    }
  }

  if (action === 'Deploy a new instance' && await chooseOption(
    'Create a Railway project with Flagsmith and persistent PostgreSQL? Resource usage counts toward your plan.',
    ['Cancel', 'Continue']
  ) !== 'Continue') return;

  const cwd = mkdtempSync(join(tmpdir(), 'flagterm-railway-'));
  const run = railwayCli(cwd);
  try {
    await run(['--version'], { capture: true });
    if (!await run(['whoami'], { capture: true }).then(() => true, () => false)) await run(['login']);

    if (action === 'Delete a Flagterm project') {
      console.log('Select the dedicated Flagterm project. Deleting it permanently removes every service and database in that project.');
      await run(['delete']);
      return;
    }

    if (action !== 'Deploy a new instance') {
      console.log('Select the Railway project and environment where Flagterm was deployed.');
      await run(['link']);
      await run(['status']);
      if (action === 'Stop Flagsmith') {
        console.log('Railway will ask you to confirm removal of the Flagsmith deployment. PostgreSQL stays in place and can still use resources.');
        await run(['down', '--service', service]);
        return;
      }
      if (await chooseOption('Redeploy Flagsmith to the linked Railway project and environment?', ['Cancel', 'Redeploy']) !== 'Redeploy') return;
    }

    const image = join(cwd, 'image');
    mkdirSync(image);
    for (const [source, name] of [['render/Dockerfile', 'Dockerfile'], ['render/start.sh', 'start.sh'], ['railway.toml', 'railway.toml']]) {
      copyFileSync(new URL('../deploy/' + source, import.meta.url), join(image, name));
    }
    const credentials = action === 'Deploy a new instance' ? await getAdmin() : undefined;
    const origin = credentials ? await provisionRailway(run, credentials) : await deployService(run);
    if (await waitForHostedFlagsmith(origin, 'Railway')) return { origin, credentials };
  } catch (error) {
    throw new Error(`${(error as Error).message}\nIf Railway already created the project, use the project link above or open ${dashboard} to review it before retrying.`);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}
