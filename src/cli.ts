import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import { Writable } from 'node:stream';
import { startLocal, stopLocal } from './local.ts';
import { deployGoogleCloud } from './google-cloud.ts';
import { deployRender } from './render.ts';
import { deployRailway } from './railway.ts';
import { deployAws } from './aws.ts';
import { chooseOption, MenuCancelled } from './menu.ts';
import { closeLocalDemo } from './demo-session.ts';
import { configureDemo, demoProjectName, localFlagsmithUrl, signupHeadlineFlag, signupTopicsFlag } from './setup.ts';

export function checkDocker(run = (args: string[]) =>
  execFileSync('docker', args, { encoding: 'utf8', timeout: 10_000, stdio: ['ignore', 'pipe', 'pipe'] }).trim()
) {
  const checks = [
    { args: ['--version'], label: 'Docker CLI', fix: 'Install Docker from https://docs.docker.com/get-started/get-docker/.' },
    { args: ['compose', 'version', '--short'], label: 'Compose plugin', fix: 'Install the Docker Compose plugin for your platform.' },
    { args: ['info', '--format', '{{.ServerVersion}}'], label: 'Docker engine', fix: 'Start Docker and verify your account can run docker info with the current Docker context.' }
  ];
  for (const { args, label, fix } of checks) {
    try {
      console.log(`  ✓ ${label}: ${run(args)}`);
    } catch (error) {
      throw new Error(`${label} check failed. ${fix}\n${error instanceof Error ? error.message : String(error)}`);
    }
  }
}

async function getCredentials(creatingAdmin: boolean) {
  const email = process.env.FLAGTERM_ADMIN_EMAIL?.trim();
  const password = process.env.FLAGTERM_ADMIN_PASSWORD;
  if (email && password) return { email, password };
  if (!stdin.isTTY || !stdout.isTTY) {
    throw new Error('Set FLAGTERM_ADMIN_EMAIL and FLAGTERM_ADMIN_PASSWORD for unattended setup.');
  }

  let muted = false;
  const output = new Writable({
    write(chunk, _encoding, done) {
      if (muted) done();
      else stdout.write(chunk, done);
    }
  });
  const prompt = createInterface({ input: stdin, output, terminal: true });
  try {
    const address = email || (await prompt.question(creatingAdmin ? 'First admin email: ' : 'Flagsmith email: ')).trim();
    if (!address) throw new Error('Enter an email for the Flagsmith account.');
    if (password) return { email: address, password };
    stdout.write(creatingAdmin ? 'Choose an admin password: ' : 'Flagsmith password: ');
    muted = true;
    const enteredPassword = await prompt.question('');
    if (!enteredPassword) throw new Error('Enter a password for the Flagsmith account.');
    return { email: address, password: enteredPassword };
  } finally {
    if (muted) stdout.write('\n');
    prompt.close();
  }
}

async function pickHosting() {
  async function ask(question: string) {
    const prompt = createInterface({ input: stdin, output: stdout });
    try {
      return await prompt.question(question);
    } finally {
      prompt.close();
    }
  }
  for (;;) {
    const platform = await chooseOption('Where should Flagterm host Flagsmith?', [
      'Google Cloud', 'Render', 'AWS', 'Railway', 'Close the local demo', 'Exit'
    ]);
    if (platform === 'Exit') return;
    if (platform === 'Google Cloud') return deployGoogleCloud(ask);
    if (platform === 'Render') return deployRender(ask);
    if (platform === 'AWS') return deployAws();
    if (platform === 'Railway') return deployRailway(ask, () => getCredentials(true));
    if (platform === 'Close the local demo') {
      console.log(await closeLocalDemo()
        ? 'Local demo closed. Your hosted instance is still managed by its provider.'
        : 'No manageable local demo found. For a demo started with an older Flagterm version, press Ctrl+C in its original terminal.');
      continue;
    }
  }
}

async function main() {
  const args = process.argv.slice(2);
  const usage = `Usage: flagterm [option]

  --local        Run Flagsmith locally with Docker Compose
  --stop-local   Stop the local stack and keep its data
  --check        Check local Docker prerequisites
  --version      Print the installed version
  --help, -h     Show this help

Run flagterm with no options to open the hosting wizard.`;
  if (args.length > 1 || args.some(arg => !['--check', '--yes', '--local', '--stop-local', '--help', '-h', '--version'].includes(arg))) {
    throw new Error(usage);
  }
  if (args.includes('--help') || args.includes('-h')) return console.log(usage);
  if (args.includes('--version')) {
    const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
    return console.log(manifest.version);
  }
  if (args.includes('--check')) return checkDocker();
  if (args.includes('--stop-local')) return stopLocal();

  const hosted = process.env.FLAGTERM_FLAGSMITH_URL?.trim();
  if (!hosted && args.length === 0) {
    if (!stdin.isTTY || !stdout.isTTY) throw new Error('Run the hosting wizard in an interactive terminal.');
    console.log('Flagterm · Host Flagsmith');
    const cloud = await pickHosting();
    if (!cloud) return;
    const close = 'close' in cloud ? cloud.close : undefined;
    if (close) process.once('exit', close);
    try {
      await launchSignup(new URL(cloud.origin), close, 'credentials' in cloud ? cloud.credentials : undefined);
    } catch (error) {
      close?.();
      throw error;
    }
    return;
  }

  const url = new URL(hosted || localFlagsmithUrl);
  if (hosted && (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash)) {
    throw new Error('Set FLAGTERM_FLAGSMITH_URL to the HTTPS origin of your self-hosted Flagsmith instance.');
  }
  if (!hosted) {
    checkDocker();
    await startLocal();
  }
  await launchSignup(url);
}

async function launchSignup(url: URL, closeTunnel?: () => void, credentials?: Awaited<ReturnType<typeof getCredentials>>) {
  const { startDemo } = await import('../demo/server.ts');
  const environmentKey = await configureDemo(url.origin, credentials ? async () => credentials : getCredentials, fetch, Boolean(closeTunnel));
  console.log(`Flagsmith dashboard: ${url.origin}`);
  console.log(`In ${demoProjectName} → Development, edit ${signupHeadlineFlag} or toggle ${signupTopicsFlag} and refresh.`);
  console.log('Beta reader test URL: http://127.0.0.1:4173/?audience=beta');
  await startDemo(environmentKey, new URL('/api/v1/flags/', url).href, closeTunnel);
}

if (import.meta.main) {
  main().catch(error => {
    if (error instanceof MenuCancelled) {
      console.log('Setup cancelled.');
      return;
    }
    console.error(error.message);
    process.exitCode = 1;
  });
}
