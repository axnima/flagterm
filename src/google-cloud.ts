import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

type Ask = (question: string) => Promise<string>;
type Run = (args: string[]) => string;
type Deployment = { project: string; zone: string; machine: string };
export const cloudFlagsmithUrl = 'http://127.0.0.1:18000';
const cliDocs = 'https://docs.cloud.google.com/sdk/docs/install-sdk';

function command(file: string, args: string[], interactive = false) {
  return execFileSync(file, args, {
    encoding: 'utf8',
    stdio: interactive ? 'inherit' : ['ignore', 'pipe', 'pipe']
  });
}

async function googleCli(ask: Ask) {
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
  if (!/^y(es)?$/i.test((await ask('Install the Google Cloud CLI from Google in your home directory? [y/N] ')).trim())) return;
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

export function provision(run: Run, { project, zone, machine }: Deployment, startupFile: string) {
  const region = zone.slice(0, -2);
  const name = `flagterm-${zone}`;
  const marker = 'Managed by Flagterm';
  const target = ['--project=' + project, '--quiet'];

  function ensure(resource: string, label: string, scope: string[], config: string[]) {
    const args = ['compute', ...resource.split(' ')];
    let existing: string;
    try {
      existing = run([...args, 'describe', name, ...scope, ...target, '--format=value(description)']).trim();
    } catch (error) {
      if (!/was not found|notFound|HTTPError 404/i.test(String(error))) throw error;
      console.log(`Creating ${label}…`);
      run([...args, 'create', name, ...scope, ...config, '--description=' + marker, ...target]);
      return;
    }
    if (existing !== marker) throw new Error(`A resource named ${name} already exists outside Flagterm. Use another project or zone.`);
    console.log(`Reusing ${label}.`);
  }

  run(['services', 'enable', 'compute.googleapis.com', 'iap.googleapis.com', ...target]);
  ensure('networks', 'the private VPC', [], ['--subnet-mode=custom']);
  ensure('networks subnets', 'the subnet', ['--region=' + region],
    ['--network=' + name, '--range=10.48.0.0/24']);
  ensure('firewall-rules', 'the IAP firewall rule', [], [
    '--network=' + name, '--allow=tcp:8000', '--source-ranges=35.235.240.0/20', '--target-tags=' + name
  ]);
  ensure('instances', 'the Flagsmith VM', ['--zone=' + zone], [
    '--subnet=' + name, '--tags=' + name, '--machine-type=' + machine,
    '--image-family=ubuntu-2404-lts-amd64', '--image-project=ubuntu-os-cloud',
    '--boot-disk-size=20GB', '--boot-disk-type=pd-standard', '--no-service-account', '--no-scopes',
    '--metadata=block-project-ssh-keys=TRUE', '--metadata-from-file=startup-script=' + startupFile
  ]);
  const status = run(['compute', 'instances', 'describe', name, '--zone=' + zone, ...target, '--format=value(status)']).trim();
  if (status === 'TERMINATED') run(['compute', 'instances', 'start', name, '--zone=' + zone, ...target]);
  return name;
}

export async function chooseOption<T>(ask: Ask, question: string, options: readonly T[], label: (option: T) => string = String) {
  console.log(question);
  options.forEach((option, index) => console.log(`  ${index + 1}) ${label(option)}`));
  for (;;) {
    const answer = (await ask('Choose a number [1]: ')).trim() || '1';
    const option = options[Number(answer) - 1];
    if (/^\d+$/.test(answer) && option !== undefined) return option;
    console.log(`Enter a number from 1 to ${options.length}.`);
  }
}

export async function deployGoogleCloud(ask: Ask) {
  const file = await googleCli(ask);
  if (!file) return;
  const run: Run = args => command(file, args);
  if (await chooseOption(ask, 'Google Cloud sign-in', ['Sign in with Google', 'Use an existing Google Cloud CLI session']) === 'Sign in with Google') {
    console.log('Finish signing in on the Google page, then return here.');
    command(file, ['auth', 'login'], true);
  }
  const account = run(['auth', 'list', '--filter=status:ACTIVE', '--format=value(account)']).trim();
  if (!account) throw new Error('Google Cloud has no active account. Run the wizard again and choose Sign in with Google.');
  console.log(`Signed in as ${account}`);
  const projects = JSON.parse(run(['projects', 'list', '--filter=lifecycleState:ACTIVE', '--format=json(projectId,name)'])) as
    { projectId: string; name: string }[];
  if (!projects.length) {
    throw new Error('Create a project and link a billing account at https://console.cloud.google.com/projectcreate, then rerun Flagterm.');
  }
  const { projectId: project } = await chooseOption(ask, 'Choose a Google Cloud project with billing enabled', projects,
    entry => `${entry.name} (${entry.projectId})`);
  const zone = await chooseOption(ask, 'Choose a VM location', ['us-central1-a', 'asia-south1-a', 'europe-west1-b']);
  const machine = await chooseOption(ask, 'Choose VM size', ['e2-medium', 'e2-standard-2'],
    size => size === 'e2-medium' ? 'e2-medium (4 GB RAM)' : 'e2-standard-2 (8 GB RAM)');
  console.log(`\nProject ${project} · ${zone} · ${machine}\nFlagterm will create or reuse a VM with a 20 GB disk, outbound IPv4, and an IAP-only firewall rule. Compute, disk and networking may incur charges.\nGoogle Cloud pricing: https://cloud.google.com/compute/vm-instance-pricing`);
  if (!/^y(es)?$/i.test((await ask('Deploy to this project? [y/N] ')).trim())) return;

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
    name = provision(run, { project, zone, machine }, script);
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }

  console.log('Opening an authenticated tunnel and waiting for Flagsmith. First boot may take several minutes.');
  const tunnel = spawn(file, ['compute', 'start-iap-tunnel', name, '8000',
    '--local-host-port=127.0.0.1:18000', '--iap-tunnel-disable-connection-check',
    '--project=' + project, '--zone=' + zone, '--quiet'], { stdio: ['ignore', 'pipe', 'pipe'] });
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
  tunnel.once('exit', () => { tunnelError = new Error('Google Cloud tunnel ended. ' + details.trim()); });
  try {
    const deadline = Date.now() + 480_000;
    while (Date.now() < deadline) {
      if (tunnelError) throw tunnelError;
      if (listening) {
        const health = await fetch(cloudFlagsmithUrl + '/health/liveness/', { signal: AbortSignal.timeout(3000) })
          .catch(() => undefined);
        await health?.body?.cancel();
        if (health?.ok && !tunnelError) {
          return { origin: cloudFlagsmithUrl, close: () => tunnel.kill() };
        }
      }
      await sleep(2500);
    }
    throw new Error('Flagsmith did not become healthy before the timeout.');
  } catch (error) {
    tunnel.kill();
    throw new Error(`${error instanceof Error ? error.message : String(error)}\nInspect the VM startup log with:\n${file} compute instances get-serial-port-output ${name} --project=${project} --zone=${zone}\nFor tunnel permissions see https://docs.cloud.google.com/iap/docs/using-tcp-forwarding`);
  }
}
