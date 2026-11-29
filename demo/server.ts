import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { registerDemoShutdown } from '../src/demo-session.ts';
import {
  defaultSignupButtonText, defaultSignupHeadline, signupButtonFlag, signupFlag,
  signupHeadlineFlag, signupPrivacyFlag, signupTopicsFlag
} from '../src/setup.ts';

type EvaluatedFlag = { feature: { name: string }; enabled: boolean; feature_state_value?: unknown };
const readerTopics = ['Design', 'Places', 'Culture'];

export function createDemoServer(options: { database: DatabaseSync; environmentKey: string; flagsUrl: string; assets: Map<string, [string, string | Buffer]> }) {
  const { database, environmentKey, flagsUrl, assets } = options;
  database.exec(`CREATE TABLE IF NOT EXISTS subscribers (email TEXT PRIMARY KEY, name TEXT NOT NULL, topics TEXT NOT NULL DEFAULT '[]')`);
  if (!database.prepare('PRAGMA table_info(subscribers)').all().some(column => column.name === 'topics')) {
    database.exec(`ALTER TABLE subscribers ADD COLUMN topics TEXT NOT NULL DEFAULT '[]'`);
  }
  const subscribe = database.prepare('INSERT INTO subscribers (email, name, topics) VALUES (?, ?, ?) ON CONFLICT(email) DO NOTHING');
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
        function textFlag(name: string, fallback: string, maxLength: number) {
          const setting = values.find(value => value.feature.name === name);
          if (setting?.enabled !== true || typeof setting.feature_state_value !== 'string') return fallback;
          const text = setting.feature_state_value.trim();
          return text && text.length <= maxLength ? text : fallback;
        }
        return json(200, {
          twoStep: flag.enabled === true,
          buttonText: textFlag(signupButtonFlag, defaultSignupButtonText, 40),
          headline: textFlag(signupHeadlineFlag, defaultSignupHeadline, 90),
          showPrivacyNote: values.some(value => value.feature.name === signupPrivacyFlag && value.enabled),
          topics: values.some(value => value.feature.name === signupTopicsFlag && value.enabled) ? readerTopics : []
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
        const topics = payload.topics ?? [];
        if (!Array.isArray(topics) || topics.length > readerTopics.length || !topics.every(topic => readerTopics.includes(topic))) {
          return json(400, { error: 'Choose topics from the list shown on the form.' });
        }
        subscribe.run(email, name, JSON.stringify([...new Set(topics)]));
        return json(200, { subscribed: true });
      }
      const asset = request.method === 'GET' && assets.get(request.url?.split('?', 1)[0] ?? '');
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
    entryPoints: [fileURLToPath(new URL('../demo/signup.jsx', import.meta.url))],
    bundle: true,
    minify: true,
    write: false
  });
  const database = new DatabaseSync('flagterm-subscribers.sqlite');
  const assets = new Map<string, [string, string | Buffer]>([
    ['/', ['text/html; charset=utf-8', readFileSync(new URL('../demo/index.html', import.meta.url), 'utf8')]],
    ['/style.css', ['text/css; charset=utf-8', readFileSync(new URL('../demo/style.css', import.meta.url), 'utf8')]],
    ['/field-notes.webp', ['image/webp', readFileSync(new URL('../demo/field-notes.webp', import.meta.url))]],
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
