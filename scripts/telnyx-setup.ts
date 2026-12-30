/**
 * Prepares a Telnyx account for Tolvo. Safe to run again: it finds what it made before and updates it.
 *
 *   TELNYX_API_KEY=... node scripts/telnyx-setup.ts https://your-site
 *
 * Prints the settings the server needs. Buys nothing.
 */
import { randomBytes } from 'node:crypto';

/** One connection reports to one site. A second site needs its own name. */
const NAME = process.env.CONNECTION_NAME ?? 'tolvo';
const site = process.argv[2]?.replace(/\/$/, '');
const apiKey = process.env.TELNYX_API_KEY;
if (!site || !apiKey) throw new Error('Needs TELNYX_API_KEY and the address of your site');

async function telnyx<T>(method: string, path: string, body?: object): Promise<T> {
  const answer = await fetch(`https://api.telnyx.com/v2${path}`, {
    method,
    headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
    body: body && JSON.stringify(body),
  });
  const data = (await answer.json()) as T & { errors?: { title: string; detail: string }[] };
  if (!answer.ok) throw new Error(`${method} ${path}: ${data.errors?.map((e) => `${e.title}. ${e.detail}`).join(' ')}`);
  return data;
}

type Listed = { data: { id: string; name?: string; connection_name?: string; application_name?: string }[] };

const profiles = await telnyx<Listed>('GET', '/outbound_voice_profiles?page[size]=100');
const profile = {
  name: NAME,
  traffic_type: 'conversational',
  service_plan: 'global',
  // A second wall behind the server's own checks.
  whitelisted_destinations: (process.env.COUNTRIES ?? 'US,CA,AU,NZ,DE').split(','),
  max_destination_rate: Number(process.env.MAX_RATE ?? 0.05),
  daily_spend_limit: '2.00',
  daily_spend_limit_enabled: true,
};
const oldProfile = profiles.data.find((p) => p.name === NAME);
const { data: { id: profileId } } = oldProfile
  ? await telnyx<{ data: { id: string } }>('PATCH', `/outbound_voice_profiles/${oldProfile.id}`, profile)
  : await telnyx<{ data: { id: string } }>('POST', '/outbound_voice_profiles', profile);

const connections = await telnyx<Listed>('GET', '/credential_connections?page[size]=100');
const connection = {
  connection_name: NAME,
  active: true,
  webhook_event_url: `${site}/api/telnyx`,
  webhook_api_version: '2',
  webhook_timeout_secs: 10,
  // After each call Telnyx tells us the seconds it billed and what it charged. Both go on the caller's bill.
  call_cost_in_webhooks: true,
  // Holds every call a browser places until the server says where it goes.
  outbound: { call_parking_enabled: true, outbound_voice_profile_id: profileId },
};
const oldConnection = connections.data.find((c) => c.connection_name === NAME);
const { data: made } = oldConnection
  ? await telnyx<{ data: { id: string; outbound: { call_parking_enabled: boolean } } }>('PATCH', `/credential_connections/${oldConnection.id}`, connection)
  : await telnyx<{ data: { id: string; outbound: { call_parking_enabled: boolean } } }>('POST', '/credential_connections', {
      ...connection,
      // Required by Telnyx, never used: browsers sign in with short-lived tokens.
      user_name: `${NAME.replace(/[^a-z0-9]/gi, '')}${randomBytes(6).toString('hex')}`,
      password: randomBytes(24).toString('hex'),
    });
if (!made.outbound.call_parking_enabled) throw new Error('Calls are not being held. Do not go live like this.');

// Calls our server places itself, to read a company the code that proves a number is its own.
const apps = await telnyx<Listed>('GET', '/call_control_applications?page[size]=100');
const app = {
  application_name: `${NAME}-codes`, active: true, webhook_event_url: `${site}/api/telnyx`, webhook_api_version: '2',
  outbound: { outbound_voice_profile_id: profileId },
};
const oldApp = apps.data.find((one) => one.application_name === app.application_name);
const { data: { id: codeAppId } } = await telnyx<{ data: { id: string } }>(oldApp ? 'PATCH' : 'POST', `/call_control_applications${oldApp ? `/${oldApp.id}` : ''}`, app);

const { data: { public: publicKey } } = await telnyx<{ data: { public: string } }>('GET', '/public_key');
console.log(`TELNYX_CONNECTION_ID=${made.id}\nTELNYX_PUBLIC_KEY=${publicKey}\nTELNYX_CODE_APP_ID=${codeAppId}`);
