import { Flagsmith } from '@flagsmith/nodejs';
import { signupFlag } from './setup.ts';

try {
  const origin = URL.parse(process.argv[2] ?? '');
  const environmentKey = process.env.FLAGTERM_ENVIRONMENT_KEY?.trim();
  if (!origin || origin.protocol !== 'https:' || origin.pathname !== '/' || origin.username ||
      origin.password || origin.search || origin.hash || !environmentKey) {
    throw new Error('Usage: FLAGTERM_ENVIRONMENT_KEY=<client-side key> npm run check:https -- https://<flagsmith-host>');
  }
  const client = new Flagsmith({
    environmentKey,
    apiUrl: new URL('/api/v1/', origin).href,
    fetch: (url, init) => fetch(url, { ...init, redirect: 'error' })
  });
  const flag = (await client.getEnvironmentFlags()).getFlag(signupFlag);
  if (flag.isDefault) throw new Error(`Flagsmith did not return ${signupFlag} for this environment.`);
  console.log(`Flagsmith SDK read ${signupFlag}=${flag.enabled ? 'on' : 'off'} from ${origin.origin}`);
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
