import { execFileSync } from 'node:child_process';
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import { Writable } from 'node:stream';
import { startLocal } from './local.ts';
import { configureDemo, demoProjectName, localFlagsmithUrl, signupFlag } from './setup.ts';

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

async function main() {
  const args = process.argv.slice(2);
  if (args.length > 1 || args.some(arg => !['--check', '--yes'].includes(arg))) {
    throw new Error('Usage: npm start [-- --check | --yes]');
  }
  if (args.includes('--check')) return checkDocker();

  const hosted = process.env.FLAGTERM_FLAGSMITH_URL?.trim();
  const url = new URL(hosted || localFlagsmithUrl);
  if (hosted && (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash)) {
    throw new Error('Set FLAGTERM_FLAGSMITH_URL to the HTTPS origin of your self-hosted Flagsmith instance.');
  }
  if (!hosted) checkDocker();
  if (!args.includes('--yes')) {
    if (!stdin.isTTY || !stdout.isTTY) throw new Error('Use --check for diagnostics or --yes for unattended setup.');
    const prompt = createInterface({ input: stdin, output: stdout });
    try {
      const action = hosted ? `Set up the demo on ${url.origin}` : 'Start the local Flagsmith stack and set up the signup demo';
      const answer = await prompt.question(action + '? [Y/n] ');
      if (!['', 'y', 'yes'].includes(answer.trim().toLowerCase())) return;
    } finally {
      prompt.close();
    }
  }
  const { startDemo } = await import('../demo/server.ts');
  if (!hosted) await startLocal();
  const environmentKey = await configureDemo(url.origin, getCredentials);
  console.log(`Flagsmith dashboard: ${url.origin}`);
  console.log(`Open ${demoProjectName} → Development and toggle ${signupFlag}. Refresh the demo to see the other flow.`);
  await startDemo(environmentKey, new URL('/api/v1/flags/', url).href);
}

if (import.meta.main) {
  main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
