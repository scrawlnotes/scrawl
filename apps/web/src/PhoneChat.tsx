import { type ChatInfo, type ChatMessage, plainText } from '@scrawlnotes/core';
import { locale, t } from '@scrawlnotes/i18n';
import { type ButtonHTMLAttributes, Fragment, type MouseEvent, useEffect, useState } from 'react';
import { type ChatLinks, Conversation } from './Chat';
import { Face, namesOf, others, shortDay, timeOf, titleOf } from './ChatFaces';
import { clock } from './chatMedia';
import { isAudio, isImage, isVideo, NotifyBanner } from './ChatParts';
import { InfoBody, type InfoTab, MediaThumb, useChatInfo } from './ChatRooms';
import { PhoneRoomConnections } from './Connections';
import { PhoneWebhooks } from './Webhooks';
import { alertsElsewhere, CHIPS, chosen, fits, listed, loadChip, loadSpace, saveChip, saveSpace, type SpaceChoice, spaceChoices, spaceHues, spaceLetters, type Where, within } from './chatFilter';
import { isNewRoom } from './chatOpened';
import { notWrittenTo, teammatesOf } from './ChatStart';
import { type ChatServer, draftOf, fromBlocked, store, useChat } from './chatStore';
import type { MenuItem } from './dialogs';
import type { PhotoAct } from './PhonePhotos';
import { Icon } from './Icon';
import { useHold } from './Phone';
import { hostOf } from './servers';
import { Sheet } from './sheets';

// Chat on a phone (design/chat.md, 8.2; design/mockups.html, Messaging, Telefon): the fifth tab of
// the tab bar. Its first page lists each space's rooms and then the direct messages, with the
// latest of each; a conversation is a page of its own, and its Info a page over it.

/** A conversation of a server: one this person is in, or a room read from Browse rooms. */
export function chatOf(server: ChatServer | undefined, id: string): ChatInfo | undefined {
  return server?.chats.find((each) => each.id === id && !each.hidden) ?? (server?.visiting?.id === id ? server.visiting : undefined);
}

/** What a message is in a list's line: its words, or what kind of file it is. */
function whatOf(message: ChatMessage): string {
  if (message.deleted) return t('chat.deleted');
  const words = plainText(message.body);
  if (words) return words;
  const file = message.files[0];
  if (message.call) return t(message.call.video ? 'call.videoCall' : 'call.voiceCall');
  if (!file) return '';
  if (isImage(file)) return t('chat.photo');
  if (isVideo(file)) return t('chat.video');
  if (isAudio(file)) return file.duration !== undefined ? `${t('chat.voice')} · ${clock(file.duration)}` : t('chat.voice');
  return file.name || t('chat.file');
}

/** When the latest message came, as a list's line says it: its time today, its weekday this week, else its day. */
function whenOf(at: number): string {
  const days = Math.round((new Date(new Date().toDateString()).getTime() - new Date(new Date(at).toDateString()).getTime()) / 86_400_000);
  if (days === 0) return timeOf(at);
  if (days < 7) return new Date(at).toLocaleDateString(locale(), { weekday: 'short' });
  return shortDay(at);
}

/** The mark before a conversation on a phone: a room's space, its letters in its colour, with # or a lock in its corner; the other's face, two faces for a group. */
function PhoneLead({ chat, server, hues, size = 'list' }: { chat: ChatInfo; server: ChatServer; hues: Map<string, number>; size?: 'list' | 'big' }) {
  const people = others(chat, server.me);
  if (chat.kind !== 'direct')
    return (
      <span className={`chp-ic chp-space h${hues.get(`${server.url} ${chat.space}`) ?? 0}${size === 'big' ? ' big' : ''}`} aria-hidden="true">
        {spaceLetters(chat.spaceName || chat.name)}
        <i>{chat.kind === 'private' ? <Icon name="lock" /> : '#'}</i>
      </span>
    );
  if (people.length === 1) return <Face id={people[0]!.id} name={people[0]!.name} size="lg" online={server.active.includes(people[0]!.id)} />;
  return (
    <span className="chp-g">
      {people.slice(0, 2).map((person) => (
        <Face key={person.id} id={person.id} name={person.name} size="md" />
      ))}
    </span>
  );
}

/**
 * The Spaces sheet (design/chat.md 30.2): All spaces, then each space with its rooms and people
 * and what is unread and tells in it, under its server's name when there are more; a tap chooses.
 * Each has the mark its rooms have in the list.
 */
function SpacesSheet({ choices, hues, where, many, onPick, onClose }: {
  choices: SpaceChoice[];
  hues: Map<string, number>;
  where: Where | null;
  many: boolean;
  onPick: (where: Where | null) => void;
  onClose: () => void;
}) {
  const row = (key: string, name: string, sub: string | null, alerts: number, on: boolean, pick: () => void) => (
    <button type="button" role="radio" aria-checked={on} key={key} className={on ? 'chn-r on' : 'chn-r'} onClick={pick}>
      <span className={sub ? `chp-ic chp-space h${hues.get(key) ?? 0}` : 'chp-ic'} aria-hidden="true">
        {sub ? spaceLetters(name) : <Icon name="space" />}
      </span>
      <span className="nm">
        {name}
        {sub && <small>{sub}</small>}
      </span>
      {alerts > 0 && <em className="cnt">{alerts}</em>}
      <span className="ck">{on && <Icon name="check" />}</span>
    </button>
  );
  const urls = [...new Set(choices.map((each) => each.url))];
  return (
    <Sheet label={t('chat.spaces')} className="chn chp-spaces" onClose={onClose}>
      <div className="mb-sh three">
        <span />
        <b>{t('chat.spaces')}</b>
        <span />
      </div>
      <div className="chn-body mb-scroll" role="radiogroup" aria-label={t('chat.spaces')}>
        {row('all', t('chat.allSpaces'), null, 0, where === null, () => onPick(null))}
        {urls.map((url) => (
          <Fragment key={url}>
            {many && <p className="chn-lb">{hostOf(url)}</p>}
            {choices
              .filter((each) => each.url === url)
              .map((each) =>
                row(
                  `${url} ${each.space}`,
                  each.name,
                  `${t('count.rooms', { count: each.rooms })} · ${t('count.people', { count: each.people })}`,
                  each.alerts,
                  where?.url === url && where.space === each.space,
                  () => onPick({ url, space: each.space }),
                ),
              )}
          </Fragment>
        ))}
      </div>
    </Sheet>
  );
}

/**
 * Chat's first page (design/chat.md, 26 and 30): the rooms and the direct messages in one list, the
 * latest message first, a room with its space's mark and its name after its own; a space chosen, and All, Unread,
 * Rooms and Direct, over it. The conversations with no message and the people to write to come
 * last, under No messages yet.
 */
/** A row that opens its menu when a finger rests on it. */
function HeldButton({ onHold, ...button }: ButtonHTMLAttributes<HTMLButtonElement> & { onHold: (row: HTMLElement) => void }) {
  return <button type="button" {...button} {...useHold(onHold)} />;
}

export function PhoneChatList({ onOpen, onMenu, onSearch, onWrite, onInvite }: {
  onOpen: (url: string, chat: string) => void;
  /** A conversation held: its menu (design/chat-settings.html). */
  onMenu: (server: ChatServer, chat: ChatInfo, row: HTMLElement) => void;
  onSearch: () => void;
  /** Someone to write to, with no direct message yet: it opens. */
  onWrite: (url: string, person: string) => void;
  /** Invite people, when no one shares a space with this person. */
  onInvite: () => void;
}) {
  const snapshot = useChat();
  const [chip, setChip] = useState(() => loadChip());
  const [kept, setKept] = useState(loadSpace);
  const [picking, setPicking] = useState(false);
  if (!snapshot.servers.length) return <p className="chp-none">{t('chat.loading')}</p>;
  const many = snapshot.servers.length > 1;
  const choices = spaceChoices(snapshot.servers);
  const hues = spaceHues(snapshot.servers);
  const where = chosen(kept, choices);
  const shown = snapshot.servers.flatMap((server) => [...listed(server), ...server.joinable].filter((chat) => within(where, server, chat)).map((chat) => ({ server, chat })));
  // A room's space is said only when there is more than one to tell apart.
  const spaced = !where && new Set(shown.filter(({ chat }) => chat.kind !== 'direct' && chat.space).map(({ server, chat }) => `${server.url} ${chat.space}`)).size > 1;
  // A direct message's server only when one of the same name is on another: the same person, most often.
  const serversOf = new Map<string, Set<string>>();
  for (const { server, chat } of shown) {
    if (chat.kind !== 'direct') continue;
    const name = titleOf(chat, server.me).toLowerCase();
    serversOf.set(name, (serversOf.get(name) ?? new Set()).add(server.url));
  }
  const listedNow = shown.filter(({ chat }) => fits(chat, chip));
  // A room not joined is in its place by when it was opened while it is new, then under Rooms you can join.
  const fresh = ({ server, chat }: { server: ChatServer; chat: ChatInfo }) => isNewRoom(server.url, chat);
  const when = ({ joined, last, createdAt }: ChatInfo) => (joined && last ? last.at : createdAt);
  const latest = listedNow.filter((each) => (each.chat.joined ? each.chat.last : fresh(each))).sort((a, b) => when(b.chat) - when(a.chat));
  const toJoin = listedNow.filter((each) => !each.chat.joined && !fresh(each)).sort((a, b) => a.chat.name.localeCompare(b.chat.name, locale()));
  const empty = chip === 'unread' ? [] : listedNow.filter(({ chat }) => chat.joined && !chat.last).sort((a, b) => a.chat.name.localeCompare(b.chat.name, locale()));
  const people = chip === 'all' || chip === 'direct';
  const row = (server: ChatServer, chat: ChatInfo) => {
    const nameOf = namesOf(server);
    const away = !chat.joined;
    const off = !away && (chat.notify === 'off' || (chat.mutedUntil ?? 0) > Date.now());
    const draft = away ? '' : draftOf(server.url, chat.id).trim();
    const last = chat.last;
    const solo = chat.kind === 'direct' && others(chat, server.me).length === 1;
    const line = draft
      ? t('chat.draftLine', { text: plainText(draft) })
      : away
        ? `${t('chat.openedByName', { name: nameOf(chat.createdBy) })} · ${t('count.people', { count: chat.members.length })}`
      : !last
        ? chat.topic || null
        : !solo && fromBlocked(server, last)
          ? t('block.quote')
        : last.author === server.me && !last.agent && !last.webhook
          ? t('chat.youLine', { text: whatOf(last) })
          : solo
            ? whatOf(last)
            : `${last.webhook?.name ?? nameOf(last.author).split(/\s+/)[0]}: ${whatOf(last)}`;
    const title = titleOf(chat, server.me);
    const where = chat.kind === 'direct' ? ((serversOf.get(title.toLowerCase())?.size ?? 0) > 1 ? hostOf(server.url) : null) : spaced ? chat.spaceName || chat.space : null;
    return (
      <HeldButton key={`${server.url} ${chat.id}`} className={off ? 'chp-c off' : away ? 'chp-c away' : 'chp-c'} onClick={() => onOpen(server.url, chat.id)} onHold={(held) => onMenu(server, chat, held)}>
        <PhoneLead chat={chat} server={server} hues={hues} />
        <span className="tx">
          <b className={chat.unread > 0 && !off ? 'un' : ''}>
            <span className="nm">{title}</span>
            {where && <span className="at"> · {where}</span>}
          </b>
          {line ? <small className={draft ? 'dr' : ''}>{line}</small> : <small className="none">{t('chat.noMessagesYet')}</small>}
        </span>
        <span className="rt">
          {away ? fresh({ server, chat }) && <small>{whenOf(chat.createdAt)}</small> : last && <small className={chat.alerts > 0 ? 'hot' : ''}>{whenOf(last.at)}</small>}
          {away ? fresh({ server, chat }) && <i className="fresh" role="img" aria-label={t('chat.newRoom')} /> : chat.alerts > 0 ? <em>{chat.alerts}</em> : off ? <Icon name="bellOff" /> : null}
        </span>
      </HeldButton>
    );
  };
  // The people to write to with no direct message yet, all of a space chosen; with no one at all, Invite people.
  const toWrite = people
    ? snapshot.servers.filter((server) => !where || server.url === where.url).flatMap((server) =>
        teammatesOf(server, where?.space).length === 0
          ? [
              <button type="button" key={`${server.url} invite`} className="chp-c addr" onClick={onInvite}>
                <span className="chp-ic">
                  <Icon name="plus" />
                </span>
                <span className="tx">
                  <b>
                    <span className="nm">{t('chat.invitePeople')}</span>
                  </b>
                  <small>{t('chat.aloneSoFar')}</small>
                </span>
              </button>,
            ]
          : notWrittenTo(server, where?.space)
              .slice(0, where ? undefined : 5)
              .map((person) => (
                <button type="button" key={`${server.url} ${person.id}`} className="chp-c" onClick={() => onWrite(server.url, person.id)}>
                  <Face id={person.id} name={person.name} size="lg" online={server.active.includes(person.id)} />
                  <span className="tx">
                    <b>
                      <span className="nm">{person.name}</span>
                    </b>
                    <small>{where ? t('chat.sayHelloHere') : t('chat.sayHello', { space: person.space })}</small>
                  </span>
                </button>
              )),
      )
    : [];
  const foot = [...empty.map(({ server, chat }) => row(server, chat)), ...toWrite];
  return (
    <div className="chp-list">
      <button type="button" className="mb-searchbar chp-find" onClick={onSearch}>
        <Icon name="search" />
        <span>{t('chat.searchMessages')}</span>
      </button>
      <NotifyBanner phone />
      <div className="chn-spaces chp-chips">
        {choices.length > 1 && (
          <button type="button" className={where ? 'spc on' : 'spc'} aria-haspopup="dialog" onClick={() => setPicking(true)}>
            {where ? (choices.find((each) => each.url === where.url && each.space === where.space)?.name ?? '') : t('chat.allSpaces')}
            {alertsElsewhere(snapshot.servers, where) && <i className="dot" title={t('chat.unreadElsewhere')} aria-label={t('chat.unreadElsewhere')} />}
            <Icon name="chevron" />
          </button>
        )}
        <span className="tabs" role="tablist" aria-label={t('chat.show')}>
        {CHIPS.map((each) => (
          <button
            type="button"
            role="tab"
            key={each}
            aria-selected={each === chip}
            onClick={() => {
              setChip(each);
              saveChip(each);
            }}
          >
            {t(`chat.chip.${each}`)}
          </button>
        ))}
        </span>
      </div>
      {picking && (
        <SpacesSheet
          choices={choices}
          hues={hues}
          where={where}
          many={many}
          onPick={(next) => {
            setPicking(false);
            setKept(next);
            saveSpace(next);
          }}
          onClose={() => setPicking(false)}
        />
      )}
      {latest.map(({ server, chat }) => row(server, chat))}
      {chip === 'unread' && !latest.length && <p className="chp-none">{t('chat.caughtUp')}</p>}
      {toJoin.length > 0 && (
        <>
          <div className="mb-sec">{t('chat.roomsToJoin')}</div>
          {toJoin.map(({ server, chat }) => row(server, chat))}
        </>
      )}
      {foot.length > 0 && (
        <>
          <div className="mb-sec">{t('chat.noMessagesYet')}</div>
          {foot}
        </>
      )}
    </div>
  );
}

/** A conversation as a page: the conversation Chat shows on a computer, in the phone's way. */
export function PhoneChatConversation({ url, chat: id, target, links, menu, back, onBack, onInfo, onFollow, active = true }: {
  url: string;
  chat: string;
  target: { message: string; at: number } | null;
  links: ChatLinks;
  menu: (event: MouseEvent, items: MenuItem[]) => void;
  back: string;
  onBack: () => void;
  onInfo: () => void;
  onFollow: (href: string) => void;
  active?: boolean;
}) {
  const snapshot = useChat();
  const server = snapshot.servers.find((each) => each.url === url);
  const chat = chatOf(server, id);
  useEffect(() => {
    if (!active) return;
    store.setViewing({ url, chat: id });
    return () => store.setViewing(null);
  }, [url, id, active]);
  // Taken out of it, or it gone, while it is open: back to the list, as a computer shows another.
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (chat) setSeen(true);
    else if (seen) onBack();
  }, [chat !== undefined]);
  if (!server || !chat) {
    return (
      <>
        <div className="mb-nav">
          <button type="button" className="mb-back" onClick={onBack}>
            <Icon name="back" />
            <span>{back}</span>
          </button>
        </div>
        <p className="chp-none">{t('chat.linkGone')}</p>
      </>
    );
  }
  return (
    <Conversation
      key={`${url} ${id}`}
      server={server}
      chat={chat}
      menu={menu}
      links={links}
      target={target}
      onFollow={onFollow}
      onList={onBack}
      phone={{ back, onBack, onInfo }}
    />
  );
}

/**
 * A conversation's Info as a page (design/mockups.html, Messaging, Telefon): its mark, name and
 * topic; what it tells you and its people; its photos and videos, all of them a tap away; its
 * files, recordings and links; Export…, Leave room or Hide, Archive room.
 */
export function PhoneChatInfo({ url, chat: id, menu, say, onPart, onLeft, onClose }: {
  url: string;
  chat: string;
  menu: (event: MouseEvent, items: MenuItem[]) => void;
  say: (text: string) => void;
  /** Opens a part of it as a page of its own: People, Media, Files, Voice, Links, About. */
  onPart: (tab: InfoTab) => void;
  /** The conversation is off the list: left or hidden. */
  onLeft: () => void;
  /** Archived or unarchived: back to the conversation. */
  onClose: () => void;
}) {
  const snapshot = useChat();
  const server = snapshot.servers.find((each) => each.url === url);
  const chat = chatOf(server, id);
  if (!server || !chat) return <p className="chp-none">{t('chat.linkGone')}</p>;
  return <InfoPage server={server} chat={chat} menu={menu} say={say} onPart={onPart} onLeft={onLeft} onClose={onClose} />;
}

function InfoPage({ server, chat, menu, say, onPart, onLeft, onClose }: {
  server: ChatServer;
  chat: ChatInfo;
  menu: (event: MouseEvent, items: MenuItem[]) => void;
  say: (text: string) => void;
  onPart: (tab: InfoTab) => void;
  onLeft: () => void;
  onClose: () => void;
}) {
  const info = useChatInfo({ server, chat, say, onLeft, onClose });
  const hues = spaceHues(useChat().servers);
  const direct = chat.kind === 'direct';
  const count = (n: number) => (info.shared ? String(n) : '');
  const row = (icon: Parameters<typeof Icon>[0]['name'], label: string, value: string, run: (event: MouseEvent) => void, red = false) => (
    <button type="button" className={red ? 'mb-fr red' : 'mb-fr'} onClick={run}>
      <Icon name={icon} />
      <span className="fl">{label}</span>
      {!red && <span className="val">{value}</span>}
      {!red && <Icon name="chevron" />}
    </button>
  );
  return (
    <>
      <div className="chp-ih">
        <PhoneLead chat={chat} server={server} hues={hues} size="big" />
        <b>{titleOf(chat, server.me)}</b>
        <small>{direct ? t('count.people', { count: chat.members.length }) : chat.topic || chat.spaceName}</small>
      </div>
      <div className="chp-info">
        <div className="mb-group">
          {!direct && row('settings', t('chat.settings'), '', () => onPart('about'))}
          {chat.joined && row(chat.notify === 'off' ? 'bellOff' : 'bell', t('chat.notifications'), t(`chat.notify.${chat.notify}`), (event) => menu(event, info.notifyItems()))}
          {!chat.general && row('people', t('chat.people'), String(chat.members.length), () => onPart('people'))}
        </div>
        <div className="cap">
          <span>
            {t('chat.media')}
            {info.shared && ` · ${info.media.length}`}
          </span>
          {info.media.length > 0 && (
            <button type="button" className="all" onClick={() => onPart('media')}>
              {t('chat.seeAll')}
            </button>
          )}
        </div>
        {info.media.length > 0 ? (
          <div className="chp-media">
            {info.media.slice(0, 8).map((each, i) => (
              <MediaThumb key={`${each.message}${i}`} url={server.url} file={each.file} title={each.file.name} onOpen={() => onPart('media')} />
            ))}
          </div>
        ) : (
          <p className="chp-none small">{info.shared ? t('chat.noMedia') : t('chat.loading')}</p>
        )}
        <div className="mb-group">
          {row('file', t('chat.files'), count(info.files.length), () => onPart('files'))}
          {row('audio', t('chat.voiceTab'), count(info.voice.length), () => onPart('voice'))}
          {row('link', t('chat.links'), count(info.links.length), () => onPart('links'))}
        </div>
        {(!!info.apps.list?.length || info.hooks.list) && (
          <div className="mb-group">
            {!!info.apps.list?.length && row('plug', t('chat.connections'), String(info.apps.list.filter((each) => each.added).length || t('chat.connectionsNone')), () => onPart('connections'))}
            {info.hooks.list && row('webhook', t('chat.webhooks'), String(info.hooks.list.length), () => onPart('webhooks'))}
          </div>
        )}
        <div className="mb-group">
          <button type="button" className="mb-fr" disabled={info.exporting} onClick={() => void info.exportIt()}>
            <Icon name="download" />
            <span className="fl">{info.exporting ? t('chat.exporting') : t('chat.export')}</span>
          </button>
          {direct && (
            <button type="button" className="mb-fr" onClick={() => void info.hide()}>
              <Icon name="eye" />
              <span className="fl">{t('chat.hide')}</span>
            </button>
          )}
          {info.canArchive && (
            <button type="button" className="mb-fr" onClick={info.askArchive}>
              <Icon name={chat.archived === null ? 'archive' : 'unarchive'} />
              <span className="fl">{chat.archived === null ? t('chat.archiveRoom') : t('chat.unarchiveRoom')}</span>
            </button>
          )}
        </div>
        {info.blockable && (
          <div className="mb-group">
            <button type="button" className="mb-fr red" onClick={info.askBlock}>
              <span className="fl">{t('block.person', { name: info.blockable.name.split(/\s+/)[0]! })}</span>
            </button>
          </div>
        )}
        {(info.canLeave || info.canArchive) && (
          <div className="mb-group">
            {info.canLeave && (
              <button type="button" className="mb-fr red" onClick={info.askLeave}>
                <span className="fl">{t('chat.leaveRoom')}</span>
              </button>
            )}
            {info.canArchive && (
              <button type="button" className="mb-fr red" onClick={info.askDelete}>
                <span className="fl">{t('chat.deleteRoom')}</span>
              </button>
            )}
          </div>
        )}
      </div>
      {info.asking}
    </>
  );
}

/** A part of a conversation's Info as a page: its people, its photos and videos, files, recordings, links, its apps, its webhooks, or About. */
export function PhoneChatPart({ url, chat: id, tab, say, onJump, addingHook, onAddingHook }: {
  url: string;
  chat: string;
  tab: InfoTab;
  say: (text: string) => void;
  onJump: (message: string, act?: PhotoAct) => void;
  /** Webhooks: Add webhook is open, from + in the page's bar. */
  addingHook: boolean;
  onAddingHook: (on: boolean) => void;
}) {
  const snapshot = useChat();
  const server = snapshot.servers.find((each) => each.url === url);
  const chat = chatOf(server, id);
  if (!server || !chat) return <p className="chp-none">{t('chat.linkGone')}</p>;
  return <PartPage server={server} chat={chat} tab={tab} say={say} onJump={onJump} addingHook={addingHook} onAddingHook={onAddingHook} />;
}

function PartPage({ server, chat, tab, say, onJump, addingHook, onAddingHook }: {
  server: ChatServer;
  chat: ChatInfo;
  tab: InfoTab;
  say: (text: string) => void;
  onJump: (message: string, act?: PhotoAct) => void;
  addingHook: boolean;
  onAddingHook: (on: boolean) => void;
}) {
  const info = useChatInfo({ server, chat, say, onLeft: () => undefined, onClose: () => undefined });
  if (tab === 'webhooks') return <PhoneWebhooks server={server} chat={chat} hooks={info.hooks} nameOf={namesOf(server)} say={say} adding={addingHook} onAdding={onAddingHook} />;
  if (tab === 'connections') return <PhoneRoomConnections server={server} chat={chat} apps={info.apps} say={say} />;
  return (
    <div className="chp-part">
      <InfoBody server={server} chat={chat} tab={tab} info={info} nameOf={namesOf(server)} say={say} onJump={onJump} phone />
    </div>
  );
}

/** What a part of Info is called, as its page's title. */
export const partName = (tab: InfoTab) =>
  ({ about: t('chat.settings'), people: t('chat.people'), media: t('chat.media'), files: t('chat.files'), voice: t('chat.voiceTab'), links: t('chat.links'), connections: t('chat.connections'), webhooks: t('chat.webhooks'), settings: t('chat.settings') })[tab];
