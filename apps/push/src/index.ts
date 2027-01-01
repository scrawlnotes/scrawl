// Takes a notification for an iPhone from any Scrawl server and gives it to Apple (design/mobile.md
// 4.2): Apple takes them only with the key of whoever publishes the app, which the teams' servers
// do not have. To a server it is a browser's push service (RFC 8030): the phone subscribes with an
// address here, /apns/<production or sandbox>/<its token>, or /voip/… for the calls that ring it
// (design/mobile.md 3.3), and what comes is encrypted for that
// phone alone (RFC 8291). Nothing of it is kept or logged; a token is known only to the phone and
// the servers it signed in to.

export interface Env {
  /** Apple's key, the .p8 file's text. */
  APNS_KEY: string;
  APNS_KEY_ID: string;
  APNS_TEAM_ID: string;
  KEPT: { get(key: string): Promise<string | null>; put(key: string, value: string, options: { expirationTtl: number }): Promise<void> };
}

const TOPIC = 'app.scrawlnotes';
const HOSTS: Record<string, string> = { production: 'api.push.apple.com', sandbox: 'api.sandbox.push.apple.com' };
/** Apple takes 4096 bytes in all, the content as base64 among them. */
const MAX_CONTENT = 2900;
/** Apple keeps a sign-in for an hour. */
const RENEW_S = 50 * 60;
const DAY_S = 24 * 60 * 60;

const base64 = (bytes: Uint8Array) => btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(''));
const urlSafe = (text: string) => text.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const part = (value: object) => urlSafe(btoa(JSON.stringify(value)));

let held: { token: string; at: number } | null = null;

/** Apple's sign-in: this copy's, another's, or a new one. */
async function signIn(env: Env): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const fresh = (one: typeof held) => one !== null && now - one.at < RENEW_S;
  if (!fresh(held)) held = JSON.parse((await env.KEPT.get('apns')) ?? 'null') as typeof held;
  if (!fresh(held)) {
    const key = Uint8Array.from(atob(env.APNS_KEY.replace(/-----[^-]+-----|\s/g, '')), (char) => char.charCodeAt(0));
    const signer = await crypto.subtle.importKey('pkcs8', key, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
    const said = `${part({ alg: 'ES256', kid: env.APNS_KEY_ID })}.${part({ iss: env.APNS_TEAM_ID, iat: now })}`;
    const signed = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, signer, new TextEncoder().encode(said));
    held = { token: `${said}.${urlSafe(base64(new Uint8Array(signed)))}`, at: now };
    await env.KEPT.put('apns', JSON.stringify(held), { expirationTtl: RENEW_S });
  }
  return held!.token;
}

export async function answer(request: Request, env: Env): Promise<Response> {
  const [, kind, place = '', token = '', more] = new URL(request.url).pathname.split('/');
  const host = Object.hasOwn(HOSTS, place) ? HOSTS[place] : undefined;
  const rings = kind === 'voip';
  if ((kind !== 'apns' && !rings) || !host || !/^[0-9a-f]{64,200}$/.test(token) || more !== undefined) return new Response(null, { status: 404 });
  if (request.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'POST' } });
  if (Number(request.headers.get('Content-Length')) > MAX_CONTENT) return new Response(null, { status: 413 });
  const content = new Uint8Array(await request.arrayBuffer());
  if (content.length > MAX_CONTENT) return new Response(null, { status: 413 });
  if (request.headers.get('Content-Encoding') !== 'aes128gcm' || content.length === 0) return new Response(null, { status: 400 });
  const ttl = Math.min(DAY_S, Math.max(0, Number(request.headers.get('TTL')) || 0));
  const told = await fetch(`https://${host}/3/device/${token}`, {
    method: 'POST',
    headers: {
      authorization: `bearer ${await signIn(env)}`,
      'apns-topic': rings ? `${TOPIC}.voip` : TOPIC,
      'apns-push-type': rings ? 'voip' : 'alert',
      'apns-priority': '10',
      'apns-expiration': String(ttl && Math.floor(Date.now() / 1000) + ttl),
    },
    // What shows if the phone cannot open it; the app's extension puts the rest in its place. A call the app itself opens.
    body: JSON.stringify(rings ? { aps: {}, e: base64(content) } : { aps: { alert: { title: 'Scrawl', body: 'New notification' }, sound: 'default', 'mutable-content': 1 }, e: base64(content) }),
  });
  if (told.ok) return new Response(null, { status: 201 });
  const reason = ((await told.json().catch(() => null)) as { reason?: string } | null)?.reason ?? '';
  // The app is gone from that phone, or the token is no phone's: the server forgets it.
  const gone = told.status === 410 || reason === 'BadDeviceToken' || reason === 'DeviceTokenNotForTopic';
  return new Response(reason, { status: gone ? 410 : told.status === 429 ? 429 : 502 });
}

export default { fetch: answer };
