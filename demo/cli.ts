import { startDemo } from './server.ts';

const environmentKey = process.env.FLAGTERM_ENVIRONMENT_KEY?.trim();
if (!environmentKey) {
  console.error('Set FLAGTERM_ENVIRONMENT_KEY to your Flagsmith client-side environment key.');
  process.exit(1);
}
const origin = process.env.FLAGTERM_FLAGSMITH_URL || 'http://localhost:8000';
await startDemo(environmentKey, new URL('/api/v1/flags/', origin).href);
