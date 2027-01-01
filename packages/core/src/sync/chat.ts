import { fold } from '../search';
import { errorOf, ServerClient, type ServerOptions } from './server';

// Messaging on a Scrawl server (design/chat.md): the conversations, their messages and what is
// done to them, through the server's API; the messages are not files, so this is the one way to
// them (PLAN 5.5). And what the app works out of them: a mention's link, a message as plain text
// for a quote, which messages run on under one face, and what changed put into what is kept.

export type ChatKind = 'public' | 'private' | 'direct';
export type ChatNotify = 'all' | 'mentions' | 'off';

export interface ChatPerson {
  id: string;
  name: string;
  /** Their picture's version, read with `picture`; none without one. */
  picture?: string;
}

export interface ChatFile {
  hash: string;
  name: string;
  type: string;
  size: number;
  width?: number;
  height?: number;
  duration?: number;
  thumb?: string;
  /** What a video's picture is coded in, as the server found: `hevc`, `h264` (design/chat.md 27). */
  codec?: string;
  /** A video's H.264 copy, which plays everywhere, once the server made it. */
  play?: string;
  /** The server is looking at a video, and may make a copy of it. */
  preparing?: true;
}

export interface ChatMessage {
  id: string;
  chat: string;
  seq: number;
  author: string;
  agent: string | null;
  /** The agent's name as its person calls it, "Claude Code (Laptop)"; a server from before leaves it out. */
  agentName?: string | null;
  body: string;
  mentions: string[];
  mentionsRoom: boolean;
  replyTo: { id: string; author: string; webhook?: string; text: string; file: string | null; deleted: boolean } | null;
  forwarded: { chat: string; kind: ChatKind; name: string; author: string; authorName: string } | null;
  files: ChatFile[];
  reactions: { emoji: string; people: string[] }[];
  /** What its first web link's page says it is, once the server read it (design/chat.md 29). */
  preview?: LinkPreview;
  /** A meeting's guest wrote it (design/calls.md 12.5): their name; author is whoever let them in. */
  guest?: { id: string; name: string };
  /**
   * Another app wrote it through a room's webhook (design/chat.md 35): the webhook's name; author is whoever added it.
   * `app` when the app was let into the space instead (36): its id, and whether it has a logo.
   */
  webhook?: { id: string; name: string; app?: { id: string; picture: boolean } };
  /** A call's one message (design/calls.md 2.6): the call as it now is; its body is empty. */
  call?: CallState;
  at: number;
  edited: number | null;
  deleted: number | null;
  rev: number;
}

/** A voice or video call in a conversation (design/calls.md 8), as its message carries it and the live channel tells it. */
export interface CallState {
  id: string;
  chat: string;
  video: boolean;
  /** Who started it. */
  by: string;
  startedAt: number;
  /** When someone other than who started it first came in. */
  answeredAt: number | null;
  endedAt: number | null;
  /** Who is in it now. */
  in: string[];
  /** Everyone who came in, the first first. */
  joined: string[];
  /** Whom it rang. */
  rung: string[];
  /** Of them, those who said no. */
  declined: string[];
  /** A meeting's session (design/calls.md 3.5): that meeting; a server from before says nothing. */
  meeting?: string | null;
  /** A meeting's guests in it (design/calls.md 12.5), `guest:<id>` as in `in`, with their names. */
  guests?: { id: string; name: string }[];
  /** Guests at the door, waiting for someone in the call to let them in. */
  knocking?: { id: string; name: string }[];
}

/** A call that is over, as the Calls screen lists it (design/calls.md 18), with what its conversation is called and its people by name. */
export interface PastCall {
  call: CallState;
  /** The room's name or the meeting's; empty in a direct message, which its people name. */
  name: string;
  direct: boolean;
  /** Its meeting was deleted: its conversation is still there. */
  deleted: boolean;
  people: ChatPerson[];
}

/** What coming into a call gives: the call, LiveKit's token and where to take it. */
export interface CallJoined {
  call: CallState;
  token: string;
  url: string;
}

/** What the live channel tells of calls (design/calls.md 8.6). */
export type CallEvent =
  | { type: 'ring'; call: string; chat: string; from: string; video: boolean }
  | { type: 'ring-stop'; call: string; why: 'answered' | 'declined' | 'missed' | 'ended' }
  | { type: 'call'; call: CallState };

/** A web link's card: the page's site, title, a line of what it is about, and its picture among the conversation's files. */
export interface LinkPreview {
  url: string;
  site: string;
  title: string;
  description?: string;
  image?: { hash: string; type: string };
}

/** Whether a message is new to a person: not their own, unless their agent wrote it and mentions them (design/agent-wake.md 2); a webhook's is no one's own. */
export const tellsMe = (message: ChatMessage, me: string, chat?: Pick<ChatInfo, 'agent'>) => message.author !== me || !!message.webhook || (message.agent !== null && (!!chat?.agent || message.mentions.includes(me)));

export interface ChatInfo {
  id: string;
  kind: ChatKind;
  space: string | null;
  spaceName: string;
  name: string;
  topic: string;
  general: boolean;
  createdBy: string;
  createdAt: number;
  archived: number | null;
  members: ChatPerson[];
  gone: string[];
  lastSeq: number;
  last: ChatMessage | null;
  joined: boolean;
  readSeq: number;
  notify: ChatNotify;
  /** Muted for a while (design/chat.md 6.4): until when it tells nothing, whatever `notify` says. */
  mutedUntil?: number;
  hidden: boolean;
  unread: number;
  alerts: number;
  reads: { [account: string]: number } | null;
  /** Whether this person changes the room and archives it: whoever opened it and its space's managers; a server from before says nothing. */
  manage?: boolean;
  /** A direct message with one of this person's agents (design/agent-wake.md 14): that agent, by its name now. */
  agent?: { id: string; name: string };
  /** A meeting's conversation (design/calls.md 3.7): that meeting. In no list; it tells no one. */
  meeting?: string;
}

/** A meeting (design/calls.md 3): its link, its time or none, its repeat, those invited, its conversation and its call going on. */
export interface MeetingInfo {
  id: string;
  name: string;
  link: string;
  /** Who made it, who alone changes and deletes it. */
  by: string;
  /** Its first time; null for a link for later. */
  startsAt: number | null;
  durationMin: number;
  repeat: 'weekdays' | 'weekly' | null;
  /** The zone whose clock its repeat keeps. */
  tz: string;
  password: string | null;
  chat: string;
  invited: string[];
  /** Who made it and those invited, by name. */
  people: { id: string; name: string }[];
  /** Its next time not yet over; null without a time or once it is past. */
  next: number | null;
  /** Its times in the stretch asked for. */
  times: number[];
  call: CallState | null;
}

/** What a meeting is made or changed with; left out, a field stays as it was. */
export interface MeetingInput {
  name?: string;
  startsAt?: number | null;
  durationMin?: number;
  repeat?: MeetingInfo['repeat'];
  tz?: string;
  invite?: string[];
  password?: string | null;
}

/** A conversation's files and links, the latest first, for its Info window (design/chat.md, 8.1). */
export interface ChatShared {
  files: { message: string; author: string; at: number; file: ChatFile }[];
  links: { message: string; author: string; webhook?: string; at: number; url: string; text: string }[];
}

/** A room's webhook (design/chat.md 35), as whoever changes the room sees it: never its address, which is told once, as it is added. */
export interface ChatWebhook {
  id: string;
  name: string;
  addedBy: string;
  addedAt: number;
  /** When its last message came. */
  usedAt: number | null;
}

/** An app let into a space (design/chat.md 36), as a private room of it sees it: who added it to the room and when, null while it is not in it. */
export interface RoomConnection {
  id: string;
  name: string;
  picture: boolean;
  added: { by: string; at: number } | null;
}

/** What changed after a cursor: every conversation someone is in as it now is, and the messages new or changed. */
export interface ChatChanges {
  chats: ChatInfo[];
  /** The public rooms of their spaces they are not in (design/chat.md 33); a server from before says nothing. */
  joinable?: ChatInfo[];
  /** Whom the person blocked; a server from before says nothing. */
  blocked?: ChatBlocked[];
  messages: ChatMessage[];
  cursor: number;
  full?: true;
  more?: true;
}

/** Someone a person blocked (design/chat.md 37). */
export interface ChatBlocked {
  id: string;
  name: string;
}

/** Why a message is reported. */
export type ReportReason = 'harassment' | 'spam' | 'content' | 'other';

/** A reported message, for the owner and the admins: a copy, and everyone who reported it. */
export interface ChatReport {
  message: string;
  /** Who wrote it; null for an app's or a guest's. */
  author: string | null;
  authorName: string;
  /** The room, `#dev`, or the meeting; null in a direct message. */
  place: string | null;
  body: string;
  files: ChatFile[];
  at: number;
  deleted: boolean;
  by: { id: string; name: string; reason: ReportReason; note: string }[];
}

export interface ChatPage {
  messages: ChatMessage[];
  older: boolean;
  newer: boolean;
}

/** What messages are looked for (design/chat.md, 7): the words, and who wrote them, where, what they have and when. */
export interface ChatQuery {
  q?: string;
  /** Who wrote it: an account. */
  from?: string;
  /** Its conversation. */
  in?: string;
  has?: ChatHas;
  /** Written at this time or after, before `until`, in milliseconds. */
  since?: number;
  until?: number;
  /** The next page: the `next` of the one before. */
  before?: number;
  limit?: number;
}

/** What a message found has: photos and videos, other files, voice messages, code, web links. */
export type ChatHas = 'photos' | 'files' | 'voice' | 'code' | 'links';

/** Messages found, the newest first, with their conversations; `next` is where the next page starts, null at the last. */
export interface ChatFound {
  messages: ChatMessage[];
  chats: ChatInfo[];
  next: number | null;
}

/** What the live channel brings of messaging (design/chat.md, 11.3). */
export type ChatEvent =
  | { type: 'message'; chat: string; message: ChatMessage; reacted?: { by: string; emoji: string } }
  | { type: 'chat'; cursor: number }
  | { type: 'typing'; chat: string; account: string }
  | { type: 'presence'; active: string[] }
  | { type: 'presence'; account: string; active: boolean }
  | ChatNoticeEvent
  | ChatOpenedEvent
  | ChatWakeEvent
  | CallEvent
  | { type: 'meetings' };

/** Cards and tasks the person opened on a device, how many ms ago: their notifications go everywhere (design/notifications.md 19). */
export interface ChatOpenedEvent {
  type: 'opened';
  items: { space: string; item: string; ago: number }[];
}

/**
 * How the waking of an agent by a person's message goes (design/agent-wake.md 13), the line under
 * it for them alone: being sent, to be tried again, reached, worked on, not answered for long,
 * answered (the line goes), or not reached at all.
 */
export type WakeState = 'sending' | 'again' | 'sent' | 'working' | 'late' | 'answered' | 'failed';

export interface ChatWakeEvent {
  type: 'wake';
  chat: string;
  message: string;
  agent: string;
  name: string;
  state: WakeState;
  /** For `again`: when it is tried again, in ms. */
  again?: number;
  /** Not `failed`: what an app made before `state` reads. */
  ok: boolean;
}

/** A card or a task told this person something (design/notifications.md): what its notification says and what a click opens. */
export interface ChatNoticeEvent {
  type: 'notice';
  title: string;
  body: string;
  href: string;
  tag: string;
  space: string;
  item: string;
}

/** What a message is sent with. */
export interface ChatSend {
  id: string;
  body: string;
  replyTo?: string | null;
  files?: ChatFile[];
  forwardOf?: string;
}

const json = (method: string, body: unknown): RequestInit => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

/** The server's messaging, for one person on one device. */
export class ChatClient {
  private readonly client: ServerClient;

  constructor(options: ServerOptions) {
    this.client = new ServerClient(options);
  }

  /** Every conversation, without a cursor; with one, what changed after it. `signal`: how it is given up, in place of after a time. */
  changes(cursor: number | null, signal?: AbortSignal): Promise<ChatChanges> {
    return this.client.json(cursor === null ? '/chat' : `/chat/changes?cursor=${cursor}`, signal && { signal });
  }

  chat(id: string): Promise<ChatInfo> {
    return this.client.json(`/chat/${encodeURIComponent(id)}`);
  }

  /** A page of a conversation: its latest, those before or after a place, or those around a message. */
  messages(chat: string, query: { before?: number; after?: number; around?: string; limit?: number } = {}): Promise<ChatPage> {
    const params = new URLSearchParams(Object.entries(query).flatMap(([key, value]) => (value === undefined ? [] : [[key, String(value)]])));
    const asked = params.toString();
    return this.client.json(`/chat/${encodeURIComponent(chat)}/messages${asked ? `?${asked}` : ''}`);
  }

  send(chat: string, message: ChatSend): Promise<ChatMessage> {
    return this.client.json(`/chat/${encodeURIComponent(chat)}/messages`, json('POST', message));
  }

  edit(message: string, body: string): Promise<ChatMessage> {
    return this.client.json(`/chat/messages/${encodeURIComponent(message)}`, json('PATCH', { body }));
  }

  remove(message: string): Promise<ChatMessage> {
    return this.client.json(`/chat/messages/${encodeURIComponent(message)}`, { method: 'DELETE' });
  }

  /** Takes a link's card off a message of one's own; the link stays. */
  removePreview(message: string): Promise<ChatMessage> {
    return this.client.json(`/chat/messages/${encodeURIComponent(message)}/preview`, { method: 'DELETE' });
  }

  /** Who a report of this message goes to. */
  reportTo(message: string): Promise<{ id: string; name: string }[]> {
    return this.client.json(`/chat/messages/${encodeURIComponent(message)}/report`);
  }

  /** Reports a message to those who run the server. */
  async report(message: string, input: { reason: ReportReason; note: string }): Promise<void> {
    const response = await this.client.request(`/chat/messages/${encodeURIComponent(message)}/report`, json('POST', input));
    if (!response.ok) throw await errorOf(response);
  }

  /** Blocks someone, or unblocks them; everyone blocked comes back. */
  block(account: string, on: boolean): Promise<ChatBlocked[]> {
    return this.client.json(`/me/blocks/${encodeURIComponent(account)}`, { method: on ? 'PUT' : 'DELETE' });
  }

  /** The reports open and the words not allowed, for the owner and the admins. */
  reports(): Promise<{ reports: ChatReport[]; words: string[] }> {
    return this.client.json('/server/reports');
  }

  /** Closes a message's reports, their copy with them. */
  async closeReport(message: string): Promise<void> {
    const response = await this.client.request(`/server/reports/${encodeURIComponent(message)}`, { method: 'DELETE' });
    if (!response.ok) throw await errorOf(response);
  }

  /** Deletes a reported message, in a conversation this person is not in too. */
  async removeReported(message: string): Promise<void> {
    const response = await this.client.request(`/server/reports/${encodeURIComponent(message)}/message`, { method: 'DELETE' });
    if (!response.ok) throw await errorOf(response);
  }

  setWords(words: string[]): Promise<string[]> {
    return this.client.json('/server/words', json('PUT', { words }));
  }

  react(message: string, emoji: string, on: boolean): Promise<ChatMessage> {
    return this.client.json(`/chat/messages/${encodeURIComponent(message)}/reactions/${encodeURIComponent(emoji)}`, { method: on ? 'PUT' : 'DELETE' });
  }

  read(chat: string, seq: number): Promise<ChatInfo> {
    return this.client.json(`/chat/${encodeURIComponent(chat)}/read`, json('POST', { seq }));
  }

  setMine(chat: string, mine: { notify?: ChatNotify | null; hidden?: boolean; mutedUntil?: number | null }): Promise<ChatInfo> {
    return this.client.json(`/chat/${encodeURIComponent(chat)}/me`, json('PATCH', mine));
  }

  direct(people: string[]): Promise<ChatInfo> {
    return this.client.json('/chat/direct', json('POST', { people }));
  }

  openRoom(room: { space: string; name: string; topic?: string; kind: 'public' | 'private'; members?: string[] }): Promise<ChatInfo> {
    return this.client.json('/chat/rooms', json('POST', room));
  }

  changeRoom(chat: string, change: { name?: string; topic?: string; kind?: 'public' | 'private'; archived?: boolean }): Promise<ChatInfo> {
    return this.client.json(`/chat/${encodeURIComponent(chat)}`, json('PATCH', change));
  }

  /** Deletes a room for everyone, with its messages and files (design/chat.md 31). */
  async deleteRoom(chat: string): Promise<void> {
    const response = await this.client.request(`/chat/${encodeURIComponent(chat)}`, { method: 'DELETE' });
    if (!response.ok) throw await errorOf(response);
  }

  /** A room's webhooks; refused to whoever cannot change the room. */
  webhooks(chat: string): Promise<ChatWebhook[]> {
    return this.client.json(`/chat/${encodeURIComponent(chat)}/webhooks`);
  }

  /** Adds a webhook: its address comes back this once. */
  addWebhook(chat: string, name: string): Promise<{ webhook: ChatWebhook; url: string }> {
    return this.client.json(`/chat/${encodeURIComponent(chat)}/webhooks`, json('POST', { name }));
  }

  async removeWebhook(chat: string, webhook: string): Promise<void> {
    const response = await this.client.request(`/chat/${encodeURIComponent(chat)}/webhooks/${encodeURIComponent(webhook)}`, { method: 'DELETE' });
    if (!response.ok) throw await errorOf(response);
  }

  /** The apps a private room's space has, which post in it once added; refused to whoever cannot change the room. */
  connections(chat: string): Promise<RoomConnection[]> {
    return this.client.json(`/chat/${encodeURIComponent(chat)}/connections`);
  }

  async addConnection(chat: string, connection: string): Promise<void> {
    const response = await this.client.request(`/chat/${encodeURIComponent(chat)}/connections`, json('POST', { connection }));
    if (!response.ok) throw await errorOf(response);
  }

  async removeConnection(chat: string, connection: string): Promise<void> {
    const response = await this.client.request(`/chat/${encodeURIComponent(chat)}/connections/${encodeURIComponent(connection)}`, { method: 'DELETE' });
    if (!response.ok) throw await errorOf(response);
  }

  rooms(space: string): Promise<ChatInfo[]> {
    return this.client.json(`/spaces/${encodeURIComponent(space)}/rooms`);
  }

  join(chat: string): Promise<ChatInfo> {
    return this.client.json(`/chat/${encodeURIComponent(chat)}/join`, { method: 'POST' });
  }

  add(chat: string, accounts: string[]): Promise<ChatInfo> {
    return this.client.json(`/chat/${encodeURIComponent(chat)}/members`, json('POST', { accounts }));
  }

  async leave(chat: string, account: string): Promise<void> {
    const response = await this.client.request(`/chat/${encodeURIComponent(chat)}/members/${encodeURIComponent(account)}`, { method: 'DELETE' });
    if (!response.ok) throw await errorOf(response);
  }

  shared(chat: string): Promise<ChatShared> {
    return this.client.json(`/chat/${encodeURIComponent(chat)}/shared`);
  }

  /** Messages found by their words, narrowed (design/chat.md, 7). */
  search(query: ChatQuery): Promise<ChatFound> {
    const params = new URLSearchParams(Object.entries(query).flatMap(([key, value]) => (value === undefined || value === '' ? [] : [[key, String(value)]])));
    return this.client.json(`/chat/search?${params}`);
  }

  /** The server's own key, which a browser subscribes to its push service with (design/chat.md, 11.4). */
  async pushKey(): Promise<string> {
    return (await this.client.json<{ key: string }>('/push/key')).key;
  }

  /** This browser's subscription, for this device: the server sends it notifications. */
  async subscribePush(subscription: { endpoint: string; keys: { p256dh: string; auth: string } }): Promise<void> {
    const response = await this.client.request('/push/subscriptions', json('POST', subscription));
    if (!response.ok) throw await errorOf(response);
  }

  /** Where this iPhone is rung for a call (design/mobile.md 3.3): its own address, beside that of its notifications. */
  async subscribeCalls(subscription: { endpoint: string; keys: { p256dh: string; auth: string } }): Promise<void> {
    const response = await this.client.request('/push/calls', json('POST', subscription));
    if (!response.ok) throw await errorOf(response);
  }

  /** Notifications off in this browser: the server forgets its subscription. */
  async unsubscribePush(endpoint: string): Promise<void> {
    const response = await this.client.request('/push/subscriptions', json('DELETE', { endpoint }));
    if (!response.ok) throw await errorOf(response);
  }

  /** A test notification to this device; how many of its browsers it went to. */
  async testPush(): Promise<number> {
    return (await this.client.json<{ sent: number }>('/push/test', { method: 'POST' })).sent;
  }

  /** A card or a task opened here: a notice of it waiting for the person's other devices is not sent (design/notifications.md 9.3). */
  async opened(space: string, item: string): Promise<void> {
    const response = await this.client.request('/opened', json('POST', { space, item }));
    if (!response.ok) throw await errorOf(response);
  }

  /** Starts a call in a conversation, or comes into the one going on there (design/calls.md 8.5). */
  startCall(chat: string, video: boolean): Promise<CallJoined> {
    return this.client.json(`/chat/${encodeURIComponent(chat)}/calls`, json('POST', { video }));
  }

  joinCall(call: string): Promise<CallJoined> {
    return this.client.json(`/calls/${encodeURIComponent(call)}/join`, { method: 'POST' });
  }

  /** Says no to a call ringing: it stops ringing on this person's devices. */
  async declineCall(call: string): Promise<void> {
    const response = await this.client.request(`/calls/${encodeURIComponent(call)}/decline`, { method: 'POST' });
    if (!response.ok) throw await errorOf(response);
  }

  /** A call as it is now, for someone who may be in it. */
  call(call: string): Promise<CallState> {
    return this.client.json(`/calls/${encodeURIComponent(call)}`);
  }

  /** The calls and meetings that are over which this person had a part in, the latest first, twenty at a time: those started before `before`. */
  pastCalls(before?: number): Promise<{ calls: PastCall[]; more: boolean }> {
    return this.client.json(`/calls${before === undefined ? '' : `?before=${before}`}`);
  }

  /** The meetings this person made or is invited to (design/calls.md 8.5); the app works out their times. */
  meetings(): Promise<MeetingInfo[]> {
    return this.client.json('/meetings');
  }

  meeting(id: string): Promise<MeetingInfo> {
    return this.client.json(`/meetings/${encodeURIComponent(id)}`);
  }

  createMeeting(input: MeetingInput): Promise<MeetingInfo> {
    return this.client.json('/meetings', json('POST', input));
  }

  changeMeeting(id: string, input: MeetingInput): Promise<MeetingInfo> {
    return this.client.json(`/meetings/${encodeURIComponent(id)}`, json('PATCH', input));
  }

  async deleteMeeting(id: string): Promise<void> {
    const response = await this.client.request(`/meetings/${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (!response.ok) throw await errorOf(response);
  }

  /** Comes into a meeting's call, starting it when none goes on. */
  joinMeeting(id: string): Promise<CallJoined> {
    return this.client.json(`/meetings/${encodeURIComponent(id)}/join`, { method: 'POST' });
  }

  /** Lets a guest waiting at a meeting's door into its call (design/calls.md 12.5). */
  async admitGuest(guest: string): Promise<void> {
    const response = await this.client.request(`/guests/${encodeURIComponent(guest)}/admit`, { method: 'POST' });
    if (!response.ok) throw await errorOf(response);
  }

  async denyGuest(guest: string): Promise<void> {
    const response = await this.client.request(`/guests/${encodeURIComponent(guest)}/deny`, { method: 'POST' });
    if (!response.ok) throw await errorOf(response);
  }

  /** A conversation as a zip of Markdown and its files, its days and times in `timeZone` (design/chat.md, 10). */
  async export(chat: string, timeZone: string): Promise<Blob> {
    const response = await this.client.request(`/chat/${encodeURIComponent(chat)}/export?tz=${encodeURIComponent(timeZone)}`);
    if (!response.ok) throw await errorOf(response);
    return response.blob();
  }
}

/** An id for a message, made before it is sent, so that one sent again after a lost answer is written once. */
export const newMessageId = () => `m-${crypto.randomUUID()}`;

// ---------- mentions ----------

/** A person mentioned, as the message has it: `[@Mert Kaya](scrawl:person/<id>)`. */
export const personLink = (name: string, id: string) => `[@${name.replace(/[[\]\\]/g, '')}](scrawl:person/${encodeURIComponent(id)})`;

/** The words that mention everyone in a room: @here and @everyone as Slack's people write them, and @room; all three tell everyone. */
export const ROOM_WORDS = ['room', 'here', 'everyone'] as const;

/** Everyone in a room mentioned with one of those words, as the message shows it. */
export const roomMention = (word: (typeof ROOM_WORDS)[number]) => `[@${word}](scrawl:room)`;

/** The person a mention's address names, or null for any other address. */
export function mentioned(href: string): string | null {
  const match = /^scrawl:person\/(.+)$/.exec(href);
  if (!match) return null;
  try {
    return decodeURIComponent(match[1]!);
  } catch {
    return match[1]!;
  }
}

/**
 * The mention being typed before the cursor: `@` at the start of the text or after a space, and
 * what follows it up to the cursor; null when there is none.
 */
export function mentionAt(text: string, cursor: number): { from: number; query: string } | null {
  const before = text.slice(0, cursor);
  const match = /(^|[\s([])@([\p{L}\p{N}._-]{0,30})$/u.exec(before);
  if (!match) return null;
  return { from: cursor - match[2]!.length - 1, query: match[2]! };
}

// ---------- links to Scrawl ----------

/** What a chip in a message can point at: a note, a list or a task, a board or a card, a collection or a record. */
export type ChipKind = 'note' | 'tasks' | 'task' | 'board' | 'card' | 'collection' | 'record';

const ITEM_KINDS = new Set<string>(['note', 'tasks', 'task', 'board', 'card', 'collection', 'record']);

/** Something of a space a message points at (design/chat.md, 3.7): its kind, the space by its id, its path in the space, and the id of a task, a card or a record, which finds it after it moved. */
export interface ChipRef {
  kind: ChipKind;
  space: string;
  path: string;
  id?: string;
  /** A comment on the card, which a notification of a mention in it opens at (design/notifications.md 6). */
  comment?: string;
}

/** A chip's address: `scrawl:item/card/sp-…/Sales%2FDeals.board.json?id=…`, `&comment=…` at a comment. */
export function itemLink(item: ChipRef): string {
  const at = item.id && item.comment ? `&comment=${encodeURIComponent(item.comment)}` : '';
  return `scrawl:item/${item.kind}/${encodeURIComponent(item.space)}/${encodeURIComponent(item.path)}${item.id ? `?id=${encodeURIComponent(item.id)}${at}` : ''}`;
}

/** What a chip's address points at; null for any other address. */
export function parseItemLink(href: string): ChipRef | null {
  const match = /^scrawl:item\/([a-z]+)\/([^/?]+)\/([^?]*)(?:\?id=([^&]+)(?:&comment=(.+))?)?$/.exec(href);
  if (!match || !ITEM_KINDS.has(match[1]!)) return null;
  try {
    return {
      kind: match[1] as ChipKind,
      space: decodeURIComponent(match[2]!),
      path: decodeURIComponent(match[3]!),
      ...(match[4] && { id: decodeURIComponent(match[4]) }),
      ...(match[5] && { comment: decodeURIComponent(match[5]) }),
    };
  } catch {
    return null;
  }
}

/**
 * A text's mentions made as the app writes them, for an agent that writes `@Name`: `@` and the
 * name of one of `people`, full or the first alone when only one has it, and `@room` when `room`
 * (design/chat.md 9, design/notifications.md 8). One made already, an address and a name inside a
 * word stay as they are.
 */
export function withMentions(text: string, people: readonly { id: string; name: string }[], room = false): string {
  // Each name as it is written, found by its folded form: Şahin is Sahin too.
  const names = new Map<string, { id: string; name: string } | (typeof ROOM_WORDS)[number]>();
  const written = new Set<string>();
  if (room) {
    for (const word of ROOM_WORDS) {
      names.set(word, word);
      written.add(word);
    }
  }
  const firsts = new Map<string, { person: { id: string; name: string }; as: string }[]>();
  for (const person of people) {
    names.set(fold(person.name.trim().replace(/\s+/g, ' ')), person);
    written.add(person.name.trim()).add(fold(person.name.trim()));
    const first = person.name.trim().split(/\s+/)[0] ?? '';
    if (first) firsts.set(fold(first), [...(firsts.get(fold(first)) ?? []), { person, as: first }]);
  }
  for (const [first, those] of firsts) {
    if (those.length !== 1 || names.has(first)) continue;
    names.set(first, those[0]!.person);
    written.add(those[0]!.as).add(first);
  }
  const longest = [...written].sort((a, b) => b.length - a.length).map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+'));
  if (!longest.length) return text;
  // Not one already made: a mention's words are in brackets.
  const pattern = new RegExp(`(^|[^\\p{L}\\p{N}\\[@])@(${longest.join('|')})(?![\\p{L}\\p{N}])`, 'giu');
  return text.replace(pattern, (whole, before: string, name: string) => {
    const who = names.get(fold(name.replace(/\s+/g, ' ')));
    if (!who) return whole;
    return `${before}${typeof who === 'string' ? roomMention(who) : personLink(who.name, who.id)}`;
  });
}

/** The people a text mentions, by id, each once, in the order they come: `[@Mert Kaya](scrawl:person/<id>)`. */
export function mentionsOf(markdown: string): string[] {
  const found = new Set<string>();
  for (const match of markdown.matchAll(/\]\((scrawl:person\/[^)\s]+)\)/g)) {
    const id = mentioned(match[1]!);
    if (id) found.add(id);
  }
  return [...found];
}

/** A chip as a message has it: its name as the link's words, where it is as its title. */
export function itemChip(item: ChipRef, name: string, where: string): string {
  const words = name.replace(/[[\]\\]/g, '').trim() || item.path;
  return `[${words}](${itemLink(item)}${where ? ` "${where.replace(/["\\]/g, '')}"` : ''})`;
}

/** A message's address, by its server's address, its conversation and its id: `scrawl:chat/<server>/<chat>/<message>`. */
/** A message's address; with `message` empty, the conversation's own. */
export function chatLink(server: string, chat: string, message: string): string {
  return `scrawl:chat/${encodeURIComponent(server)}/${encodeURIComponent(chat)}/${encodeURIComponent(message)}`;
}

/** Where a meeting's notification opens: its window (design/calls.md 3.4). */
export function meetingLink(server: string, meeting: string): string {
  return `scrawl:meeting/${encodeURIComponent(server)}/${encodeURIComponent(meeting)}`;
}

export function parseMeetingLink(href: string): { server: string; meeting: string } | null {
  const match = /^scrawl:meeting\/([^/]+)\/([^/]+)$/.exec(href);
  if (!match) return null;
  try {
    return { server: decodeURIComponent(match[1]!), meeting: decodeURIComponent(match[2]!) };
  } catch {
    return null;
  }
}

/** A server's page in Settings, as a report's notification opens it: `scrawl:server/<server>`. */
export const serverLink = (server: string) => `scrawl:server/${encodeURIComponent(server)}`;

/** The message an address points at, or the conversation with `message` empty; null for any other address. */
export function parseChatLink(href: string): { server: string; chat: string; message: string } | null {
  const match = /^scrawl:chat\/([^/]+)\/([^/]+)\/([^/]*)$/.exec(href);
  if (!match) return null;
  try {
    return { server: decodeURIComponent(match[1]!), chat: decodeURIComponent(match[2]!), message: decodeURIComponent(match[3]!) };
  } catch {
    return null;
  }
}

// ---------- reading a message ----------

/**
 * A message's words as they read, as Copy message puts them: without Markdown's marks, a link as
 * its words, a mention as `@Name`, its lines and its lists' marks kept; `lists: false` drops those marks.
 */
export function readableText(body: string, lists = true): string {
  return body
    .replace(/```[^\n]*\n([\s\S]*?)(```|$)/g, '$1')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/(\*\*|__|~~)(.+?)\1/g, '$2')
    .replace(/(^|[^\w*])[*_]([^*_\n]+)[*_](?=[^\w*]|$)/gm, '$1$2')
    .replace(lists ? /^[ \t]{0,3}(#{1,6}[ \t]+|>[ \t]?)/gm : /^\s{0,3}(#{1,6}\s+|>\s?|[-*+]\s+|\d+[.)]\s+)/gm, '')
    .replace(/\\([\\`*_{}[\]()#+\-.!>~|])/g, '$1')
    .trim();
}

/** A table's rows as words, a dot between the cells, and no line under its head. */
const tablesAsWords = (body: string) =>
  body.replace(/^[ \t]*\|(.+)\|[ \t]*$/gm, (_, row: string) => (/^[\s:|-]+$/.test(row) ? '' : row.split(/(?<!\\)\|/).map((cell) => cell.trim()).filter(Boolean).join(' · ')));

/** A message as plain text, for a quote, a list's line and a notification: as it reads, lines run together. */
export function plainText(body: string): string {
  return readableText(tablesAsWords(body), false).replace(/\s+/g, ' ').trim();
}

/** How long a person's messages run on under one face. */
const RUN_MS = 5 * 60 * 1000;

/** Whether a message runs on under the face of the one before it: the same writer, within five minutes, the same day. */
export function continues(before: ChatMessage | undefined, message: ChatMessage): boolean {
  if (!before || before.author !== message.author || before.agent !== message.agent || before.guest?.id !== message.guest?.id || before.webhook?.id !== message.webhook?.id) return false;
  if (message.forwarded || message.at - before.at > RUN_MS) return false;
  return new Date(before.at).toDateString() === new Date(message.at).toDateString();
}

// ---------- what is kept ----------

/** A conversation's messages with these put in: each by its id, in order. */
export function withMessages(list: ChatMessage[], messages: ChatMessage[]): ChatMessage[] {
  if (!messages.length) return list;
  const byId = new Map(list.map((message) => [message.id, message]));
  for (const message of messages) {
    const kept = byId.get(message.id);
    // An older copy never takes the place of a newer one.
    if (!kept || kept.rev <= message.rev) byId.set(message.id, message);
  }
  return [...byId.values()].sort((a, b) => a.seq - b.seq);
}

/** What a device keeps of one server's messaging. */
export interface ChatKept {
  chats: ChatInfo[];
  joinable?: ChatInfo[];
  messages: { [chat: string]: ChatMessage[] };
  cursor: number | null;
}

/**
 * What changed, put into what is kept: the conversations as they now are, those no longer there
 * left with their messages; the messages put in their conversations. `reading`: a room read without
 * being in it, whose messages stay while it is.
 */
export function applyChatChanges(kept: ChatKept, changes: ChatChanges, reading?: string): ChatKept & { joinable: ChatInfo[] } {
  const ids = new Set(changes.chats.map((chat) => chat.id));
  if (reading) ids.add(reading);
  const messages: ChatKept['messages'] = {};
  for (const [chat, list] of Object.entries(kept.messages)) if (ids.has(chat)) messages[chat] = list;
  const byChat = new Map<string, ChatMessage[]>();
  for (const message of changes.messages) byChat.set(message.chat, [...(byChat.get(message.chat) ?? []), message]);
  for (const [chat, list] of byChat) if (ids.has(chat)) messages[chat] = withMessages(messages[chat] ?? [], list);
  return { chats: changes.chats, joinable: changes.joinable ?? [], messages, cursor: changes.cursor };
}
