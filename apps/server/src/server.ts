import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { serverLink } from '@scrawlnotes/core';
import { Access } from './access';
import { createApp } from './app';
import { Accounts } from './auth';
import { Blobs } from './blobs';
import { Calls } from './calls';
import { Chats } from './chat';
import type { Config } from './config';
import { Connections } from './connections';
import { type Db, openDb } from './db';
import { SpaceFiles } from './files';
import { DeviceCodes } from './deviceCodes';
import { Invites } from './invites';
import { Live } from './live';
import { Guests } from './guests';
import { Meetings } from './meetings';
import type { CallServer } from './livekit';
import { Due } from './due';
import { Notices } from './notices';
import { OAuth } from './oauth';
import { Push, type Sender, vapidKeys } from './push';
import { Spaces } from './spaces';
import { type LinkOptions, previewOf, Unfurls } from './unfurl';
import { type VideoTools, Videos } from './video';
import { Updates } from './updates';
import { type WakeSend, Wakes } from './wake';

/** The server's parts on its data folder, and its app; for running it and for tests. */
export function makeServer(
  config: Config,
  options: {
    now?: () => number;
    pageSize?: number;
    fetchDoc?: typeof fetch;
    sender?: Sender;
    later?: (run: () => void, ms: number) => ReturnType<typeof setTimeout>;
    minSyncLevel?: number;
    /** ffmpeg's, which `serve` finds; none in a test that does not give its own. */
    videoTools?: VideoTools | null;
    /** Reading the pages of messages' links for their cards, which `serve` turns on; off in a test that does not. */
    links?: LinkOptions | null;
    /** What sends an agent's wake; a test gives its own receiver. */
    wakeSend?: WakeSend;
    /** What reads the newest version out from GitHub; a test gives its own. */
    fetchUpdates?: typeof fetch;
    /** LiveKit, which `serve` starts when calls are on; a test gives its own. */
    callServer?: CallServer | null;
  } = {},
) {
  const now = options.now ?? Date.now;
  mkdirSync(config.data, { recursive: true });
  const db: Db = openDb(join(config.data, 'scrawl.db'));
  const blobs = new Blobs(join(config.data, 'blobs'));
  const live = new Live(db);
  const files = new SpaceFiles(db, blobs, now, options.pageSize, (space, seq, to) => live.changed(space, seq, to));
  // What every attached file and item in the trash is used by, from before it was kept (design/permissions.md 4.2).
  files.fillUses();
  // Who sees a restricted file or folder (design/permissions.md).
  const access = new Access(db, files, (people, event) => live.tell(people, event), now);
  files.onRestricted = (space, people) => live.tell(people, { type: 'access', space });
  const accounts = new Accounts(db, { ownerEmail: config.ownerEmail, startedAt: now() }, now);
  const spaces = new Spaces(db, now);
  const invites = new Invites(db, accounts, spaces, config.url, now);
  const deviceCodes = new DeviceCodes(db, accounts, spaces, now);
  // The apps that post in rooms (design/chat.md 36).
  const connections = new Connections(db, spaces, now);
  const oauth = new OAuth(db, accounts, connections, config.url, now, options.fetchDoc);
  const chats = new Chats(db, spaces, blobs, (people, event) => live.tell(people, event), now);
  // Spaces from before messaging get their general rooms.
  chats.openGenerals();
  // Messages written before search came are found too.
  chats.indexMessages();
  // A video that a computer cannot play gets a copy that plays everywhere (design/chat.md 27).
  const videos = options.videoTools ? new Videos(blobs, options.videoTools, (skip) => chats.nextVideo(skip), (hash, result) => chats.videoDone(hash, result)) : null;
  chats.videos = videos;
  // A web link in a message gets a card of what its page says (design/chat.md 29).
  const links = options.links;
  if (links) {
    chats.links = new Unfurls(
      (url) => {
        const kept = chats.keptPreview(url);
        return kept !== undefined ? Promise.resolve(kept) : previewOf(url, blobs, links);
      },
      (skip) => chats.nextLink(skip),
      (id, url, preview) => chats.linkDone(id, url, preview),
    );
  }
  // A push service takes an https address or an email as who sends.
  const subject = config.url.startsWith('https://') ? config.url : 'mailto:push@scrawlwork.com';
  const push = new Push(db, live, chats, vapidKeys(join(config.data, 'vapid.json')), subject, config.url, options.sender, options.later);
  access.push = push;
  // An agent its owner mentions or answers wakes (design/agent-wake.md).
  const wakes = new Wakes(db, push, live, chats, config.url, now, options.wakeSend, options.later);
  wakes.directs();
  chats.onSent = (chat, message) => {
    push.sent(chat, message);
    wakes.sent(chat, message);
  };
  chats.onReport = (account, { title, body, message }) => push.notice(account, { title, body, href: serverLink(config.url), tag: `report:${message}`, space: '', item: message });
  invites.onAsked = (account, { id, name, email }) => push.notice(account, { title: `${name || email} forgot their password`, body: `Send ${email} a link for a new one`, href: serverLink(config.url), tag: `password:${id}`, space: '', item: id });
  chats.onReacted = (chat, message, by, emoji) => push.reacted(chat, message, by, emoji);
  // Voice and video calls (design/calls.md); those left going when the server stopped are over.
  const calls = new Calls(db, chats, live, push, options.callServer ?? null, `${config.url.replace(/^http/, 'ws')}/api/v1/calls`, now, options.later);
  calls.closeLeft();
  // Meetings (design/calls.md 3): their links, times, invites and reminders.
  const meetings = new Meetings(db, chats, calls, live, push, config.url, now);
  // Guests at a meeting's door, by its link (design/calls.md 3.6).
  const guests = new Guests(db, chats, calls, now, options.later);
  meetings.onDeleted = (id) => guests.meetingDeleted(id);
  // A board or a task list written tells whoever it mentions or gives something to.
  const notices = new Notices(db, blobs, push, wakes);
  files.onWrite = (space, path, before, after, by) => notices.written(space, path, before, after, by);
  // Each morning at nine, the work due today and tomorrow.
  const due = new Due(db, blobs, push, now);
  // The newest version out, which `serve` reads now and each day.
  const updates = new Updates(options.fetchUpdates);
  const app = createApp({ config, blobs, files, access, accounts, spaces, live, invites, deviceCodes, oauth, connections, chats, push, wakes, calls, meetings, guests, updates, now, ...(options.minSyncLevel !== undefined && { minSyncLevel: options.minSyncLevel }) });
  return { db, blobs, files, access, accounts, spaces, live, invites, oauth, connections, chats, push, wakes, calls, meetings, guests, notices, due, updates, app };
}
