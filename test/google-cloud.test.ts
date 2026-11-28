import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { chooseOption, provision, startupScript } from '../src/google-cloud.ts';

test('the menu retries invalid input and supports its default choice', async () => {
  const answers = ['0', ''];
  const choice = await chooseOption(async () => answers.shift()!, 'Hosting', ['Google Cloud', 'Exit']);
  assert.equal(choice, 'Google Cloud');
  assert.equal(answers.length, 0);
});

test('the VM bootstrap keeps credentials on the VM and reuses the Compose database', () => {
  const compose = readFileSync(new URL('../compose.yaml', import.meta.url), 'utf8');
  const script = startupScript(compose);
  assert.match(script, /if \[ ! -f \.env\.flagterm \]/);
  assert.match(script, /openssl rand -hex 32/);
  assert.match(script, /"8000:8000"/);
  assert.match(script, /pgdata:\/var\/lib\/postgresql\/data/);
  assert.match(script, /API_URL: http:\/\/127\.0\.0\.1:18000\/api\/v1\//);
});

test('provisions an IAP-only VM and reuses it on rerun', () => {
  const config = { project: 'test-project', zone: 'us-central1-a', machine: 'e2-medium' };
  const created = new Set<string>();
  const calls: string[][] = [];
  const run = (args: string[]) => {
    calls.push(args);
    const action = args.findIndex(arg => ['describe', 'create'].includes(arg));
    if (action < 0) return '';
    const resource = args.slice(0, action).join(' ');
    if (args[action] === 'create') {
      created.add(resource);
      return '';
    }
    if (!created.has(resource)) throw new Error('Resource was not found');
    return args.includes('--format=value(status)') ? 'RUNNING' : 'Managed by Flagterm';
  };
  assert.equal(provision(run, config, '/tmp/startup.sh'), 'flagterm-us-central1-a');
  assert.equal(provision(run, config, '/tmp/startup.sh'), 'flagterm-us-central1-a');
  assert.equal(calls.filter(args => args.includes('create')).length, 4);
  const firewall = calls.find(args => args.includes('firewall-rules') && args.includes('create'));
  assert.ok(firewall?.includes('--source-ranges=35.235.240.0/20'));
  assert.ok(firewall.includes('--allow=tcp:8000'));
  const instance = calls.find(args => args.includes('instances') && args.includes('create'));
  assert.ok(instance?.includes('--metadata-from-file=startup-script=/tmp/startup.sh'));
  assert.ok(instance.includes('--no-service-account'));
});
