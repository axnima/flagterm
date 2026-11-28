import { execFile, execFileSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { chooseOption } from './menu.ts';
import { promisify } from 'node:util';

type Ask = (question: string) => Promise<string>;
type Run = (args: string[]) => string;
type Deployment = { project: string; zone: string; machine: string };
export const cloudFlagsmithUrl = 'http://127.0.0.1:18000';
const managedDescription = 'Managed by Flagterm';
const cliDocs = 'https://docs.cloud.google.com/sdk/docs/install-sdk';

function command(file: string, args: string[], interactive = false) {
  return execFileSync(file, args, {
    encoding: 'utf8',
    stdio: interactive ? 'inherit' : ['ignore', 'pipe', 'pipe']
  });
}

const runFile = promisify(execFile);
const setupEstimate = 'Allow about 10 minutes for a first deployment after confirmation.';
const bootTimeout = 8 * 60 * 1000;

async function showProgress<T>(label: string, operation: () => Promise<T>) {
  const started = Date.now();
  const frames = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];
  let frame = 0;
  const elapsed = () => Math.floor((Date.now() - started) / 1000) + 's';
  console.log(label + '…');
  const timer = process.stdout.isTTY ? setInterval(() => {
    process.stdout.write(`\r${frames[frame++ % frames.length]} ${label} · ${elapsed()}`);
  }, 120) : undefined;
  try {
    const result = await operation();
    if (timer) process.stdout.write('\r\x1b[2K');
    console.log(`✓ ${label} · ${elapsed()}`);
    return result;
  } catch (error) {
    if (timer) process.stdout.write('\r\x1b[2K');
    console.log(`✗ ${label} · ${elapsed()}`);
    throw error;
  } finally {
    clearInterval(timer);
  }
}

async function googleCli() {
  const folder = join(homedir(), '.local', 'share', 'flagterm');
  const sdk = join(folder, 'google-cloud-sdk');
  const bundled = join(sdk, 'bin', 'gcloud');
  for (const file of ['gcloud', bundled]) {
    try {
      command(file, ['--version']);
      return file;
    } catch {
      // Check the next installation location.
    }
  }

  const os = process.platform;
  const arch = { x64: 'x86_64', arm64: 'arm' }[process.arch as 'x64' | 'arm64'];
  if (!['linux', 'darwin'].includes(os) || !arch) {
    throw new Error(`Install the Google Cloud CLI, then rerun Flagterm. ${cliDocs}`);
  }
  if (await chooseOption('Install the Google Cloud CLI in your home directory?', ['Cancel', 'Install']) !== 'Install') return;
  mkdirSync(folder, { recursive: true });
  const staging = mkdtempSync(join(folder, 'gcloud-'));
  try {
    const archive = join(staging, 'sdk.tar.gz');
    console.log('Downloading the Google Cloud CLI…');
    command('curl', ['--fail', '--location', '--output', archive,
      `https://dl.google.com/dl/cloudsdk/channels/rapid/downloads/google-cloud-cli-${os}-${arch}.tar.gz`], true);
    command('tar', ['-xzf', archive, '-C', staging], true);
    const extracted = join(staging, 'google-cloud-sdk');
    command(join(extracted, 'bin', 'gcloud'), ['--version'], true);
    renameSync(extracted, sdk);
    return bundled;
  } catch {
    throw new Error(`Could not install the Google Cloud CLI. Check curl, tar, and Google's Python requirements. ${cliDocs}`);
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
}

export function startupScript(compose: string) {
  const privatePort = '"127.0.0.1:8000:8000"';
  if (!compose.includes(privatePort)) throw new Error('Expected the local Flagsmith port mapping in compose.yaml.');
  const cloudCompose = compose.replace(privatePort, '"8000:8000"')
    .replace('FLAGSMITH_DOMAIN: localhost:8000', `FLAGSMITH_DOMAIN: 127.0.0.1:18000
    API_URL: ${cloudFlagsmithUrl}/api/v1/`);
  return `#!/bin/bash
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive
install -d -m 700 /opt/flagterm
cd /opt/flagterm
if ! docker compose version >/dev/null 2>&1; then
  apt-get -o DPkg::Lock::Timeout=120 update
  apt-get -o DPkg::Lock::Timeout=120 install -y docker.io docker-compose-v2 openssl
fi
systemctl enable --now docker
umask 077
if [ ! -f .env.flagterm ]; then
  for key in FLAGTERM_DB_PASSWORD FLAGTERM_APP_SECRET FLAGTERM_WAREHOUSE_SECRET; do
    printf '%s=%s\\n' "$key" "$(openssl rand -hex 32)"
  done > .env.flagterm.tmp
  mv .env.flagterm.tmp .env.flagterm
fi
cat > compose.yaml <<'FLAGTERM_COMPOSE'
${cloudCompose.trimEnd()}
FLAGTERM_COMPOSE
docker compose --env-file .env.flagterm up -d
`;
}

export async function provision(run: (args: string[]) => Promise<string> | string, { project, zone, machine }: Deployment, startupFile: string) {
  const region = zone.slice(0, -2);
  const name = `flagterm-${zone}`;
  const target = ['--project=' + project, '--quiet'];

  async function ensure(resource: string, label: string, scope: string[], config: string[]) {
    const args = ['compute', ...resource.split(' ')];
    let existing: string;
    try {
      existing = (await run([...args, 'describe', name, ...scope, ...target, '--format=value(description)'])).trim();
    } catch (error) {
      if (!/was not found|notFound|HTTPError 404/i.test(String(error))) throw error;
      await showProgress(`Creating ${label}`, async () => run([...args, 'create', name, ...scope, ...config, '--description=' + managedDescription, ...target]));
      return;
    }
    if (existing !== managedDescription) throw new Error(`A resource named ${name} already exists outside Flagterm. Use another project or zone.`);
    console.log(`Reusing ${label}.`);
  }

  await showProgress('Enabling Compute Engine and IAP', async () => run(['services', 'enable', 'compute.googleapis.com', 'iap.googleapis.com', ...target]));
  await ensure('networks', 'the private VPC', [], ['--subnet-mode=custom']);
  await ensure('networks subnets', 'the subnet', ['--region=' + region],
    ['--network=' + name, '--range=10.48.0.0/24']);
  await ensure('firewall-rules', 'the IAP firewall rule', [], [
    '--network=' + name, '--allow=tcp:8000', '--source-ranges=35.235.240.0/20', '--target-tags=' + name
  ]);
  await ensure('instances', 'the Flagsmith VM', ['--zone=' + zone], [
    '--subnet=' + name, '--tags=' + name, '--machine-type=' + machine,
    '--image-family=ubuntu-2404-lts-amd64', '--image-project=ubuntu-os-cloud',
    '--boot-disk-size=20GB', '--boot-disk-type=pd-standard', '--no-service-account', '--no-scopes',
    '--metadata=block-project-ssh-keys=TRUE', '--metadata-from-file=startup-script=' + startupFile
  ]);
  const status = (await run(['compute', 'instances', 'describe', name, '--zone=' + zone, ...target, '--format=value(status)'])).trim();
  if (status === 'TERMINATED') {
    await showProgress('Starting the existing VM', async () => run(['compute', 'instances', 'start', name, '--zone=' + zone, ...target]));
  }
  return name;
}

export async function waitForBilling(run: Run, project: string, select = chooseOption) {
  for (;;) {
    try {
      const status = JSON.parse(run(['billing', 'projects', 'describe', project, '--format=json', '--quiet']));
      if (status.billingEnabled === true) return true;
      console.log(`Billing is disabled for ${project}. Link an active billing account in Google Cloud Console.`);
    } catch (error) {
      console.log(`Could not check billing for ${project}. Confirm that your account can view billing for the project.\n${String(error)}`);
    }
    console.log(`https://console.cloud.google.com/billing/linkedaccount?project=${encodeURIComponent(project)}`);
    const action = await select('After linking billing, retry the check here', ['Retry billing check', 'Choose another project']);
    if (action === 'Choose another project') return false;
  }
}

type Project = { projectId: string; name: string };

function listProjects(run: Run): Project[] {
  return JSON.parse(run(['projects', 'list', '--filter=lifecycleState:ACTIVE', '--format=json(projectId,name)']));
}

function projectLabel(project: Project) {
  return project.projectId ? `${project.name} (${project.projectId})` : project.name;
}

export async function selectProject(run: Run, ask: Ask, select = chooseOption) {
  const create = { projectId: '', name: 'Create a new project' };
  for (;;) {
    const selection = await select('Google Cloud project', [...listProjects(run), create], projectLabel);
    let project = selection.projectId;
    if (selection === create) {
      const name = (await ask('Project name [Flagterm]: ')).trim() || 'Flagterm';
      const suggestedId = 'flagterm-' + randomBytes(4).toString('hex');
      project = (await ask(`Globally unique project ID [${suggestedId}]: `)).trim() || suggestedId;
      if (!/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(project)) {
        console.log('Use 6–30 lowercase letters, digits, or hyphens. Start with a letter and end with a letter or digit.');
        continue;
      }
      try {
        run(['projects', 'create', project, '--name=' + name, '--quiet']);
        console.log(`Created project ${project}.`);
      } catch (error) {
        console.log(`Could not create ${project}. Check that the ID is available and you have project creation permission.\n${String(error)}`);
        continue;
      }
    }
    if (await waitForBilling(run, project, select)) return project;
  }
}

type Instance = { name: string; zone: string; status: string; description: string };
type CloudRun = (args: string[]) => string | Promise<string>;

export async function stopDeployment(run: CloudRun, project: string, select = chooseOption) {
  const instances: Instance[] = JSON.parse(await run([
    'compute', 'instances', 'list', '--project=' + project, '--quiet', '--format=json(name,zone,status,description)'
  ]));
  const running = instances.filter(instance => instance.description === managedDescription &&
    instance.name === 'flagterm-' + instance.zone.split('/').at(-1) && instance.status === 'RUNNING');
  if (!running.length) {
    console.log('No running Flagterm VMs found in this project.');
    return;
  }

  const instance = await select('Which Flagterm VM should stop?', running, item => item.name);
  const zone = instance.zone.split('/').at(-1);
  console.log('Stopping ends VM compute charges and keeps your Flagsmith data. The boot disk can still incur charges.');
  if (await select(`Stop ${instance.name} in ${project}?`, ['Cancel', 'Stop VM']) !== 'Stop VM') return;

  await showProgress(`Stopping ${instance.name}`, async () =>
    run(['compute', 'instances', 'stop', instance.name, '--zone=' + zone, '--project=' + project, '--quiet']));
  console.log('VM stopped. To resume, select Deploy or resume and choose the same project and zone.');
}

export async function deployGoogleCloud(ask: Ask) {
  const action = await chooseOption('Google Cloud', ['Deploy or resume', 'Stop an existing VM', 'Cancel']);
  if (action === 'Cancel') return;
  const file = await googleCli();
  if (!file) return;
  const run: Run = args => command(file, args);
  const runAsync = async (args: string[]) => (await runFile(file, args, { encoding: 'utf8' })).stdout;
  if (await chooseOption('Google Cloud sign-in', ['Sign in with Google', 'Use an existing Google Cloud CLI session']) === 'Sign in with Google') {
    console.log('Finish signing in on the Google page, then return here.');
    command(file, ['auth', 'login'], true);
  }
  const account = run(['auth', 'list', '--filter=status:ACTIVE', '--format=value(account)']).trim();
  if (!account) throw new Error('Google Cloud has no active account. Run the wizard again and choose Sign in with Google.');
  console.log(`Signed in as ${account}`);
  if (action === 'Stop an existing VM') {
    const projects = listProjects(run);
    if (!projects.length) {
      console.log('No Google Cloud projects available for this account.');
      return;
    }
    const { projectId } = await chooseOption('Project containing your Flagterm VM', projects, projectLabel);
    await stopDeployment(runAsync, projectId);
    return;
  }
  const project = await selectProject(run, ask);
  const zone = await chooseOption('Choose a VM location', ['us-central1-a', 'asia-south1-a', 'europe-west1-b']);
  const machine = await chooseOption('Choose VM size', ['e2-medium', 'e2-standard-2'],
    size => size === 'e2-medium' ? 'e2-medium (4 GB RAM)' : 'e2-standard-2 (8 GB RAM)');
  console.log(`\nProject ${project} · ${zone} · ${machine}\nFlagterm will create or reuse a VM with a 20 GB disk, outbound IPv4, and an IAP-only firewall rule. Compute, disk and networking may incur charges.\nGoogle Cloud pricing: https://cloud.google.com/compute/vm-instance-pricing`);
  console.log(setupEstimate);
  if (await chooseOption('Deploy to this project?', ['Cancel', 'Deploy']) !== 'Deploy') return;
  console.log('Deployment started. Keep this terminal open while Google Cloud creates the VM and starts Flagsmith.');

  const portCheck = createServer();
  await new Promise<void>((resolve, reject) => {
    portCheck.once('error', reject);
    portCheck.listen(18000, '127.0.0.1', () => portCheck.close(() => resolve()));
  }).catch(error => {
    throw new Error(`Cannot open the Flagsmith tunnel on 127.0.0.1:18000. Close the process using that port and retry. ${error.message}`);
  });

  const temporary = mkdtempSync(join(tmpdir(), 'flagterm-'));
  let name: string;
  try {
    const script = join(temporary, 'startup.sh');
    writeFileSync(script, startupScript(readFileSync(new URL('../compose.yaml', import.meta.url), 'utf8')));
    name = await provision(runAsync, { project, zone, machine }, script);
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }

  console.log('Opening the authenticated tunnel. The VM is installing Docker and preparing Flagsmith on first boot.');
  const tunnel = spawn(file, ['compute', 'start-iap-tunnel', name, '8000',
    '--local-host-port=127.0.0.1:18000', '--iap-tunnel-disable-connection-check',
    '--project=' + project, '--zone=' + zone, '--quiet', '--user-output-enabled'], {
    stdio: ['ignore', 'pipe', 'pipe'],
    // gcloud writes the listening notification to Python stdout, which buffers through a pipe.
    env: { ...process.env, PYTHONUNBUFFERED: '1' }
  });
  let listening = false;
  let tunnelError: Error | undefined;
  let details = '';
  const readTunnel = (chunk: Buffer) => {
    details = (details + chunk).slice(-2000);
    if (details.includes('Listening on port')) listening = true;
  };
  tunnel.stdout.on('data', readTunnel);
  tunnel.stderr.on('data', readTunnel);
  tunnel.once('error', error => { tunnelError = error; });
  tunnel.once('close', () => { tunnelError ??= new Error('Google Cloud tunnel ended. ' + details.trim()); });
  let lastCheck = 'The tunnel has not opened yet.';
  try {
    return await showProgress('Waiting for Flagsmith through IAP (up to 8 minutes)', async () => {
      const deadline = Date.now() + bootTimeout;
      while (Date.now() < deadline) {
        if (tunnelError) throw tunnelError;
        if (listening) {
          try {
            const health = await fetch(cloudFlagsmithUrl + '/health/liveness/', {
              signal: AbortSignal.timeout(3000), redirect: 'manual'
            });
            await health.body?.cancel();
            if (health.ok && !tunnelError) {
              return { origin: cloudFlagsmithUrl, close: () => tunnel.kill() };
            }
            lastCheck = `Flagsmith health check returned HTTP ${health.status}.`;
          } catch (error) {
            const cause = error instanceof Error && error.cause instanceof Error ? error.cause.message : String(error);
            lastCheck = `The local tunnel opened, but the health request failed. ${cause}`;
          }
        }
        await sleep(2500);
      }
      const output = details.trim();
      throw new Error(`Flagsmith did not become healthy within 8 minutes.\n${lastCheck}${output ? '\nRecent tunnel output:\n' + output : ''}`);
    });
  } catch (error) {
    tunnel.kill();
    throw new Error(`${error instanceof Error ? error.message : String(error)}\nInspect the VM startup log with:\n${file} compute instances get-serial-port-output ${name} --project=${project} --zone=${zone}\nFor tunnel permissions see https://docs.cloud.google.com/iap/docs/using-tcp-forwarding`);
  }
}
