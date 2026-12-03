import { type ChildProcess, spawn } from 'node:child_process';
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// LiveKit (design/calls.md 8.1): what carries a call's sound and picture, beside the server in the
// same container. The server starts it as a child process with a configuration it writes, starts it
// again when it stops, and stops it with itself. Its API listens on this computer only; devices reach
// its signal through the server (/api/v1/calls/rtc) and send their media to ports 7881/tcp and
// 7882/udp. Its key signs the tokens that let someone into a call, and the news it sends back.

/** Where LiveKit's API and signal listen, on this computer only. */
export const LIVEKIT_URL = 'http://127.0.0.1:7880';
const RTC_TCP = 7881;
const RTC_UDP = 7882;
/** At most this many in a call, meetings and guests too (design/calls.md 2.8). */
export const MAX_PEOPLE = 20;
const MAX_WAIT_MS = 60_000;

export interface LiveKitKeys {
  key: string;
  secret: string;
}

/** What a token lets its holder do in LiveKit, as its `video` grant says. */
export interface VideoGrant {
  room?: string;
  roomJoin?: boolean;
  roomCreate?: boolean;
  roomAdmin?: boolean;
  roomList?: boolean;
  canPublish?: boolean;
  canSubscribe?: boolean;
  canPublishData?: boolean;
  canPublishSources?: string[];
}

/** The server's LiveKit key and secret, made the first time and kept in `file`; new ones only end the calls going on. */
export function liveKitKeys(file: string): LiveKitKeys {
  if (existsSync(file)) return JSON.parse(readFileSync(file, 'utf8')) as LiveKitKeys;
  const keys = { key: `scrawl-${randomBytes(6).toString('hex')}`, secret: randomBytes(32).toString('base64url') };
  writeFileSync(file, JSON.stringify(keys, null, 2), { mode: 0o600 });
  return keys;
}

/**
 * LiveKit's configuration: its API on this computer only, its media on one UDP and one TCP port,
 * the machine's public address as given or as LiveKit finds it (a server tried on this computer
 * gives its own), one key, 20 people a call, and its news to the server's hook. One machine: no Redis.
 */
export function liveKitConfig(keys: LiveKitKeys, options: { ip: string | null; local: boolean; hook: string }): string {
  const address = options.ip ? `  node_ip: ${options.ip}` : options.local ? '  node_ip: 127.0.0.1' : '  use_external_ip: true';
  return [
    'port: 7880',
    'bind_addresses:',
    '  - 127.0.0.1',
    'rtc:',
    `  tcp_port: ${RTC_TCP}`,
    `  udp_port: ${RTC_UDP}`,
    address,
    'keys:',
    `  ${keys.key}: ${keys.secret}`,
    'room:',
    `  max_participants: ${MAX_PEOPLE}`,
    '  empty_timeout: 30',
    '  departure_timeout: 10',
    'webhook:',
    `  api_key: ${keys.key}`,
    '  urls:',
    `    - ${options.hook}`,
    'logging:',
    '  level: warn',
    '',
  ].join('\n');
}

const base64url = (value: string | Buffer) => Buffer.from(value).toString('base64url');

/** A token LiveKit takes (design/calls.md 8.3): a JWT signed with the server's secret, for ten minutes unless said. */
export function liveKitToken(keys: LiveKitKeys, claims: { identity?: string; name?: string; video: VideoGrant }, now: number, seconds = 600): string {
  const at = Math.floor(now / 1000);
  const payload = { iss: keys.key, ...(claims.identity && { sub: claims.identity }), ...(claims.name && { name: claims.name }), nbf: at - 10, exp: at + seconds, video: claims.video };
  const head = `${base64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))}.${base64url(JSON.stringify(payload))}`;
  return `${head}.${createHmac('sha256', keys.secret).update(head).digest('base64url')}`;
}

/**
 * Whether news came from our LiveKit (design/calls.md 8.8): its Authorization header is a token
 * signed with the server's secret, issued by its key, in date, whose `sha256` is the body's.
 */
export function isLiveKitNews(keys: LiveKitKeys, body: string, authorization: string, now: number): boolean {
  const [head, payload, signature] = authorization.replace(/^Bearer\s+/i, '').trim().split('.');
  if (!head || !payload || !signature) return false;
  const expected = createHmac('sha256', keys.secret).update(`${head}.${payload}`).digest();
  const given = Buffer.from(signature, 'base64url');
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return false;
  let claims: { iss?: unknown; exp?: unknown; nbf?: unknown; sha256?: unknown };
  try {
    claims = JSON.parse(Buffer.from(payload, 'base64url').toString()) as typeof claims;
  } catch {
    return false;
  }
  const at = now / 1000;
  if (claims.iss !== keys.key || (typeof claims.exp === 'number' && claims.exp < at - 60) || (typeof claims.nbf === 'number' && claims.nbf > at + 60)) return false;
  return claims.sha256 === createHash('sha256').update(body).digest('base64');
}

/** What the calls need of LiveKit: whether it is up, its key, and taking someone out or ending a call. */
export interface CallServer {
  readonly up: boolean;
  readonly keys: LiveKitKeys;
  removeParticipant(room: string, identity: string): Promise<void>;
  deleteRoom(room: string): Promise<void>;
}

/** LiveKit as a child process of the server. */
export class LiveKit implements CallServer {
  up = false;
  private child: ChildProcess | null = null;
  private stopped = false;
  private wait = 1000;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    readonly keys: LiveKitKeys,
    private readonly options: { data: string; ip: string | null; local: boolean; port: number; program?: string },
  ) {}

  /** Writes the configuration and starts LiveKit; it starts again after 1, 2, 4… seconds, at most a minute, each time it stops. */
  start() {
    this.stopped = false;
    const file = join(this.options.data, 'livekit.yaml');
    writeFileSync(file, liveKitConfig(this.keys, { ip: this.options.ip, local: this.options.local, hook: `http://127.0.0.1:${this.options.port}/api/v1/calls/hook` }), { mode: 0o600 });
    const child = spawn(this.options.program ?? 'livekit-server', ['--config', file], { stdio: ['ignore', 'pipe', 'pipe'] });
    this.child = child;
    const startedAt = Date.now();
    const log = (chunk: Buffer) => {
      for (const line of chunk.toString().split('\n')) if (line.trim()) console.log(`livekit: ${line}`);
    };
    child.stdout?.on('data', log);
    child.stderr?.on('data', log);
    child.on('error', (error) => console.error(`livekit: ${error.message}`));
    child.on('close', (code, signal) => {
      this.up = false;
      this.child = null;
      if (this.stopped) return;
      // Up for a while: it starts again soon; stopping at once again and again, it waits longer each time.
      if (Date.now() - startedAt > MAX_WAIT_MS) this.wait = 1000;
      console.error(`livekit: stopped (${signal ?? code}); starting again in ${this.wait / 1000} s`);
      this.timer = setTimeout(() => this.start(), this.wait);
      this.wait = Math.min(this.wait * 2, MAX_WAIT_MS);
    });
    void this.watch(child);
  }

  stop() {
    this.stopped = true;
    clearTimeout(this.timer);
    this.child?.kill('SIGTERM');
    this.up = false;
  }

  /** Up once its API answers. */
  private async watch(child: ChildProcess) {
    for (let tries = 0; tries < 60 && this.child === child && !this.up; tries++) {
      try {
        if ((await fetch(LIVEKIT_URL, { signal: AbortSignal.timeout(1000) })).ok) this.up = this.child === child;
      } catch {
        // Not listening yet.
      }
      if (!this.up) await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }

  removeParticipant(room: string, identity: string) {
    return this.ask('RemoveParticipant', { room, identity }, room);
  }

  deleteRoom(room: string) {
    return this.ask('DeleteRoom', { room }, room);
  }

  /** One request of LiveKit's room API; what fails is said in the log, not thrown: the call goes on without it. */
  private async ask(method: string, body: object, room: string) {
    if (!this.up) return;
    const token = liveKitToken(this.keys, { video: { room, roomAdmin: true, roomCreate: true } }, Date.now(), 60);
    try {
      const response = await fetch(`${LIVEKIT_URL}/twirp/livekit.RoomService/${method}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(5000),
      });
      // A room or a person already gone is what was wanted.
      if (!response.ok && response.status !== 404) console.error(`livekit: ${method} ${room}: ${response.status} ${await response.text()}`);
    } catch (error) {
      console.error(`livekit: ${method} ${room}: ${(error as Error).message}`);
    }
  }
}
