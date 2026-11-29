type NamedResource = { id: number; name: string };
type Project = NamedResource & { organisation: number };
type Environment = NamedResource & { api_key: string; project: number };
type Version = { self_hosted_data?: { has_users?: boolean } };

class FlagsmithConnectionError extends Error {}

export const localFlagsmithUrl = 'http://localhost:8000';
export const demoProjectName = 'Flagterm Demo';
export const signupFlag = 'signup_flow';
export const signupButtonFlag = 'signup_button_text';
export const signupPrivacyFlag = 'signup_privacy_note';
export const signupHeadlineFlag = 'signup_headline';
export const signupTopicsFlag = 'signup_topic_picker';
export const defaultSignupButtonText = 'Subscribe';
export const defaultSignupHeadline = 'A little more curiosity.';

export async function configureDemo(
  origin: string,
  credentials: (creatingAdmin: boolean) => Promise<{ email: string; password: string }>,
  request = fetch,
  allowPrivateBootstrap = false
) {
  let token: string | undefined;
  async function api<T>(path: string, data?: object): Promise<T> {
    const method = data ? 'POST' : 'GET';
    const endpoint = `${method} ${path.split('?')[0]}`;
    let response: Response;
    try {
      response = await request(new URL(path, origin), {
        method,
        headers: {
          // Avoid reusing connections across prompts through the IAP tunnel.
          ...(allowPrivateBootstrap && { Connection: 'close' }),
          ...(data && { 'Content-Type': 'application/json' }),
          ...(token && { Authorization: 'Token ' + token })
        },
        body: data ? JSON.stringify(data) : undefined,
        signal: AbortSignal.timeout(30_000),
        redirect: 'manual'
      });
      if (response.ok) return await response.json() as T;
    } catch (error) {
      const cause = error instanceof Error && error.cause instanceof Error ? error.cause : error;
      const message = cause instanceof Error ? cause.message : String(cause);
      const code = (cause as NodeJS.ErrnoException | undefined)?.code;
      throw new FlagsmithConnectionError(`Flagsmith ${endpoint} at ${origin} failed: ${message}${code ? ` (${code})` : ''}.`);
    }
    await response.body?.cancel();
    const guidance = path === '/api/v1/auth/users/' && response.status === 400
      ? ' Check the admin email and choose a strong password.' : '';
    throw new Error(`Flagsmith ${endpoint} returned HTTP ${response.status}.${guidance}`);
  }

  async function find<T>(path: string, matches: (item: T) => boolean) {
    for (let page = 1; ; page++) {
      const separator = path.includes('?') ? '&' : '?';
      const result = await api<T[] | { results: T[]; next: string | null }>(path + separator + 'page=' + page);
      const items = Array.isArray(result) ? result : result.results;
      const match = items.find(matches);
      if (match || Array.isArray(result) || !result.next) return match;
    }
  }

  const version = await api<Version>('/version/');
  const creatingAdmin = version.self_hosted_data?.has_users === false;
  if (creatingAdmin && origin !== localFlagsmithUrl && !allowPrivateBootstrap) {
    throw new Error('Create your first admin through the hosted instance’s protected setup before connecting it to Flagterm.');
  }
  const login = await credentials(creatingAdmin);
  let session: { key: string };
  if (creatingAdmin) {
    try {
      session = await api('/api/v1/auth/users/', {
        ...login, re_password: login.password, first_name: 'Flagterm', last_name: 'Admin', superuser: true
      });
    } catch (error) {
      if (!(error instanceof FlagsmithConnectionError)) throw error;
      const current = await api<Version>('/version/').catch(() => undefined);
      if (current?.self_hosted_data?.has_users !== true) throw error;
      session = await api('/api/v1/auth/login/', login);
    }
  } else {
    session = await api('/api/v1/auth/login/', login);
  }
  if (!session.key) throw new Error('Flagsmith sign-in did not return a session key.');
  token = session.key;

  const organisations = '/api/v1/organisations/';
  const organisation = await find<NamedResource>(organisations, item => item.name === 'Flagterm')
    ?? await api<NamedResource>(organisations, { name: 'Flagterm' });

  const projects = '/api/v1/projects/';
  const project = await find<Project>(projects + '?organisation=' + organisation.id,
    item => item.name === demoProjectName && item.organisation === organisation.id)
    ?? await api<Project>(projects, { name: demoProjectName, organisation: organisation.id });

  const environments = '/api/v1/environments/';
  const environment = await find<Environment>(environments + '?project=' + project.id,
    item => item.name === 'Development' && item.project === project.id)
    ?? await api<Environment>(environments, { name: 'Development', project: project.id });

  const features = `/api/v1/projects/${project.id}/features/`;
  async function ensureFeature(feature: { name: string; default_enabled: boolean; initial_value?: string }) {
    return await find<NamedResource>(features, item => item.name === feature.name)
      ?? await api<NamedResource>(features, { ...feature, type: 'STANDARD' });
  }
  const flow = await ensureFeature({ name: signupFlag, default_enabled: false });
  await ensureFeature({ name: signupButtonFlag, default_enabled: true, initial_value: defaultSignupButtonText });
  await ensureFeature({ name: signupPrivacyFlag, default_enabled: false });
  await ensureFeature({ name: signupHeadlineFlag, default_enabled: true, initial_value: defaultSignupHeadline });
  await ensureFeature({ name: signupTopicsFlag, default_enabled: true });
  if (!environment.api_key) throw new Error('Flagsmith did not return the demo environment key.');

  const segments = `/api/v1/projects/${project.id}/segments/`;
  const beta = await find<NamedResource>(segments, item => item.name === 'Beta preview')
    ?? await api<NamedResource>(segments, {
      name: 'Beta preview', rules: [{ type: 'ALL', conditions: [{ property: 'demo_cohort', operator: 'EQUAL', value: 'beta' }] }]
    });
  const overrides = `/api/v1/features/feature-segments/?environment=${environment.id}&feature=${flow.id}`;
  if (!await find<{ segment: number }>(overrides, item => item.segment === beta.id)) {
    await api(`/api/v1/environments/${encodeURIComponent(environment.api_key)}/features/${flow.id}/create-segment-override/`, {
      enabled: true, feature_segment: { segment: beta.id }, feature_state_value: { type: 'unicode', string_value: '' }
    });
  }
  return environment.api_key;
}
