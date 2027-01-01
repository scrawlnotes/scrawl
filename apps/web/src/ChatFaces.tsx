import type { ChatInfo, ChatMessage } from '@scrawlnotes/core';
import { locale, t } from '@scrawlnotes/i18n';
import type { ReactNode } from 'react';
import type { ChatServer } from './chatStore';
import { isPhone } from './device';
import { hueOf } from './hue';
import { Icon } from './Icon';
import { useAppLogo, usePicture } from './pictures';
import { clockTime } from './text';

// What Chat's windows show of people and conversations alike: a face in its colour with its dot,
// what a conversation is called and the mark before its name, someone's name by id, and times.

/** A day as a message's link back names it: Oct 24, and the year when it is not this one. */
export function shortDay(at: number): string {
  const day = new Date(at);
  return day.toLocaleDateString(locale(), { month: 'short', day: 'numeric', ...(day.getFullYear() !== new Date().getFullYear() && { year: 'numeric' }) });
}

/** A day as what was said on it is under: Today, Yesterday, its weekday within a week. */
export function dayOf(at: number): string {
  const day = new Date(at);
  const today = new Date();
  const days = Math.round((new Date(today.toDateString()).getTime() - new Date(day.toDateString()).getTime()) / 86_400_000);
  if (days === 0) return t('chat.today');
  if (days === 1) return t('chat.yesterday');
  if (days < 7) return day.toLocaleDateString(locale(), { weekday: 'long', month: 'short', day: 'numeric' });
  return day.toLocaleDateString(locale(), { month: 'short', day: 'numeric', ...(day.getFullYear() !== today.getFullYear() && { year: 'numeric' }) });
}

/** Someone's name in a conversation, from the people the server named; Someone when it named them nowhere. */
export function namesOf(server: ChatServer): (id: string) => string {
  const names = new Map<string, string>();
  for (const chat of server.chats) for (const person of chat.members) names.set(person.id, person.name);
  return (id) => names.get(id) || t('card.someone');
}

/** Who a message is from, by name: the app a webhook writes for, else its author (design/chat.md 35). */
export const writerOf = (message: Pick<ChatMessage, 'author' | 'webhook'>, nameOf: (id: string) => string) => message.webhook?.name ?? nameOf(message.author);

/** What a conversation is called in the list and over it: a room's name, or the others in a direct message. */
export function titleOf(chat: ChatInfo, me: string): string {
  if (chat.kind !== 'direct') return chat.name;
  if (chat.agent) return chat.agent.name;
  const others = chat.members.filter((person) => person.id !== me);
  if (others.length === 1) return others[0]!.name;
  return others.map((person) => person.name.split(/\s+/)[0]).join(', ');
}

/** What the box to write in says: whom a message goes to, a room with its space, since many have a general. */
export function messageTo(chat: ChatInfo, me: string): string {
  if (chat.kind === 'direct') return t('chat.messageTo', { name: titleOf(chat, me) });
  return chat.spaceName ? t('chat.messageToIn', { name: `#${chat.name}`, space: chat.spaceName }) : t('chat.messageTo', { name: `#${chat.name}` });
}

export const others = (chat: ChatInfo, me: string) => chat.members.filter((person) => person.id !== me);

export { hueOf };

/** An app that posts in rooms under its own name (design/chat.md 36), and the server its logo is on. */
export interface AppFace {
  url: string;
  id: string;
  picture: boolean;
}

/** The app that wrote a message, for its face; undefined for a person's and for a webhook's, which has no logo. */
export const appOf = (message: Pick<ChatMessage, 'webhook'>, url: string): AppFace | undefined => message.webhook?.app && { url, ...message.webhook.app };

/** A person's round face with their initial; an agent's is a square (design/chat.md, 9), and an app's, with its logo. */
export function Face({ id, name, size = 'md', online = false, agent = false, webhook = false, app }: { id: string; name: string; size?: 'sm' | 'xs' | 'md' | 'lg' | 'xl'; online?: boolean; agent?: boolean; webhook?: boolean; app?: AppFace }) {
  return (
    <span className={`ch-face ${size} ${agent ? 'ag' : webhook || app ? 'wh' : `h${hueOf(id)}`}`} aria-hidden="true">
      {app?.picture ? <AppLogo app={app}>{faceText(name)}</AppLogo> : <PictureOr id={agent || webhook || app ? undefined : id}>{faceText(name)}</PictureOr>}
      {online && <i />}
    </span>
  );
}

/** What a face shows: a name's first letter; ChatGPT's is GPT, its C being Claude's too. */
export function faceText(name: string | null | undefined): ReactNode {
  const shown = (name ?? '').trim();
  if (/^chatgpt\b/i.test(shown)) return <span className="face-gpt">GPT</span>;
  return (shown[0] ?? '?').toUpperCase();
}

/** A person's picture, filling the round it is in, once it is read; what is given, their initial, until then and without one. */
export function PictureOr({ id, children }: { id: string | undefined; children: ReactNode }) {
  const shown = usePicture(id);
  return shown ? <img className="face-pic" src={shown} alt="" loading="lazy" decoding="async" /> : <>{children}</>;
}

function AppLogo({ app, children }: { app: AppFace; children: ReactNode }) {
  const shown = useAppLogo(app.url, app.id);
  return shown ? <img className="face-pic" src={shown} alt="" loading="lazy" decoding="async" /> : <>{children}</>;
}

let cachedTimeLocale = '';
let cachedTimeFmt: Intl.DateTimeFormat | null = null;
export const timeOf = (at: number) => {
  if (isPhone()) return clockTime(at);
  const loc = locale();
  if (loc !== cachedTimeLocale || !cachedTimeFmt) {
    cachedTimeLocale = loc;
    cachedTimeFmt = new Intl.DateTimeFormat(loc, { hour: 'numeric', minute: '2-digit' });
  }
  return cachedTimeFmt.format(at);
};

/** Until when a conversation is muted: 14:30 today, Nov 27 9:00 on another day. */
export const untilOf = (at: number) => (new Date(at).toDateString() === new Date().toDateString() ? timeOf(at) : `${shortDay(at)} ${timeOf(at)}`);

/** What goes before a conversation's name in a list: the other's face with its dot, two faces, a lock or #. */
export function leadOf(chat: ChatInfo, server: ChatServer): ReactNode {
  const people = others(chat, server.me);
  if (chat.kind === 'private') return <Icon name="lock" />;
  if (chat.kind !== 'direct') return <span className="hs">#</span>;
  if (chat.agent) return <Face id={chat.agent.id} name={chat.agent.name} size="sm" agent />;
  if (people.length === 1) return <Face id={people[0]!.id} name={people[0]!.name} size="sm" online={server.active.includes(people[0]!.id)} />;
  return (
    <span className="ch-faces">
      {people.slice(0, 2).map((person) => (
        <Face key={person.id} id={person.id} name={person.name} size="xs" />
      ))}
    </span>
  );
}
