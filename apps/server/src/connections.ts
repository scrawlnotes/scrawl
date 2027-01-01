import { randomBytes } from 'node:crypto';
import { type Account, digestOf, Refused } from './auth';
import { type Db, transaction } from './db';
import type { Spaces } from './spaces';

// The apps that post in rooms under their own name (design/chat.md 36). An app registers itself,
// a manager lets it in on the server's page (agent.ts) and chooses their spaces; it gets one key,
// which opens only the app's door (/app/v1): the names of those spaces' public rooms, of the
// private ones it was added to, and posting in them. A space's managers take it out again. What
// the app wrote stays, so its row does too, for the name and the logo.

/** An app as the door knows it, by its key. */
export interface Connection {
  id: string;
  name: string;
}

/** An app in a space, as the space's page lists it. */
export interface SpaceConnection extends Connection {
  /** Whether it brought a logo, read at /connections/:id/picture. */
  picture: boolean;
  /** Their name, who let it in. */
  addedBy: string;
  addedAt: number;
  /** When it last posted in the space; null before. */
  usedAt: number | null;
}

/** An app of a private room's space: who added it to the room, by name, and when; null while it is not in it. */
export interface RoomConnection extends Connection {
  picture: boolean;
  added: { by: string; at: number } | null;
}

/** A space someone may let an app into, on the server's page. */
export interface SpaceChoice {
  id: string;
  name: string;
  rooms: number;
  people: number;
  /** The app is in it already. */
  on: boolean;
}

export class Connections {
  constructor(
    private readonly db: Db,
    private readonly spaces: Spaces,
    private readonly now: () => number = Date.now,
  ) {}

  // ---------- letting an app in ----------

  /** What someone chooses from as they let an app in: the spaces they manage, and the ones they are in but do not, with a manager to ask. */
  choices(account: Account, client: string): { spaces: SpaceChoice[]; others: { name: string; manager: string }[] } {
    const mine = this.spaces.of(account.id).filter((space) => !space.personal);
    const rooms = this.db.prepare("SELECT COUNT(*) AS n FROM chats WHERE space_id = ? AND kind = 'public' AND archived_at IS NULL AND meeting_id IS NULL");
    const on = this.db.prepare('SELECT 1 FROM connection_spaces s JOIN connections c ON c.id = s.connection_id WHERE c.client_id = ? AND s.space_id = ?');
    return {
      spaces: mine
        .filter((space) => this.spaces.manages(space.id, account))
        .map((space) => ({ id: space.id, name: space.name, people: space.people, rooms: (rooms.get(space.id) as { n: number }).n, on: !!on.get(client, space.id) })),
      others: mine
        .filter((space) => !this.spaces.manages(space.id, account))
        .map((space) => {
          const manager = this.spaces.members(space.id).find((member) => member.role === 'manager');
          return { name: space.name, manager: manager?.name || manager?.email || '' };
        }),
    };
  }

  /**
   * Lets an app in, and gives its key, in the caller's transaction: the spaces chosen, of those this
   * person manages. Let in again, its key is a new one, and of its spaces only the ones they manage
   * change; what other managers chose stays.
   */
  grant(client: string, by: Account, chosen: string[]): string {
    const key = randomBytes(32).toString('base64url');
    const made = { id: `cn-${randomBytes(8).toString('hex')}`, at: this.now() };
    this.db
      .prepare('INSERT INTO connections (id, client_id, key_hash, added_at) VALUES (?, ?, ?, ?) ON CONFLICT (client_id) DO UPDATE SET key_hash = excluded.key_hash')
      .run(made.id, client, digestOf(key), made.at);
    const { id } = this.db.prepare('SELECT id FROM connections WHERE client_id = ?').get(client) as { id: string };
    for (const space of this.choices(by, client).spaces) {
      const wanted = chosen.includes(space.id);
      if (space.on && !wanted) this.out(id, space.id);
      if (!space.on && wanted) this.db.prepare('INSERT INTO connection_spaces (connection_id, space_id, added_by, added_at) VALUES (?, ?, ?, ?)').run(id, space.id, by.id, made.at);
    }
    return key;
  }

  /** Ends the key an app got by a code that was used twice: someone took it. */
  endKey(client: string) {
    this.db.prepare('UPDATE connections SET key_hash = NULL WHERE client_id = ?').run(client);
  }

  // ---------- the app's own door ----------

  /** The app a key belongs to, while it is in a space. */
  byKey(key: string): Connection {
    const found = this.db
      .prepare(
        `SELECT c.id, o.name FROM connections c JOIN oauth_clients o ON o.id = c.client_id
         WHERE c.key_hash = ? AND EXISTS (SELECT 1 FROM connection_spaces s WHERE s.connection_id = c.id)`,
      )
      .get(digestOf(key)) as unknown as Connection | undefined;
    if (!found) throw new Refused(401, 'not-connected', 'This app is not connected here; it may have been removed');
    return found;
  }

  /** The spaces an app is in. */
  spacesOf(id: string): { id: string; name: string }[] {
    return this.db
      .prepare('SELECT s.id, s.name FROM connection_spaces c JOIN spaces s ON s.id = c.space_id WHERE c.connection_id = ? ORDER BY s.name COLLATE NOCASE')
      .all(id) as unknown as { id: string; name: string }[];
  }

  /** The app takes itself out of every space. */
  leave(id: string) {
    transaction(this.db, () => {
      for (const space of this.spacesOf(id)) this.out(id, space.id);
    });
  }

  // ---------- in a space's page and a private room's Info ----------

  /** The apps in a space, for everyone in it. */
  ofSpace(space: string): SpaceConnection[] {
    const rows = this.db
      .prepare(
        `SELECT c.id, o.name, o.logo IS NOT NULL AS picture, COALESCE(NULLIF(a.name, ''), a.email) AS addedBy, s.added_at AS addedAt,
           (SELECT MAX(w.used_at) FROM webhooks w JOIN chats r ON r.id = w.chat_id WHERE w.connection_id = c.id AND r.space_id = s.space_id) AS usedAt
         FROM connection_spaces s JOIN connections c ON c.id = s.connection_id JOIN oauth_clients o ON o.id = c.client_id JOIN accounts a ON a.id = s.added_by
         WHERE s.space_id = ? ORDER BY s.added_at, c.id`,
      )
      .all(space) as unknown as (Omit<SpaceConnection, 'picture'> & { picture: number })[];
    return rows.map((row) => ({ ...row, picture: row.picture === 1 }));
  }

  /** A manager takes an app out of their space: out of its private rooms too. */
  remove(by: Account, space: string, id: string) {
    this.spaces.checkManager(space, by);
    transaction(this.db, () => this.out(id, space));
  }

  /** A private room's view of its space's apps; who may see and change them is Chats.hookRoom's to say. */
  ofRoom(room: { id: string; space_id: string | null }): RoomConnection[] {
    const rows = this.db
      .prepare(
        `SELECT c.id, o.name, o.logo IS NOT NULL AS picture, COALESCE(NULLIF(a.name, ''), a.email) AS by, r.added_at AS at
         FROM connection_spaces s JOIN connections c ON c.id = s.connection_id JOIN oauth_clients o ON o.id = c.client_id
         LEFT JOIN connection_rooms r ON r.connection_id = c.id AND r.chat_id = ? LEFT JOIN accounts a ON a.id = r.added_by
         WHERE s.space_id = ? ORDER BY s.added_at, c.id`,
      )
      .all(room.id, room.space_id) as { id: string; name: string; picture: number; by: string | null; at: number }[];
    return rows.map(({ by, at, ...row }) => ({ ...row, picture: row.picture === 1, added: by === null ? null : { by, at } }));
  }

  addToRoom(by: Account, room: { id: string; space_id: string | null }, id: unknown) {
    if (!this.ofRoom(room).some((each) => each.id === id)) throw new Refused(404, 'no-connection', 'No such app in this room’s space');
    this.db.prepare('INSERT INTO connection_rooms (connection_id, chat_id, added_by, added_at) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING').run(id as string, room.id, by.id, this.now());
  }

  removeFromRoom(room: { id: string }, id: string) {
    this.db.prepare('DELETE FROM connection_rooms WHERE connection_id = ? AND chat_id = ?').run(id, room.id);
  }

  /** The logo an app brought as it registered. */
  picture(id: string): { type: string; data: Buffer } {
    const row = this.db.prepare('SELECT o.logo FROM connections c JOIN oauth_clients o ON o.id = c.client_id WHERE c.id = ?').get(id) as { logo: string | null } | undefined;
    const logo = row?.logo && logoOf(row.logo);
    if (!logo) throw new Refused(404, 'no-picture', 'This app has no logo');
    return logo;
  }

  private out(id: string, space: string) {
    this.db.prepare('DELETE FROM connection_rooms WHERE connection_id = ? AND chat_id IN (SELECT id FROM chats WHERE space_id = ?)').run(id, space);
    this.db.prepare('DELETE FROM connection_spaces WHERE connection_id = ? AND space_id = ?').run(id, space);
  }
}

const LOGO_BYTES = 64 * 1024;

/** An app's logo from the `logo_uri` it registers with: a small picture written in the address itself; the server fetches none. */
export function logoOf(uri: unknown): { type: string; data: Buffer } | null {
  const found = typeof uri === 'string' && uri.length <= LOGO_BYTES * 1.5 ? /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+=*)$/.exec(uri) : null;
  if (!found) return null;
  const data = Buffer.from(found[2]!, 'base64');
  return data.length <= LOGO_BYTES ? { type: found[1]!, data } : null;
}
