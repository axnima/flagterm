import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { provision, selectProject, startupScript, stopDeployment, waitForBilling } from '../src/google-cloud.ts';
import type { chooseOption } from '../src/menu.ts';

test('creates a project from an empty account and retries billing in place', async () => {
  const calls: string[][] = [];
  const choices: string[] = [];
  const select: typeof chooseOption = async (question, options) => {
    choices.push(question);
    return options[0];
  };
  const input = ['Signup demo', 'flagterm-signup-test'];
  let billingChecks = 0;
  const project = await selectProject(args => {
    calls.push(args);
    if (args[1] === 'list') return '[]';
    if (args[1] === 'create') return '';
    return JSON.stringify({ billingEnabled: ++billingChecks === 2 });
  }, async () => input.shift()!, select);
  assert.equal(project, 'flagterm-signup-test');
  assert.equal(billingChecks, 2);
  assert.deepEqual(calls[1], ['projects', 'create', project, '--name=Signup demo', '--quiet']);
  assert.deepEqual(calls[2], ['billing', 'projects', 'describe', project, '--format=json', '--quiet']);
  assert.equal(choices.length, 2);
});

test('billing check lets the user return to project selection', async () => {
  const select: typeof chooseOption = async (_question, options) => options[1];
  assert.equal(await waitForBilling(() => '{"billingEnabled":false}', 'flagterm-test', select), false);
});

test('stops only a selected running Flagterm VM, after confirmation', async () => {
  const item = { name: 'flagterm-us-central1-a', zone: 'projects/demo/zones/us-central1-a',
    status: 'RUNNING', description: 'Managed by Flagterm' };
  const calls: string[][] = [];
  const run = async (args: string[]) => {
    calls.push(args);
    return JSON.stringify([item, { ...item, description: 'Other deployment' }, { ...item, status: 'TERMINATED' }]);
  };
  let confirm = false;
  const select: typeof chooseOption = async (_question, options) => {
    if (typeof options[0] === 'object') {
      assert.deepEqual(options, [item]);
      return options[0];
    }
    return options[confirm ? 1 : 0];
  };
  await stopDeployment(run, 'demo', select);
  assert.equal(calls.length, 1);
  confirm = true;
  await stopDeployment(run, 'demo', select);
  assert.deepEqual(calls.at(-1), [
    'compute', 'instances', 'stop', item.name, '--zone=us-central1-a', '--project=demo', '--quiet'
  ]);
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

test('provisions an IAP-only VM and resumes it without recreating resources', async () => {
  const config = { project: 'test-project', zone: 'us-central1-a', machine: 'e2-medium' };
  const created = new Set<string>();
  const calls: string[][] = [];
  let status = 'RUNNING';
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
    return args.includes('--format=value(status)') ? status : 'Managed by Flagterm';
  };
  assert.equal(await provision(run, config, '/tmp/startup.sh'), 'flagterm-us-central1-a');
  assert.ok(!calls.some(args => args[2] === 'start'));
  status = 'TERMINATED';
  assert.equal(await provision(run, config, '/tmp/startup.sh'), 'flagterm-us-central1-a');
  assert.equal(calls.filter(args => args.includes('create')).length, 4);
  assert.deepEqual(calls.at(-1), ['compute', 'instances', 'start', 'flagterm-us-central1-a',
    '--zone=us-central1-a', '--project=test-project', '--quiet']);
  const firewall = calls.find(args => args.includes('firewall-rules') && args.includes('create'));
  assert.ok(firewall?.includes('--source-ranges=35.235.240.0/20'));
  assert.ok(firewall.includes('--allow=tcp:8000'));
  const instance = calls.find(args => args.includes('instances') && args.includes('create'));
  assert.ok(instance?.includes('--metadata-from-file=startup-script=/tmp/startup.sh'));
  assert.ok(instance.includes('--no-service-account'));
});
