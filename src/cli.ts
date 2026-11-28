import { execFileSync } from 'node:child_process';
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import { startLocal } from './local.ts';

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

async function main() {
  console.log('Flagterm · Local Docker setup');
  const args = process.argv.slice(2);
  if (args.length > 1 || args.some(arg => !['--check', '--yes'].includes(arg))) {
    throw new Error('Usage: npm start [-- --check | --yes]');
  }
  checkDocker();
  if (args.includes('--check')) return;
  if (!args.includes('--yes')) {
    if (!stdin.isTTY || !stdout.isTTY) throw new Error('Use --check for diagnostics or --yes to start the local stack.');
    const prompt = createInterface({ input: stdin, output: stdout });
    try {
      const answer = await prompt.question('Start Flagsmith and PostgreSQL on this computer? [Y/n] ');
      if (!['', 'y', 'yes'].includes(answer.trim().toLowerCase())) return;
    } finally {
      prompt.close();
    }
  }
  await startLocal();
  console.log('Flagsmith is ready. Open http://localhost:8000 to sign in or create your first admin account.');
}

if (import.meta.main) {
  main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
