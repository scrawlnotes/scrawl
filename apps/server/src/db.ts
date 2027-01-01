import { DatabaseSync } from 'node:sqlite';

// The server's list of what it keeps: accounts and their devices, spaces and who is in them,
// invites, every file of every space with its versions, and the messages (design/chat.md). A
// file's content is not here but in the blobs beside it, by its digest. See design/server.md, section 4.

export type Db = DatabaseSync;

/** Each step brings the schema one version further; a database is taken through the ones it lacks, in order. */
const MIGRATIONS: string[] = [
  `
  CREATE TABLE accounts (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    name TEXT NOT NULL DEFAULT '',
    password TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('owner', 'admin', 'member')),
    created_at INTEGER NOT NULL,
    disabled_at INTEGER
  );
  CREATE TABLE devices (
    id TEXT PRIMARY KEY,
    account_id TEXT NOT NULL REFERENCES accounts (id),
    name TEXT NOT NULL DEFAULT '',
    token_hash TEXT NOT NULL UNIQUE,
    created_at INTEGER NOT NULL,
    seen_at INTEGER NOT NULL,
    revoked_at INTEGER
  );
  CREATE TABLE spaces (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL DEFAULT '',
    created_by TEXT NOT NULL REFERENCES accounts (id),
    created_at INTEGER NOT NULL,
    seq INTEGER NOT NULL DEFAULT 0,
    oldest_seq INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE members (
    space_id TEXT NOT NULL REFERENCES spaces (id),
    account_id TEXT NOT NULL REFERENCES accounts (id),
    role TEXT NOT NULL CHECK (role IN ('manager', 'member')),
    added_by TEXT,
    added_at INTEGER NOT NULL,
    PRIMARY KEY (space_id, account_id)
  );
  CREATE TABLE invites (
    code_hash TEXT PRIMARY KEY,
    kind TEXT NOT NULL CHECK (kind IN ('space', 'reset')),
    space_id TEXT REFERENCES spaces (id),
    account_id TEXT REFERENCES accounts (id),
    created_by TEXT NOT NULL REFERENCES accounts (id),
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    used_at INTEGER
  );
  CREATE TABLE entries (
    space_id TEXT NOT NULL REFERENCES spaces (id),
    key TEXT NOT NULL,
    path TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('file', 'dir')),
    hash TEXT,
    size INTEGER NOT NULL DEFAULT 0,
    width INTEGER,
    height INTEGER,
    seq INTEGER NOT NULL,
    author_id TEXT,
    device_id TEXT,
    at INTEGER NOT NULL,
    deleted INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (space_id, key)
  );
  CREATE INDEX entries_seq ON entries (space_id, seq);
  CREATE TABLE versions (
    space_id TEXT NOT NULL,
    path TEXT NOT NULL,
    from_path TEXT,
    op TEXT NOT NULL CHECK (op IN ('write', 'move', 'remove')),
    hash TEXT,
    size INTEGER,
    author_id TEXT,
    device_id TEXT,
    at INTEGER NOT NULL
  );
  CREATE INDEX versions_path ON versions (space_id, path);
  `,
  // Agents (design/agent.md, 7.2): the OAuth clients that registered themselves, the codes given
  // out while a sign-in is under way, and each agent connection, which is a device with an access
  // token that runs out and a refresh token that is turned over.
  `
  CREATE TABLE oauth_clients (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL DEFAULT '',
    redirect_uris TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE oauth_codes (
    code_hash TEXT PRIMARY KEY,
    client_id TEXT NOT NULL,
    redirect_uri TEXT NOT NULL,
    code_challenge TEXT NOT NULL,
    resource TEXT NOT NULL,
    account_id TEXT NOT NULL REFERENCES accounts (id),
    scope TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    used_at INTEGER,
    device_id TEXT
  );
  CREATE TABLE agents (
    device_id TEXT PRIMARY KEY REFERENCES devices (id),
    client_id TEXT NOT NULL,
    client_name TEXT NOT NULL DEFAULT '',
    scope TEXT NOT NULL DEFAULT '',
    access_expires_at INTEGER NOT NULL,
    refresh_hash TEXT UNIQUE,
    refresh_expires_at INTEGER,
    created_at INTEGER NOT NULL
  );
  `,
  // A personal space: its owner's account, one at most for each (design/spaces.md 3.3).
  `
  ALTER TABLE spaces ADD COLUMN personal_of TEXT REFERENCES accounts (id);
  CREATE UNIQUE INDEX spaces_personal ON spaces (personal_of) WHERE personal_of IS NOT NULL;
  `,
  // The person's time zone, as the app tells it: an agent's "today" is theirs, not the server's (design/agent-fixes.md 5).
  `
  ALTER TABLE accounts ADD COLUMN time_zone TEXT;
  `,
  // Each agent's own identity (design/activity.md 2.1): one for an account and an OAuth client,
  // made the first time it writes, kept when it signs in again; its name is the client's, and
  // the person changes it.
  `
  CREATE TABLE agent_identities (
    id TEXT PRIMARY KEY,
    account_id TEXT NOT NULL REFERENCES accounts (id),
    client_id TEXT NOT NULL,
    client TEXT NOT NULL DEFAULT '',
    name TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    UNIQUE (account_id, client_id)
  );
  `,
  // Messaging (design/chat.md, 11.1): the conversations, a space's rooms and the server's direct
  // messages; who is in each and how far they read; the messages with their files, mentions and
  // reactions; and what each person uploaded, which only they attach. Every change takes the
  // next number of the chat's own count, `chat_rev`, which a device asks what changed after.
  `
  CREATE TABLE chats (
    id TEXT PRIMARY KEY,
    kind TEXT NOT NULL CHECK (kind IN ('public', 'private', 'direct')),
    space_id TEXT REFERENCES spaces (id),
    name TEXT NOT NULL DEFAULT '',
    topic TEXT NOT NULL DEFAULT '',
    general INTEGER NOT NULL DEFAULT 0,
    direct_key TEXT UNIQUE,
    created_by TEXT NOT NULL REFERENCES accounts (id),
    created_at INTEGER NOT NULL,
    archived_at INTEGER,
    last_seq INTEGER NOT NULL DEFAULT 0,
    rev INTEGER NOT NULL
  );
  CREATE UNIQUE INDEX chats_name ON chats (space_id, name COLLATE NOCASE) WHERE kind <> 'direct';
  CREATE UNIQUE INDEX chats_general ON chats (space_id) WHERE general = 1;
  CREATE TABLE chat_members (
    chat_id TEXT NOT NULL REFERENCES chats (id),
    account_id TEXT NOT NULL REFERENCES accounts (id),
    added_by TEXT,
    joined_at INTEGER NOT NULL,
    left_at INTEGER,
    read_seq INTEGER NOT NULL DEFAULT 0,
    notify TEXT CHECK (notify IN ('all', 'mentions', 'off')),
    hidden INTEGER NOT NULL DEFAULT 0,
    rev INTEGER NOT NULL,
    PRIMARY KEY (chat_id, account_id)
  );
  CREATE INDEX chat_members_account ON chat_members (account_id);
  CREATE TABLE messages (
    id TEXT PRIMARY KEY,
    chat_id TEXT NOT NULL REFERENCES chats (id),
    seq INTEGER NOT NULL,
    author_id TEXT NOT NULL REFERENCES accounts (id),
    agent_id TEXT,
    body TEXT NOT NULL DEFAULT '',
    mentions_room INTEGER NOT NULL DEFAULT 0,
    reply_to TEXT,
    forward_of TEXT,
    forward_from TEXT,
    created_at INTEGER NOT NULL,
    edited_at INTEGER,
    deleted_at INTEGER,
    rev INTEGER NOT NULL,
    UNIQUE (chat_id, seq)
  );
  CREATE INDEX messages_rev ON messages (rev);
  CREATE TABLE message_files (
    message_id TEXT NOT NULL REFERENCES messages (id),
    n INTEGER NOT NULL,
    hash TEXT NOT NULL,
    name TEXT NOT NULL DEFAULT '',
    type TEXT NOT NULL DEFAULT '',
    size INTEGER NOT NULL,
    width INTEGER,
    height INTEGER,
    duration REAL,
    thumb TEXT,
    PRIMARY KEY (message_id, n)
  );
  CREATE INDEX message_files_hash ON message_files (hash);
  CREATE INDEX message_files_thumb ON message_files (thumb);
  CREATE TABLE mentions (
    message_id TEXT NOT NULL REFERENCES messages (id),
    account_id TEXT NOT NULL,
    PRIMARY KEY (message_id, account_id)
  );
  CREATE TABLE reactions (
    message_id TEXT NOT NULL REFERENCES messages (id),
    account_id TEXT NOT NULL,
    emoji TEXT NOT NULL,
    at INTEGER NOT NULL,
    PRIMARY KEY (message_id, account_id, emoji)
  );
  CREATE TABLE chat_uploads (
    hash TEXT NOT NULL,
    account_id TEXT NOT NULL,
    at INTEGER NOT NULL,
    PRIMARY KEY (hash, account_id)
  );
  INSERT INTO meta (key, value) VALUES ('chat_rev', '0');
  `,
  // Notifications by Web Push (design/chat.md, 11.4): each browser that asked for them, by the
  // address its push service gave it, for the person and the device it is on.
  `
  CREATE TABLE push_subscriptions (
    endpoint TEXT PRIMARY KEY,
    account_id TEXT NOT NULL REFERENCES accounts (id),
    device_id TEXT NOT NULL,
    p256dh TEXT NOT NULL,
    auth TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    failed_at INTEGER
  );
  CREATE INDEX push_subscriptions_account ON push_subscriptions (account_id);
  `,
  // Messages found by their words (design/chat.md, 7 and 11.6): each message's words and its
  // files' names, folded as the app's search folds them. Only the words are kept, not the text;
  // the messages from before it are put in at the next start (Chats.indexMessages).
  `
  CREATE VIRTUAL TABLE messages_fts USING fts5 (text, content = '', contentless_delete = 1, tokenize = 'unicode61 remove_diacritics 2');
  INSERT INTO meta (key, value) VALUES ('chat_fts', '0');
  `,
  // A person's picture, as their Profile sets it: a small square image, its SHA-256 the version
  // the apps compare; seen by whoever shares a space or a conversation with them.
  `
  CREATE TABLE account_pictures (
    account_id TEXT PRIMARY KEY REFERENCES accounts (id),
    hash TEXT NOT NULL,
    type TEXT NOT NULL,
    data BLOB NOT NULL,
    at INTEGER NOT NULL
  );
  `,
  // The morning's notification of work due, once a day for each person (design/notifications.md 5).
  `
  CREATE TABLE digests (
    account_id TEXT NOT NULL REFERENCES accounts (id),
    day TEXT NOT NULL,
    PRIMARY KEY (account_id, day)
  );
  `,
  // What each person is told of, as their Settings › Notifications sets it; null for all (design/notifications.md 7).
  `
  ALTER TABLE accounts ADD COLUMN notify TEXT;
  `,
  // A video's H.264 copy, which plays everywhere, made here (design/chat.md 27): what its picture
  // is coded in, the copy's digest, and how far the server got: converting, same (already H.264),
  // ready or failed; null for a file not looked at.
  `
  ALTER TABLE message_files ADD COLUMN codec TEXT;
  ALTER TABLE message_files ADD COLUMN play TEXT;
  ALTER TABLE message_files ADD COLUMN play_state TEXT;
  CREATE INDEX message_files_play ON message_files (play);
  `,
  // Where an agent's owner wakes it (design/agent-wake.md 6.1): an https address, and the headers
  // sent with it as JSON, [name, value][], whose values no answer gives back.
  `
  ALTER TABLE agent_identities ADD COLUMN wake_url TEXT;
  ALTER TABLE agent_identities ADD COLUMN wake_headers TEXT;
  `,
  // What an agent is woken by besides an address (design/agent-wake.md 11, 12): a subscription its
  // own MCP connection makes, as ChatGPT does, to the `wake` event, with where to send it and the
  // secret to sign it with, until it ends; and whether the address is a Claude task's.
  `
  CREATE TABLE event_subscriptions (
    id TEXT PRIMARY KEY,
    agent_id TEXT NOT NULL REFERENCES agent_identities (id),
    name TEXT NOT NULL,
    arguments TEXT NOT NULL,
    url TEXT NOT NULL,
    secret TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX event_subscriptions_agent ON event_subscriptions (agent_id);
  ALTER TABLE agent_identities ADD COLUMN wake_kind TEXT;
  `,
  // A person's direct message with one of their agents (design/agent-wake.md 14): the agent it is with.
  `
  ALTER TABLE chats ADD COLUMN agent_id TEXT;
  `,
  // When an agent's watching ended without being renewed, or its subscriber ended it (design/agent-wake.md 15).
  `
  ALTER TABLE agent_identities ADD COLUMN watch_ended_at INTEGER;
  `,
  // A web link's card (design/chat.md 29): the link a message has a card for, what its page says as
  // JSON, the picture's digest, and where reading it is (looking, done, none, removed by its writer).
  // What a link's page said is kept a while, so that the same link is not read again and again.
  `
  ALTER TABLE messages ADD COLUMN preview_url TEXT;
  ALTER TABLE messages ADD COLUMN preview TEXT;
  ALTER TABLE messages ADD COLUMN preview_image TEXT;
  ALTER TABLE messages ADD COLUMN preview_state TEXT;
  CREATE INDEX messages_preview_state ON messages (preview_state) WHERE preview_state = 'looking';
  CREATE INDEX messages_preview_image ON messages (preview_image) WHERE preview_image IS NOT NULL;
  CREATE TABLE link_previews (
    url TEXT PRIMARY KEY,
    preview TEXT,
    at INTEGER NOT NULL
  );
  `,
  // A conversation muted for a while (design/chat.md 6.4): until when it tells this person nothing.
  `
  ALTER TABLE chat_members ADD COLUMN muted_until INTEGER;
  `,
  // A space's invite link (design/server.md 6): one link for everyone it is sent to, turned on and
  // off by its managers. Its code is kept so that they see it again; how many days it works, none
  // for no end, so no runs-out day either; when it was turned off or reset. The table is made anew
  // because a link with no end has no expires_at.
  `
  CREATE TABLE invites_new (
    code_hash TEXT PRIMARY KEY,
    kind TEXT NOT NULL CHECK (kind IN ('space', 'reset')),
    space_id TEXT REFERENCES spaces (id),
    account_id TEXT REFERENCES accounts (id),
    created_by TEXT NOT NULL REFERENCES accounts (id),
    created_at INTEGER NOT NULL,
    expires_at INTEGER,
    used_at INTEGER,
    code TEXT,
    days INTEGER,
    ended_at INTEGER
  );
  INSERT INTO invites_new (code_hash, kind, space_id, account_id, created_by, created_at, expires_at, used_at)
    SELECT code_hash, kind, space_id, account_id, created_by, created_at, expires_at, used_at FROM invites;
  DROP TABLE invites;
  ALTER TABLE invites_new RENAME TO invites;
  CREATE INDEX invites_space_link ON invites (space_id) WHERE code IS NOT NULL AND ended_at IS NULL;
  `,
  // Calls (design/calls.md 8.4): one a conversation at a time, LiveKit's room by the same id, and its
  // message in the conversation. Who was in it, by LiveKit's identity (an account, later a guest):
  // whom it rang, when they came in, went out, or said no.
  `
  CREATE TABLE calls (
    id TEXT PRIMARY KEY,
    chat_id TEXT NOT NULL,
    meeting_id TEXT,
    started_by TEXT NOT NULL,
    video INTEGER NOT NULL DEFAULT 0,
    started_at INTEGER NOT NULL,
    answered_at INTEGER,
    ended_at INTEGER,
    message_id TEXT
  );
  CREATE INDEX calls_going ON calls (chat_id) WHERE ended_at IS NULL;
  CREATE TABLE call_people (
    call_id TEXT NOT NULL,
    identity TEXT NOT NULL,
    rung INTEGER NOT NULL DEFAULT 0,
    joined_at INTEGER,
    left_at INTEGER,
    declined_at INTEGER,
    PRIMARY KEY (call_id, identity)
  );
  CREATE INDEX call_people_identity ON call_people (identity);
  ALTER TABLE messages ADD COLUMN call_id TEXT;
  `,
  // Meetings (design/calls.md 3 and 8.4): a link of its own, a time or none, a repeat on the clock
  // of whoever made it, those invited, and a conversation of its own, in no space. The reminders
  // sent, one a meeting's day, so that none goes twice.
  `
  CREATE TABLE meetings (
    id TEXT PRIMARY KEY,
    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    created_by TEXT NOT NULL,
    starts_at INTEGER,
    duration_min INTEGER NOT NULL DEFAULT 30,
    repeat TEXT,
    tz TEXT NOT NULL,
    password TEXT,
    chat_id TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    deleted_at INTEGER
  );
  CREATE TABLE meeting_invites (
    meeting_id TEXT NOT NULL,
    account_id TEXT NOT NULL,
    PRIMARY KEY (meeting_id, account_id)
  );
  CREATE INDEX meeting_invites_account ON meeting_invites (account_id);
  CREATE TABLE meeting_reminders (
    meeting_id TEXT NOT NULL,
    at INTEGER NOT NULL,
    PRIMARY KEY (meeting_id, at)
  );
  ALTER TABLE chats ADD COLUMN meeting_id TEXT;
  `,
  // Guests (design/calls.md 3.6 and 8.4): someone without an account at a meeting's door, by its
  // link; their key, kept as its hash; who let them in or said no. A guest's message in the
  // meeting's chat is written in the name of whoever let them in, with the guest's own.
  `
  CREATE TABLE guests (
    id TEXT PRIMARY KEY,
    meeting_id TEXT NOT NULL,
    name TEXT NOT NULL,
    token_hash TEXT NOT NULL UNIQUE,
    asked_at INTEGER NOT NULL,
    admitted_by TEXT,
    admitted_at INTEGER,
    denied_at INTEGER,
    left_at INTEGER
  );
  CREATE INDEX guests_meeting ON guests (meeting_id);
  ALTER TABLE messages ADD COLUMN guest_id TEXT;
  `,
  // File and folder permissions (design/permissions.md 4.1): what is restricted, by its key, and
  // who set it up; who is on its list; the paths someone stopped seeing, each with the space's
  // number then; on a restricted item's row deleted or moved away, who saw it then.
  `
  CREATE TABLE access (
    space_id TEXT NOT NULL,
    key TEXT NOT NULL,
    path TEXT NOT NULL,
    set_by TEXT NOT NULL,
    set_at INTEGER NOT NULL,
    PRIMARY KEY (space_id, key)
  );
  CREATE TABLE access_grants (
    space_id TEXT NOT NULL,
    key TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('person', 'group')),
    id TEXT NOT NULL,
    added_by TEXT,
    added_at INTEGER NOT NULL,
    PRIMARY KEY (space_id, key, kind, id)
  );
  CREATE TABLE hidden (
    space_id TEXT NOT NULL,
    account_id TEXT NOT NULL,
    seq INTEGER NOT NULL,
    path TEXT NOT NULL
  );
  CREATE INDEX hidden_seq ON hidden (space_id, account_id, seq);
  ALTER TABLE entries ADD COLUMN seen_by TEXT;
  `,
  // Who sees an attached file or something in the trash follows from what uses it (design/permissions.md 2.5, 4.2):
  // key is the file in _attachments/ a note, a list, a board, a record or a piece in the trash links to, or an item in
  // the trash; by_key is what links to it, or for the item where it came from; '' is everyone. Filled once at start.
  `
  CREATE TABLE uses (
    space_id TEXT NOT NULL,
    key TEXT NOT NULL,
    by_key TEXT NOT NULL,
    PRIMARY KEY (space_id, key, by_key)
  );
  CREATE INDEX uses_by ON uses (space_id, by_key);
  `,
  // A person's codes for their other devices (design/join-once.md): each signs one in, once.
  `
  CREATE TABLE device_codes (
    code_hash TEXT PRIMARY KEY,
    account_id TEXT NOT NULL,
    device_id TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    used_at INTEGER,
    used_by TEXT
  );
  `,
  // Webhooks (design/chat.md 35): an address of a room's own that another app writes in it by, its
  // key kept as a digest; one removed keeps its row without the key, for the name on what it wrote.
  // Its messages are written in the name of whoever added it, as a guest's are of whoever let them in.
  `
  CREATE TABLE webhooks (
    id TEXT PRIMARY KEY,
    chat_id TEXT NOT NULL REFERENCES chats (id),
    name TEXT NOT NULL,
    key_hash TEXT UNIQUE,
    added_by TEXT NOT NULL REFERENCES accounts (id),
    added_at INTEGER NOT NULL,
    used_at INTEGER
  );
  CREATE INDEX webhooks_chat ON webhooks (chat_id);
  ALTER TABLE messages ADD COLUMN webhook_id TEXT;
  `,
  // Apps that post in rooms under their own name (design/chat.md 36): one connection for each client
  // that registered, its key's digest only; the spaces it was let into and the private rooms it was
  // added to. It writes as a webhook does, by a row without a key in each room, so that its name and
  // everything that tells another app's words from a person's work as they do for a webhook's. A code
  // on its way to the app keeps the spaces chosen on the page; a logo comes with the registration.
  `
  ALTER TABLE oauth_clients ADD COLUMN logo TEXT;
  ALTER TABLE oauth_codes ADD COLUMN spaces TEXT;
  CREATE TABLE connections (
    id TEXT PRIMARY KEY,
    client_id TEXT NOT NULL UNIQUE REFERENCES oauth_clients (id),
    key_hash TEXT UNIQUE,
    added_at INTEGER NOT NULL
  );
  CREATE TABLE connection_spaces (
    connection_id TEXT NOT NULL REFERENCES connections (id),
    space_id TEXT NOT NULL REFERENCES spaces (id),
    added_by TEXT NOT NULL REFERENCES accounts (id),
    added_at INTEGER NOT NULL,
    PRIMARY KEY (connection_id, space_id)
  );
  CREATE TABLE connection_rooms (
    connection_id TEXT NOT NULL REFERENCES connections (id),
    chat_id TEXT NOT NULL REFERENCES chats (id),
    added_by TEXT NOT NULL REFERENCES accounts (id),
    added_at INTEGER NOT NULL,
    PRIMARY KEY (connection_id, chat_id)
  );
  ALTER TABLE webhooks ADD COLUMN connection_id TEXT REFERENCES connections (id);
  CREATE UNIQUE INDEX webhooks_connection ON webhooks (connection_id, chat_id) WHERE connection_id IS NOT NULL;
  `,
  // Report and Block (design/chat.md 37). Whom someone blocked; a message of theirs in the direct
  // message of the two keeps from whom it was held back, for good. A report keeps a copy of the one
  // message, its files by their digests, until the owner or an admin closes it.
  `
  CREATE TABLE blocks (
    account_id TEXT NOT NULL,
    blocked_id TEXT NOT NULL,
    at INTEGER NOT NULL,
    PRIMARY KEY (account_id, blocked_id)
  );
  CREATE INDEX blocks_blocked ON blocks (blocked_id);
  ALTER TABLE messages ADD COLUMN kept_from TEXT;
  CREATE TABLE reports (
    id TEXT PRIMARY KEY,
    message_id TEXT NOT NULL,
    author_id TEXT,
    author_name TEXT NOT NULL,
    place TEXT,
    body TEXT NOT NULL,
    files TEXT NOT NULL,
    sent_at INTEGER NOT NULL,
    reported_by TEXT NOT NULL,
    reason TEXT NOT NULL,
    note TEXT NOT NULL,
    at INTEGER NOT NULL,
    UNIQUE (message_id, reported_by)
  );
  `,
  // Where an iPhone is rung for a call (design/mobile.md 3.3): an address of its own beside that of
  // its notifications, which takes calls and nothing else.
  `
  ALTER TABLE push_subscriptions ADD COLUMN calls INTEGER NOT NULL DEFAULT 0;
  `,
  // Who forgot their password and asked for a link for a new one (design/server.md 6): one row a
  // person until they set it, or the request is dismissed.
  `
  CREATE TABLE password_requests (
    account_id TEXT PRIMARY KEY REFERENCES accounts (id),
    at INTEGER NOT NULL
  );
  `,
];

export function openDb(file: string): Db {
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  migrate(db);
  nfcPaths(db);
  return db;
}

/**
 * Once: the names of files and folders kept in NFD (a letter and its mark apart) turn NFC, each
 * with a new number so that every device hears of it, and takes it for the same name, moving
 * nothing (design/unicode-names.md 3.3). What is gone, and the record of writes, stay as written.
 */
function nfcPaths(db: Db) {
  if (db.prepare("SELECT 1 FROM meta WHERE key = 'nfc-paths'").get()) return;
  transaction(db, () => {
    const rows = db.prepare('SELECT space_id, key, path FROM entries WHERE deleted = 0').all() as { space_id: string; key: string; path: string }[];
    for (const row of rows) {
      const path = row.path.normalize('NFC');
      if (path === row.path) continue;
      const { seq } = db.prepare('UPDATE spaces SET seq = seq + 1 WHERE id = ? RETURNING seq').get(row.space_id) as { seq: number };
      db.prepare('UPDATE entries SET path = ?, seq = ? WHERE space_id = ? AND key = ?').run(path, seq, row.space_id, row.key);
    }
    db.prepare("INSERT INTO meta (key, value) VALUES ('nfc-paths', '1')").run();
  });
}

function migrate(db: Db) {
  db.exec('CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
  const row = db.prepare("SELECT value FROM meta WHERE key = 'schema'").get() as { value: string } | undefined;
  for (let version = Number(row?.value ?? 0); version < MIGRATIONS.length; version++) {
    transaction(db, () => {
      db.exec(MIGRATIONS[version]!);
      db.prepare("INSERT INTO meta (key, value) VALUES ('schema', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value").run(String(version + 1));
    });
  }
}

/** Runs `run` as one transaction: all of it is kept, or none of it. */
export function transaction<T>(db: Db, run: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = run();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
