import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { registerDemoShutdown } from '../src/demo-session.ts';
import { defaultSignupButtonText, signupButtonFlag, signupFlag, signupPrivacyFlag } from '../src/setup.ts';

type EvaluatedFlag = { feature: { name: string }; enabled: boolean; feature_state_value?: unknown };

export function createDemoServer(options: { database: DatabaseSync; environmentKey: string; flagsUrl: string; assets: Map<string, [string, string]> }) {
  const { database, environmentKey, flagsUrl, assets } = options;
  database.exec('CREATE TABLE IF NOT EXISTS subscribers (email TEXT PRIMARY KEY, name TEXT NOT NULL)');
  const subscribe = database.prepare('INSERT INTO subscribers VALUES (?, ?) ON CONFLICT(email) DO NOTHING');
  return createServer(async (request, response) => {
    const json = (status: number, body: object) => {
      response.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      response.end(JSON.stringify(body));
    };
    const beta = request.url === '/api/flow?audience=beta';
    const getFlow = request.method === 'GET' && (request.url === '/api/flow' || beta);
    try {
      if (getFlow) {
        const flags = await fetch(beta ? new URL('../identities/', flagsUrl) : flagsUrl, {
          headers: { 'X-Environment-Key': environmentKey, ...(beta && { 'Content-Type': 'application/json' }) },
          ...(beta && {
            method: 'POST',
            body: JSON.stringify({
              identifier: 'flagterm-beta-preview', transient: true,
              traits: [{ trait_key: 'demo_cohort', trait_value: 'beta', transient: true }]
            })
          }),
          signal: AbortSignal.timeout(5000),
          redirect: 'error'
        });
        if (!flags.ok) throw new Error('Flagsmith rejected the flag request');
        const result = await flags.json() as EvaluatedFlag[] | { flags: EvaluatedFlag[] };
        const values = Array.isArray(result) ? result : result.flags;
        const flag = values.find(value => value.feature.name === signupFlag);
        if (!flag) return json(503, { error: 'Create signup_flow in this Flagsmith environment, then refresh.' });
        const button = values.find(value => value.feature.name === signupButtonFlag);
        const label = button?.enabled === true && typeof button.feature_state_value === 'string'
          ? button.feature_state_value.trim() : '';
        const privacy = values.find(value => value.feature.name === signupPrivacyFlag);
        return json(200, {
          twoStep: flag.enabled === true,
          buttonText: label && label.length <= 40 ? label : defaultSignupButtonText,
          showPrivacyNote: privacy?.enabled === true
        });
      }
      if (request.method === 'POST' && request.url === '/api/subscribe') {
        if (request.headers['content-type'] !== 'application/json') {
          return json(415, { error: 'Send signup details as JSON.' });
        }
        let body = '';
        for await (const chunk of request) {
          body += chunk;
          if (body.length > 4096) return json(413, { error: 'Signup details are too long.' });
        }
        let payload;
        try {
          payload = JSON.parse(body);
        } catch {
          return json(400, { error: 'Send valid signup details.' });
        }
        const email = typeof payload?.email === 'string' ? payload.email.trim().toLowerCase() : '';
        const name = typeof payload?.name === 'string' ? payload.name.trim() : '';
        if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !name || name.length > 100) {
          return json(400, { error: 'Enter a valid email address and a name up to 100 characters.' });
        }
        subscribe.run(email, name);
        return json(200, { subscribed: true });
      }
      const asset = request.method === 'GET' && assets.get(request.url ?? '');
      if (!asset) return json(404, { error: 'Page unavailable.' });
      response.writeHead(200, { 'Content-Type': asset[0] });
      response.end(asset[1]);
    } catch {
      json(503, { error: getFlow
        ? 'Could not read the flag. Check that Flagsmith is running and that the environment key is correct.'
        : 'Could not save the signup. Try again.' });
    }
  });
}

export async function startDemo(environmentKey: string, flagsUrl: string, closeTunnel?: () => void) {
  const bundle = await build({
    entryPoints: [fileURLToPath(new URL('./signup.jsx', import.meta.url))],
    bundle: true,
    minify: true,
    write: false
  });
  const database = new DatabaseSync('flagterm-subscribers.sqlite');
  const assets = new Map<string, [string, string]>([
    ['/', ['text/html; charset=utf-8', readFileSync(new URL('./index.html', import.meta.url), 'utf8')]],
    ['/style.css', ['text/css; charset=utf-8', readFileSync(new URL('./style.css', import.meta.url), 'utf8')]],
    ['/signup.js', ['text/javascript; charset=utf-8', bundle.outputFiles[0].text]]
  ]);
  const server = createDemoServer({ database, environmentKey, flagsUrl, assets });
  server.on('close', () => database.close());
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(4173, '127.0.0.1', resolve);
  }).catch(error => {
    database.close();
    throw error;
  });
  try {
    await registerDemoShutdown(async () => {
      closeTunnel?.();
      await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    });
  } catch (error) {
    console.warn(`Could not register terminal shutdown. Use Ctrl+C to stop this demo. ${error.message}`);
  }
  console.log('Signup demo: http://127.0.0.1:4173');
}

if (import.meta.main) {
  const environmentKey = process.env.FLAGTERM_ENVIRONMENT_KEY?.trim();
  if (!environmentKey) {
    console.error('Set FLAGTERM_ENVIRONMENT_KEY to your Flagsmith client-side environment key.');
    process.exit(1);
  }
  const origin = process.env.FLAGTERM_FLAGSMITH_URL || 'http://localhost:8000';
  await startDemo(environmentKey, new URL('/api/v1/flags/', origin).href);
}
