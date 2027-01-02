import type { ChatFile, ChatShared } from '@scrawlnotes/core';
import { t } from '@scrawlnotes/i18n';
import { type KeyboardEvent, type PointerEvent, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { copyImage, isImage, saveChatFile, shareChatFile, useFileUrl } from './ChatParts';
import { dayOf, timeOf } from './ChatFaces';
import { MediaThumb } from './ChatRooms';
import type { MenuItem } from './dialogs';
import { Icon } from './Icon';
import { haptic, rubber, settle, Speed } from './motion';
import { FIT, kept, placeOf, TAP_ZOOM, type Zoom, zoomedAt } from './photoZoom';
import { ActionSheet, overAll, suppressClick, useClosedByNotice } from './sheets';
import { isIosApp } from './storage';

/** A photo of a conversation: the message it came in, who wrote that and when; only the file while it is still on its way. */
export interface Photo {
  file: ChatFile;
  message?: string;
  who?: string;
  at?: number;
}
/** What is done with the message a photo came in. */
export type PhotoAct = 'show' | 'reply' | 'forward';

/** The photos among what was shared in a conversation, the oldest first, those of one message in its order. */
export const photosOf = (files: ChatShared['files'], whoOf: (each: ChatShared['files'][number]) => string): Photo[] =>
  files
    .filter((each) => isImage(each.file))
    .sort((a, b) => a.at - b.at)
    .map((each) => ({ file: each.file, message: each.message, who: whoOf(each), at: each.at }));

/** What each photo is known by as the list grows around it: the same file may have been sent twice, so its message too. */
export const keysOf = (photos: Photo[]) =>
  photos.map((each, i) => `${each.message ?? ''} ${each.file.hash} ${photos.slice(0, i).filter((other) => other.message === each.message && other.file.hash === each.file.hash).length}`);

/** The space between two photos as one goes and the other comes. */
const GAP = 20;
const SLOP = 8;

/**
 * A photo on a phone, over the whole screen, as the phone's own Photos and WhatsApp show one
 * (design/mockups.html, Messaging, Telefon resim): a tap hides what is over it, a finger drawn
 * sideways brings the conversation's other photos, drawn down it closes; two fingers and a double
 * tap make it larger, a finger resting on it opens what is done with it.
 */
export function PhonePhotos({ url, photos, at, answers: answerable = true, onClose, onAct }: {
  url: string;
  photos: Photo[];
  at: number;
  /** Whether one can write in the conversation: not in an archived room, nor in one only looked at. */
  answers?: boolean;
  onClose: () => void;
  onAct?: (act: PhotoAct, message: string) => void;
}) {
  const keys = keysOf(photos);
  const [key, setKey] = useState(keys[at]!);
  const index = Math.max(0, keys.indexOf(key));
  const photo = photos[index]!;
  const [bare, setBare] = useState(false);
  const [menu, setMenu] = useState(false);
  // How a copy went, for a moment in the name's place.
  const [said, setSaid] = useState('');
  useEffect(() => {
    if (!said) return;
    const timer = window.setTimeout(() => setSaid(''), 2000);
    return () => window.clearTimeout(timer);
  }, [said]);
  useClosedByNotice(onClose);

  const box = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => box.current?.focus(), []);
  const image = () => track.current?.querySelector<HTMLImageElement>('.cell.on img') ?? null;

  // Moved by hand, apart from React: what follows a finger is not drawn again for each move.
  const zoom = useRef<Zoom>(FIT);
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const touch = useRef<{ x: number; y: number; way: 'page' | 'pull' | 'pan' | 'pinch' | 'none' | null; dx: number; dy: number; across: Speed; down: Speed; hold: number; held: boolean; onPhoto: boolean } | null>(null);
  const pinch = useRef({ distance: 1, scale: 1 });
  const tapped = useRef<{ at: number; x: number; y: number; timer: number } | null>(null);
  /** What is still going where it was let go to, and what ends it at once. */
  const going = useRef<{ timer: number; end: () => void } | null>(null);
  useEffect(
    () => () => {
      window.clearTimeout(going.current?.timer);
      window.clearTimeout(tapped.current?.timer);
      window.clearTimeout(touch.current?.hold);
    },
    [],
  );

  const paint = (next: Zoom, ease = false) => {
    zoom.current = next;
    const shown = image();
    if (!shown) return;
    shown.style.transition = ease ? 'transform 200ms ease' : 'none';
    shown.style.transform = next.scale > 1 ? `translate3d(${next.x}px, ${next.y}px, 0) scale(${next.scale})` : '';
  };
  const place = () => (image() && box.current ? placeOf(image()!, box.current) : null);
  const zoomTo = (scale: number, x: number, y: number, ease = false) => {
    const rests = place();
    if (rests) paint(zoomedAt(zoom.current, scale, x, y, rests), ease);
  };
  /** The photos moved off where they rest: sideways to the next, or down and smaller, the black going with it. */
  const shift = (x: number, y: number, ease?: { ms: number; easing: string }) => {
    const height = box.current!.clientHeight;
    const gone = Math.min(1, Math.max(0, y) / height);
    track.current!.style.transition = ease ? `transform ${ease.ms}ms ${ease.easing}` : 'none';
    track.current!.style.transform = x || y ? `translate3d(${x}px, ${y}px, 0) scale(${1 - gone * 0.4})` : '';
    box.current!.style.transition = ease ? `background-color ${ease.ms}ms ${ease.easing}` : 'none';
    box.current!.style.backgroundColor = gone ? `rgb(0 0 0 / ${1 - Math.min(1, gone * 1.6)})` : '';
    box.current!.classList.toggle('pulled', gone > 0);
  };
  const after = (ms: number, end: () => void) => {
    const once = () => {
      window.clearTimeout(going.current?.timer);
      going.current = null;
      end();
    };
    going.current = { timer: window.setTimeout(once, ms), end: once };
  };
  /** Another photo is where this one was: each as it fits. */
  useLayoutEffect(() => {
    zoom.current = FIT;
    for (const each of track.current!.querySelectorAll('img')) each.style.transform = '';
    shift(0, 0);
  }, [key]);
  // The strip under it has this one in its middle; the first time it is there at once.
  const placed = useRef(false);
  useLayoutEffect(() => {
    const on = strip.current?.querySelector<HTMLElement>('.on');
    if (!on || !strip.current) return;
    strip.current.scrollTo({ left: on.offsetLeft + on.offsetWidth / 2 - strip.current.clientWidth / 2, behavior: placed.current ? 'smooth' : 'auto' });
    placed.current = true;
  }, [key]);
  useLayoutEffect(() => {
    const on = strip.current?.querySelector<HTMLElement>('.on');
    if (on && strip.current) strip.current.scrollLeft = on.offsetLeft + on.offsetWidth / 2 - strip.current.clientWidth / 2;
  }, [photos.length]);

  const width = () => box.current!.clientWidth;
  const step = (by: 1 | -1, from = 0, speed = 0) => {
    const next = keys[index + by];
    if (next === undefined) return;
    const ease = settle(width() + GAP - Math.abs(from), speed);
    shift(-by * (width() + GAP), 0, ease);
    after(ease.ms, () => setKey(next));
  };
  const back = (left: number) => {
    const ease = settle(left, 0);
    shift(0, 0, ease);
  };

  const down = (event: PointerEvent<HTMLDivElement>) => {
    event.stopPropagation();
    // Its buttons, and its menu, which is its child in React alone.
    if (!box.current?.contains(event.target as Node) || (event.target as Element).closest('button, .strip')) return;
    going.current?.end();
    fingers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    window.clearTimeout(touch.current?.hold);
    if (fingers.current.size === 2) {
      const [a, b] = [...fingers.current.values()];
      if (touch.current?.way === 'page' || touch.current?.way === 'pull') shift(0, 0);
      if (touch.current) touch.current.way = 'pinch';
      pinch.current = { distance: Math.max(1, Math.hypot(a!.x - b!.x, a!.y - b!.y)), scale: zoom.current.scale };
      return;
    }
    if (fingers.current.size > 2) return;
    const now = { x: event.clientX, y: event.clientY, way: null, dx: 0, dy: 0, across: new Speed(), down: new Speed(), hold: 0, held: false, onPhoto: event.target === image() };
    if (now.onPhoto)
      now.hold = window.setTimeout(() => {
        now.held = true;
        haptic();
        setMenu(true);
      }, 450);
    touch.current = now;
  };
  const move = (event: PointerEvent<HTMLDivElement>) => {
    event.stopPropagation();
    const was = fingers.current.get(event.pointerId);
    const now = touch.current;
    if (!was || !now || now.held) return;
    fingers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (fingers.current.size === 2) {
      const [a, b] = [...fingers.current.values()];
      return zoomTo((pinch.current.scale * Math.hypot(a!.x - b!.x, a!.y - b!.y)) / pinch.current.distance, (a!.x + b!.x) / 2, (a!.y + b!.y) / 2);
    }
    now.dx = event.clientX - now.x;
    now.dy = event.clientY - now.y;
    if ((!now.way || now.way === 'pinch') && zoom.current.scale > 1 && Math.hypot(now.dx, now.dy) > SLOP) now.way = 'pan';
    if (!now.way) {
      if (Math.hypot(now.dx, now.dy) <= SLOP) return;
      now.way = Math.abs(now.dx) > Math.abs(now.dy) ? 'page' : now.dy > 0 ? 'pull' : 'none';
    }
    window.clearTimeout(now.hold);
    if (now.way === 'pan') {
      const rests = place();
      if (rests) paint(kept({ ...zoom.current, x: zoom.current.x + event.clientX - was.x, y: zoom.current.y + event.clientY - was.y }, rests));
    } else if (now.way === 'page') {
      now.across.add(event.clientX);
      const end = now.dx > 0 ? index === 0 : index === photos.length - 1;
      shift(end ? Math.sign(now.dx) * rubber(Math.abs(now.dx), width()) : now.dx, 0);
    } else if (now.way === 'pull') {
      now.down.add(event.clientY);
      shift(now.dx, Math.max(0, now.dy));
    }
  };
  const up = (event: PointerEvent<HTMLDivElement>) => {
    event.stopPropagation();
    const now = touch.current;
    if (!fingers.current.delete(event.pointerId) || !now) return;
    window.clearTimeout(now.hold);
    if (fingers.current.size > 0) return;
    touch.current = null;
    // The touch that opened the menu ends there, and not on what is under it now.
    if (now.held) return suppressClick();
    const stopped = event.type === 'pointercancel';
    if (now.way === 'page') {
      const by = now.dx < 0 ? 1 : -1;
      const speed = -by * now.across.read();
      if (!stopped && keys[index + by] !== undefined && speed > -0.1 && (speed > 0.3 || Math.abs(now.dx) > width() / 3)) step(by, now.dx, speed);
      else back(Math.abs(now.dx));
    } else if (now.way === 'pull') {
      const speed = now.down.read();
      if (!stopped && speed > -0.1 && (speed > 0.5 || now.dy > 110)) {
        const height = box.current!.clientHeight;
        const ease = settle(height - now.dy, speed);
        shift(now.dx, height, ease);
        after(Math.min(ease.ms, 220), onClose);
      } else back(now.dy);
    } else if (now.way === null && !stopped) {
      // Two taps make the photo larger; the first waits for a second before it hides what is over it.
      const first = tapped.current;
      window.clearTimeout(first?.timer);
      if (first && now.onPhoto && event.timeStamp - first.at < 280 && Math.hypot(event.clientX - first.x, event.clientY - first.y) < 30) {
        tapped.current = null;
        if (zoom.current.scale > 1) paint(FIT, true);
        else zoomTo(TAP_ZOOM, event.clientX, event.clientY, true);
      } else tapped.current = { at: event.timeStamp, x: event.clientX, y: event.clientY, timer: window.setTimeout(() => setBare((is) => !is), 280) };
    }
  };
  const onKey = (event: KeyboardEvent) => {
    if (event.key === 'Escape') onClose();
    else if (event.key === 'ArrowRight' && !going.current) step(1);
    else if (event.key === 'ArrowLeft' && !going.current) step(-1);
    else return;
    event.preventDefault();
    event.stopPropagation();
  };

  const act = (what: PhotoAct) => () => {
    onClose();
    onAct!(what, photo.message!);
  };
  const withMessage = onAct && photo.message !== undefined;
  const share: MenuItem = { label: t('files.share'), icon: 'share', run: () => void shareChatFile(url, photo.file) };
  const copy = () => void copyImage(url, photo.file).then(() => setSaid(t('chat.copied')), () => setSaid(t('chat.imageNotCopied')));
  const answers: MenuItem[] = withMessage
    ? [
        ...(answerable ? [{ label: t('chat.reply'), icon: 'reply' as const, run: act('reply') }] : []),
        { label: t('chat.forward'), icon: 'forward', run: act('forward') },
      ]
    : [];
  const foot: MenuItem[] = [share, { label: t('chat.copy'), icon: 'copy', run: copy }, ...answers];
  const items: MenuItem[] = [
    { label: t('chat.copyImage'), icon: 'copy', run: copy },
    share,
    // The iPhone app has no downloads: the share sheet saves to Photos and Files.
    ...(isIosApp ? [] : [{ label: t('chat.download'), icon: 'download' as const, run: () => void saveChatFile(url, photo.file) }]),
    ...answers,
    ...(withMessage ? [{ label: t('chat.showInChat'), icon: 'chat' as const, run: act('show') }] : []),
  ];

  return overAll(
    <div
      className={`ch-pv${bare ? ' bare' : ''}`}
      ref={box}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label={photo.file.name || t('chat.photo')}
      onKeyDown={onKey}
      onContextMenu={(event) => (event.stopPropagation(), event.preventDefault())}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
    >
      <div className="track" ref={track}>
        {photos.slice(Math.max(0, index - 1), index + 2).map((each, i) => {
          const at = Math.max(0, index - 1) + i;
          return <Cell key={keys[at]} url={url} file={each.file} by={at - index} />;
        })}
      </div>
      <div className="top">
        <button type="button" className="rb" aria-label={t('dialog.back')} onClick={onClose}>
          <Icon name="back" />
        </button>
        <div className="t" role="status">
          <b>{said || (photo.who ?? photo.file.name)}</b>
          {!said && photo.at !== undefined && <small>{`${dayOf(photo.at)}, ${timeOf(photo.at)}`}</small>}
        </div>
        <button type="button" className="rb" aria-label={t('chat.more')} onClick={() => setMenu(true)}>
          <Icon name="more" />
        </button>
      </div>
      <div className="foot">
        {photos.length > 1 && (
          <div className="strip" ref={strip}>
            {photos.map((each, i) => (
              <span key={keys[i]} className={i === index ? 'on' : undefined}>
                <MediaThumb url={url} file={each.file} title={t('chat.photoOf', { at: i + 1, count: photos.length })} onOpen={() => setKey(keys[i]!)} />
              </span>
            ))}
          </div>
        )}
        <div className="acts">
          {foot.map((each) => (
            <button key={each.label} type="button" onClick={each.run}>
              <span className="rb">
                <Icon name={each.icon!} />
              </span>
              {each.label}
            </button>
          ))}
        </div>
      </div>
      {menu && <ActionSheet items={items} onClose={() => setMenu(false)} />}
    </div>,
  );
}

/** A photo in its place: the one looked at, or the one on either side, read before it is asked for. */
function Cell({ url, file, by }: { url: string; file: ChatFile; by: number }) {
  const shown = useFileUrl(url, file.hash, file.type);
  const [drawn, setDrawn] = useState(false);
  return (
    <div className={`cell${by === 0 ? ' on' : ''}`} style={{ left: `calc(${by} * (100% + ${GAP}px))` }} aria-hidden={by !== 0}>
      {shown && <img src={shown} alt={file.name} draggable={false} decoding="async" className={drawn ? undefined : 'coming'} onLoad={() => setDrawn(true)} />}
      {!drawn && <span className="ch-wait" role="status" aria-label={t('opening.loading')} />}
    </div>
  );
}
