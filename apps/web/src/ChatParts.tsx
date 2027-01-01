import { type ChatFile, type ChatInfo, type ChatMessage, type ChatNotify, type LinkPreview, plainText } from '@scrawlnotes/core';
import { t } from '@scrawlnotes/i18n';
import { type CSSProperties, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { clock, kindText, MAX_RECORDING_S, Recording, sizeText } from './chatMedia';
import { type ChatServer, store, type Upload, wordRefused } from './chatStore';
import { Dialog, type MenuItem } from './dialogs';
import { untilOf } from './ChatFaces';
import { Icon } from './Icon';
import { isMarkdownFile, openMarkdownFile } from './markdownFiles';
import { FIT, kept, placeOf, TAP_ZOOM, type Zoom, zoomedAt } from './photoZoom';
import { askHome } from './homeScreen';
import { haptic } from './motion';
import { closeBanner, turnOn, useNotify } from './notify';
import { ActionSheet, suppressClick } from './sheets';
import { isPhone } from './device';
import { copyPicture, isIosApp, isTauri, saveFile } from './storage';

// A message's files as its conversation shows them (design/chat.md, 4; design/mockups.html,
// Messaging): photos in a grid that opens large, a video that plays where it is, a recording with
// its player, any other file as a row to open or save. And what writing one takes: the files on
// their way over the box, a voice message being recorded, a message forwarded.

/** A file of a message as an address the page shows, once it is read; null until then. */
export function useFileUrl(url: string, hash: string | undefined, type = ''): string | null {
  // Kept with the file it is of: another file asked for has none until its own comes.
  const [shown, setShown] = useState<{ hash: string; address: string } | null>(null);
  useEffect(() => {
    if (!hash) return;
    let live = true;
    const server = store.server(url);
    const unpin = server?.pinFileUrl(hash);
    void server
      ?.fileUrl(hash, type)
      .then((address) => live && setShown({ hash, address }))
      .catch(() => undefined);
    return () => {
      live = false;
      unpin?.();
    };
  }, [url, hash]);
  return shown && shown.hash === hash ? shown.address : null;
}

/**
 * A web link's card under its message (design/chat.md 29): the site, the page's title and a line
 * of what it is about, and its picture, as the server read them; it opens the link. Whoever wrote
 * the message takes it off with the × a computer shows over it, or from the message's menu.
 */
export function LinkCard({ url, preview, onRemove }: { url: string; preview: LinkPreview; onRemove?: () => void }) {
  const image = useFileUrl(url, preview.image?.hash, preview.image?.type);
  return (
    <div className="ch-lc">
      <a className="tx" href={preview.url} target="_blank" rel="noopener noreferrer" title={preview.url}>
        <span className="st">{preview.site}</span>
        <b className="tt">{preview.title}</b>
        {preview.description && <span className="ds">{preview.description}</span>}
      </a>
      {preview.image && (
        <a className="im" href={preview.url} target="_blank" rel="noopener noreferrer" tabIndex={-1} aria-hidden="true">
          {image && <img src={image} alt="" loading="lazy" decoding="async" />}
        </a>
      )}
      {onRemove && (
        <button type="button" className="x" title={t('chat.removePreview')} aria-label={t('chat.removePreview')} onClick={onRemove}>
          <Icon name="close" />
        </button>
      )}
    </div>
  );
}

export const isImage = (file: { type: string }) => file.type.startsWith('image/');
export const isVideo = (file: { type: string }) => file.type.startsWith('video/');
export const isAudio = (file: { type: string }) => file.type.startsWith('audio/');

/** A message's files, each kind as it shows: photos first, in a grid of four at most. */
export function Attachments({ url, files }: { url: string; files: ChatFile[] }) {
  const [viewing, setViewing] = useState<number | null>(null);
  const images = files.filter(isImage);
  const grid = images.slice(0, 4);
  return (
    <div className="ch-files">
      {images.length > 0 && (
        <div className={`ch-imgs n${grid.length}`}>
          {grid.map((file, i) => (
            <ImageThumb key={`${file.hash}${i}`} url={url} file={file} one={images.length === 1} more={i === 3 ? images.length - 4 : 0} onOpen={() => setViewing(i)} />
          ))}
        </div>
      )}
      {files.filter(isVideo).map((file, i) => (
        <VideoBox key={`${file.hash}${i}`} url={url} file={file} />
      ))}
      {files.filter(isAudio).map((file, i) => (
        <AudioPlayer key={`${file.hash}${i}`} url={url} file={file} />
      ))}
      {files
        .filter((file) => !isImage(file) && !isVideo(file) && !isAudio(file))
        .map((file, i) => (
          <FileRow key={`${file.hash}${i}`} url={url} file={file} />
        ))}
      {viewing !== null && <Lightbox url={url} images={images} at={viewing} onClose={() => setViewing(null)} />}
    </div>
  );
}

function ImageThumb({ url, file, one, more, onOpen }: { url: string; file: ChatFile; one: boolean; more: number; onOpen: () => void }) {
  const shown = useFileUrl(url, file.thumb ?? file.hash, file.thumb ? 'image/webp' : file.type);
  // One photo keeps its shape, its size from the CSS by `--r`; in a grid each is a square.
  const ratio = file.width && file.height ? file.width / file.height : 4 / 3;
  const style = one ? ({ '--r': ratio, aspectRatio: String(ratio) } as CSSProperties) : undefined;
  return (
    <button type="button" className="ch-img" data-hash={file.hash} style={style} title={file.name} aria-label={file.name || t('chat.photo')} onClick={onOpen}>
      {shown ? <img src={shown} alt="" draggable={false} loading="lazy" decoding="async" /> : <span className="ch-wait" />}
      {more > 0 && <span className="more">+{more}</span>}
    </button>
  );
}

/**
 * A photo large, over everything; the arrows go through the message's photos, or a conversation's
 * in its Info window, where Show in chat goes to the message it came in.
 */
export function Lightbox({ url, images, at, onClose, onShow }: { url: string; images: ChatFile[]; at: number; onClose: () => void; onShow?: (index: number) => void }) {
  const [index, setIndex] = useState(at);
  const file = images[index]!;
  const shown = useFileUrl(url, file.hash, file.type);
  // The photo drawn: until then it turns, a large photo being read and then drawn.
  const [drawn, setDrawn] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => box.current?.focus(), []);
  const step = (by: number) => setIndex((index + by + images.length) % images.length);
  const phone = isPhone();
  // What is done with the photo: in the bar, and on a phone in the menu of a finger resting on it.
  const acts: MenuItem[] = [
    { label: t('chat.copyImage'), icon: 'copy', run: () => void copyImage(url, file).then(() => setSaid(t('chat.copied')), () => setSaid(t('chat.imageNotCopied'))) },
    ...(phone ? [{ label: t('files.share'), icon: 'share' as const, run: () => void shareChatFile(url, file) }] : []),
    // The iPhone app has no downloads: the share sheet saves to Photos and Files.
    ...(isIosApp ? [] : [{ label: t('chat.download'), icon: 'download' as const, run: () => void saveChatFile(url, file) }]),
  ];
  const [menu, setMenu] = useState(false);
  const hold = useRef<{ timer: number; fired: boolean }>({ timer: 0, fired: false });
  useEffect(() => () => window.clearTimeout(hold.current.timer), []);
  // How a copy went, for a moment in the name's place.
  const [said, setSaid] = useState('');
  useEffect(() => {
    if (!said) return;
    const timer = window.setTimeout(() => setSaid(''), 2000);
    return () => window.clearTimeout(timer);
  }, [said]);

  // Made larger as a photo is elsewhere: two fingers, a double tap or click, the wheel; moved by
  // dragging while it is larger. Another photo comes as it fits.
  const [zoom, setZoom] = useState<Zoom>(FIT);
  const zoomNow = useRef<Zoom>(FIT);
  zoomNow.current = zoom;
  useEffect(() => {
    zoomNow.current = FIT;
    setZoom(FIT);
  }, [index]);
  // Under fingers or a pressed mouse: it follows at once rather than easing.
  const [held, setHeld] = useState(false);
  const photo = useRef<HTMLImageElement>(null);
  const cachedPlace = useRef<ReturnType<typeof placeOf> | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number; moved: boolean; onPhoto: boolean }>());
  const pinch = useRef<{ distance: number; scale: number } | null>(null);
  const lastTap = useRef<{ at: number; x: number; y: number } | null>(null);
  const lastKind = useRef('mouse');
  const readPlace = () => {
    if (!photo.current || !box.current) return null;
    return cachedPlace.current ?? (cachedPlace.current = placeOf(photo.current, box.current));
  };
  const paintZoom = (next: Zoom) => {
    zoomNow.current = next;
    if (photo.current) {
      photo.current.style.transform = next.scale > 1 ? `translate3d(${next.x}px, ${next.y}px, 0) scale(${next.scale})` : '';
    }
    box.current?.classList.toggle('zoomed', next.scale > 1);
  };
  const keep = (next: Zoom): Zoom => {
    const place = readPlace();
    return place ? kept(next, place) : FIT;
  };
  const around = (now: Zoom, scale: number, px: number, py: number): Zoom => {
    const place = readPlace();
    return place ? zoomedAt(now, scale, px, py, place) : now;
  };
  const zoomAt = (scale: number, px: number, py: number, commit = true) => {
    const next = around(zoomNow.current, scale, px, py);
    paintZoom(next);
    if (commit) setZoom(next);
  };
  /** A double tap or click: larger at that point, or back to fitting. */
  const toggleAt = (px: number, py: number) => {
    cachedPlace.current = null;
    if (zoomNow.current.scale > 1) {
      paintZoom(FIT);
      setZoom(FIT);
    } else zoomAt(TAP_ZOOM, px, py, true);
  };
  // The wheel, and a trackpad's pinch, which comes as the wheel with Ctrl: React's wheel cannot keep
  // the page from scrolling or being made larger itself.
  useEffect(() => {
    const area = box.current;
    if (!area) return;
    const onResize = () => {
      cachedPlace.current = null;
    };
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : 1);
      const factor = Math.exp(-delta * (event.ctrlKey ? 0.01 : 0.002));
      zoomAt(zoomNow.current.scale * factor, event.clientX, event.clientY, true);
    };
    area.addEventListener('wheel', wheel, { passive: false });
    window.addEventListener('resize', onResize);
    return () => {
      area.removeEventListener('wheel', wheel);
      window.removeEventListener('resize', onResize);
    };
  }, []);
  // The viewer is inside its message: a finger moving over the photo does not pull the message to
  // reply, which would move the viewer with it.
  const down = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.stopPropagation();
    lastKind.current = event.pointerType;
    // Its menu is its child, drawn over the whole screen.
    if ((event.target as Element).closest('button') || !box.current?.contains(event.target as Node)) return;
    if (pointers.current.size === 0) cachedPlace.current = photo.current && box.current ? placeOf(photo.current, box.current) : null;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY, moved: false, onPhoto: event.target === photo.current });
    setHeld(true);
    window.clearTimeout(hold.current.timer);
    hold.current.fired = false;
    if (phone && pointers.current.size === 1 && event.target === photo.current)
      hold.current.timer = window.setTimeout(() => {
        hold.current.fired = true;
        haptic();
        setMenu(true);
      }, 450);
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinch.current = { distance: Math.hypot(a!.x - b!.x, a!.y - b!.y), scale: zoomNow.current.scale };
    }
  };
  const move = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.stopPropagation();
    const was = pointers.current.get(event.pointerId);
    if (!was) return;
    // let go outside the window, where its release did not come
    if (event.pointerType === 'mouse' && event.buttons === 0) return up(event);
    const dx = event.clientX - was.x;
    const dy = event.clientY - was.y;
    const moved = was.moved || Math.hypot(dx, dy) > 4;
    if (moved) window.clearTimeout(hold.current.timer);
    pointers.current.set(event.pointerId, { ...was, x: event.clientX, y: event.clientY, moved });
    if (pointers.current.size === 2 && pinch.current) {
      const [a, b] = [...pointers.current.values()];
      zoomAt((pinch.current.scale * Math.hypot(a!.x - b!.x, a!.y - b!.y)) / pinch.current.distance, (a!.x + b!.x) / 2, (a!.y + b!.y) / 2, false);
    } else if (pointers.current.size === 1 && zoomNow.current.scale > 1) {
      const now = zoomNow.current;
      paintZoom(keep({ ...now, x: now.x + dx, y: now.y + dy }));
    }
  };
  const up = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.stopPropagation();
    const was = pointers.current.get(event.pointerId);
    pointers.current.delete(event.pointerId);
    window.clearTimeout(hold.current.timer);
    if (pointers.current.size < 2) pinch.current = null;
    if (pointers.current.size === 0) {
      setHeld(false);
      setZoom(zoomNow.current);
    }
    // The touch that opened the menu ends there, and not on what is under it now.
    if (was && hold.current.fired) return suppressClick();
    // A finger's double tap on the photo; a mouse has its double click.
    if (!was || was.moved || !was.onPhoto || event.pointerType === 'mouse' || pointers.current.size > 0) return;
    const tap = lastTap.current;
    if (tap && event.timeStamp - tap.at < 320 && Math.hypot(event.clientX - tap.x, event.clientY - tap.y) < 30) {
      lastTap.current = null;
      toggleAt(event.clientX, event.clientY);
    } else lastTap.current = { at: event.timeStamp, x: event.clientX, y: event.clientY };
  };
  const onKey = (event: KeyboardEvent) => {
    if (event.key === 'Escape') onClose();
    else if (event.key === 'ArrowRight' && images.length > 1) step(1);
    else if (event.key === 'ArrowLeft' && images.length > 1) step(-1);
    else return;
    event.preventDefault();
    event.stopPropagation();
  };
  return (
    <div
      className={['ch-view', zoom.scale > 1 && 'zoomed', held && 'held'].filter(Boolean).join(' ')}
      ref={box}
      tabIndex={-1}
      role="dialog"
      aria-label={file.name || t('chat.photo')}
      onKeyDown={onKey}
      onContextMenu={(event) => {
        event.stopPropagation();
        if (phone) event.preventDefault();
      }}
      onMouseDown={(event) => event.target === event.currentTarget && onClose()}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
    >
      <div className="bar">
        <span className="nm" role="status">
          {said || file.name}
        </span>
        {images.length > 1 && <span className="ct">{t('chat.photoOf', { at: index + 1, count: images.length })}</span>}
        {onShow && (
          <button type="button" aria-label={t('chat.showInChat')} onClick={() => onShow(index)}>
            <Icon name="chat" />
            <span>{t('chat.showInChat')}</span>
          </button>
        )}
        {acts.map((act) => (
          <button key={act.label} type="button" aria-label={act.label} onClick={act.run}>
            <Icon name={act.icon!} />
            <span>{act.label}</span>
          </button>
        ))}
        <button type="button" className="x" aria-label={t('dialog.close')} onClick={onClose}>
          <Icon name="close" />
        </button>
      </div>
      {shown && (
        <img
          ref={photo}
          key={file.hash}
          src={shown}
          alt={file.name}
          draggable={false}
          decoding="async"
          className={drawn === file.hash ? undefined : 'coming'}
          style={zoom.scale > 1 ? { transform: `translate3d(${zoom.x}px, ${zoom.y}px, 0) scale(${zoom.scale})` } : undefined}
          onLoad={() => {
            cachedPlace.current = null;
            setDrawn(file.hash);
          }}
          onMouseDown={(event) => event.stopPropagation()}
          // a finger's double tap is counted in `up`; some browsers send it as a double click too
          onDoubleClick={(event) => lastKind.current === 'mouse' && toggleAt(event.clientX, event.clientY)}
        />
      )}
      {drawn !== file.hash && <span className="ch-wait big" role="status" aria-label={t('opening.loading')} />}
      {images.length > 1 && (
        <>
          <button type="button" className="go prev" aria-label={t('chat.previous')} onClick={() => step(-1)}>
            <Icon name="back" />
          </button>
          <button type="button" className="go next" aria-label={t('chat.next')} onClick={() => step(1)}>
            <Icon name="chevron" />
          </button>
        </>
      )}
      {menu && <ActionSheet items={acts} onClose={() => setMenu(false)} />}
    </div>
  );
}

/** A video's coding as a person knows it, for why it does not play. */
const CODECS: Record<string, string> = { hevc: 'HEVC (H.265)', h264: 'H.264', vp8: 'VP8', vp9: 'VP9', av1: 'AV1', mpeg4: 'MPEG-4', prores: 'ProRes' };

/**
 * A video with its first picture; it is read from the server when it is played: the server's
 * H.264 copy once it is made, else the video as it was sent (design/chat.md 27). One whose picture
 * this computer cannot draw, as HEVC where Windows has no HEVC extension, waits for the copy while
 * the server makes it and then plays; with no copy coming it says why, with Download, rather than
 * playing its sound over black.
 */
function VideoBox({ url, file }: { url: string; file: ChatFile }) {
  const poster = useFileUrl(url, file.thumb, 'image/webp');
  const [source, setSource] = useState<{ hash: string; address: string } | null>(null);
  const [loading, setLoading] = useState(false);
  /** What was played and could not be drawn here. */
  const [failed, setFailed] = useState<string | null>(null);
  const ratio = file.width && file.height ? file.width / file.height : 16 / 9;
  const style = { width: Math.round(Math.min(400, 260 * ratio)), aspectRatio: String(ratio) };
  const wanted = file.play ?? file.hash;
  const start = (hash: string) => {
    setLoading(true);
    void store
      .server(url)
      ?.fileUrl(hash, hash === file.play ? 'video/mp4' : file.type)
      .then((address) => setSource({ hash, address }), () => undefined)
      .finally(() => setLoading(false));
  };
  // Keep the playing video's blob URL pinned while this player is mounted.
  useEffect(() => {
    if (!source) return;
    return store.server(url)?.pinFileUrl(source.hash);
  }, [url, source?.hash]);
  // The copy came while this computer waited for it: it plays.
  useEffect(() => {
    if (failed === file.hash && file.play && source?.hash !== file.play) start(file.play);
  }, [failed, file.play]);

  const dim = poster && <img src={poster} alt="" draggable={false} loading="lazy" decoding="async" />;
  if (failed === file.hash && !file.play && file.preparing)
    return (
      <div className="ch-video cant" style={style}>
        {dim}
        <span className="why">
          <span className="ch-wait" />
          {t('chat.preparingVideo')}
        </span>
      </div>
    );
  if (failed !== null && failed === wanted)
    return (
      <div className="ch-video cant" style={style}>
        {dim}
        <span className="why">
          {file.codec && file.codec !== 'h264' ? t('chat.cantPlayCodec', { codec: CODECS[file.codec] ?? file.codec.toUpperCase() }) : t('chat.cantPlay')}
          <button type="button" onClick={() => void saveChatFile(url, file)}>
            <Icon name="download" />
            {t('chat.download')}
          </button>
        </span>
      </div>
    );
  // What plays goes on playing when a copy comes.
  if (source && source.hash !== failed)
    return (
      <video
        key={source.hash}
        className="ch-video"
        style={style}
        src={source.address}
        controls
        autoPlay
        onLoadedMetadata={(event) => event.currentTarget.videoWidth === 0 && setFailed(source.hash)}
        onError={() => setFailed(source.hash)}
      />
    );
  return (
    <button type="button" className="ch-video" style={style} aria-label={file.name || t('chat.video')} onClick={() => start(wanted)}>
      {poster && <img src={poster} alt="" draggable={false} loading="lazy" decoding="async" />}
      <span className="play">{loading ? <span className="ch-wait" /> : <Icon name="playFill" />}</span>
      {file.duration !== undefined && <small>{clock(file.duration)}</small>}
    </button>
  );
}

/** The bars of a recording's player: the same for a recording every time, from its digest. */
function barsOf(hash: string, count: number): number[] {
  let seed = parseInt(hash.slice(0, 8), 16) || 1;
  return Array.from({ length: count }, () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return 5 + (seed % 14);
  });
}

const SPEEDS = [1, 1.5, 2];

/** A recording's player: play, the bars as far as it played, its time, and how fast. */
export function AudioPlayer({ url, file }: { url: string; file: ChatFile }) {
  const audio = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [at, setAt] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [length, setLength] = useState(file.duration ?? 0);
  const bars = barsOf(file.hash, 30);
  const unpinAudio = useRef<(() => void) | null>(null);
  useEffect(
    () => () => {
      audio.current?.pause();
      unpinAudio.current?.();
      unpinAudio.current = null;
    },
    [],
  );
  const ready = async (): Promise<HTMLAudioElement | null> => {
    if (audio.current) return audio.current;
    const server = store.server(url);
    const unpin = server?.pinFileUrl(file.hash) ?? null;
    const address = await server?.fileUrl(file.hash, file.type).catch(() => undefined);
    if (!address) {
      unpin?.();
      return null;
    }
    unpinAudio.current = unpin;
    const made = new Audio(address);
    made.playbackRate = speed;
    made.ontimeupdate = () => setAt(made.currentTime);
    made.onloadedmetadata = () => Number.isFinite(made.duration) && setLength(made.duration);
    // What the button shows is what the player does, a play the browser refused too.
    made.onplay = () => setPlaying(true);
    made.onpause = () => setPlaying(false);
    made.onended = () => setAt(0);
    audio.current = made;
    return made;
  };
  const toggle = async () => {
    const player = await ready();
    if (!player) return;
    if (player.paused) await player.play().catch(() => undefined);
    else player.pause();
  };
  const seek = async (fraction: number) => {
    const player = await ready();
    if (!player || !length) return;
    player.currentTime = Math.max(0, Math.min(1, fraction)) * length;
    setAt(player.currentTime);
  };
  const played = length ? at / length : 0;
  return (
    <div className="ch-voice">
      <button type="button" className={`pl${playing ? ' on' : ''}`} aria-label={playing ? t('chat.pause') : t('chat.play')} onClick={() => void toggle()}>
        <Icon name={playing ? 'pauseFill' : 'playFill'} />
      </button>
      <span
        className="wv"
        role="slider"
        tabIndex={0}
        aria-label={t('chat.voice')}
        aria-valuemin={0}
        aria-valuemax={Math.round(length)}
        aria-valuenow={Math.round(at)}
        onPointerDown={(event) => {
          // The progress follows the pointer while it is held on the bars.
          const bar = event.currentTarget;
          const box = bar.getBoundingClientRect();
          const to = (x: number) => void seek((x - box.left) / box.width);
          to(event.clientX);
          bar.setPointerCapture(event.pointerId);
          const move = (moved: PointerEvent) => to(moved.clientX);
          const up = () => {
            bar.removeEventListener('pointermove', move);
            bar.removeEventListener('pointerup', up);
          };
          bar.addEventListener('pointermove', move);
          bar.addEventListener('pointerup', up);
        }}
        onKeyDown={(event) => {
          if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
          event.preventDefault();
          if (length) void seek((at + (event.key === 'ArrowRight' ? 5 : -5)) / length);
        }}
      >
        {bars.map((height, i) => (
          <i key={i} className={i / bars.length < played ? 'p' : ''} style={{ height }} />
        ))}
      </span>
      <span className="du">{clock(playing || at ? at : length)}</span>
      <button
        type="button"
        className="spd"
        title={t('chat.speed')}
        onClick={() => {
          const next = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]!;
          setSpeed(next);
          if (audio.current) audio.current.playbackRate = next;
        }}
      >
        {speed}x
      </button>
    </div>
  );
}

/** Saves a file of a message where the person says. */
export async function saveChatFile(url: string, file: ChatFile) {
  const blob = await store
    .server(url)
    ?.fileBlob(file.hash, file.type)
    .catch(() => undefined);
  if (!blob) return;
  const extension = /\.([a-z0-9]{1,8})$/i.exec(file.name)?.[1] ?? file.type.split('/')[1]?.split(/[;+]/)[0] ?? 'bin';
  await saveFile(file.name || `file.${extension}`, blob, extension);
}

/** A file of a message to the phone's share sheet; where there is none, it is downloaded. */
async function shareChatFile(url: string, file: ChatFile) {
  try {
    const blob = await store.server(url)?.fileBlob(file.hash, file.type);
    if (!blob) return;
    const files = [new File([blob], file.name || `photo.${file.type.split('/')[1]}`, { type: file.type })];
    if (navigator.canShare?.({ files })) await navigator.share({ files });
    else await saveChatFile(url, file);
  } catch {
    // The share sheet was closed, or the file could not be read.
  }
}

/** A photo of a message onto the clipboard, to paste anywhere. */
export async function copyImage(url: string, file: ChatFile) {
  await copyPicture(
    (async () => {
      const blob = await store.server(url)?.fileBlob(file.hash, file.type);
      if (!blob) throw new Error('no file');
      return blob;
    })(),
  );
}

/** Any other file: its name, size and kind. Open shows Markdown in the app, and what the browser shows there, else saves it. */
export function FileRow({ url, file }: { url: string; file: ChatFile }) {
  const viewable = !isTauri && (file.type === 'application/pdf' || file.type.startsWith('text/'));
  const open = async () => {
    if (isMarkdownFile(file.name))
      return openMarkdownFile({
        name: file.name,
        size: file.size,
        read: async () => {
          const server = store.server(url);
          if (!server) throw new Error('no server');
          return server.fileBlob(file.hash, file.type);
        },
      });
    if (!viewable) return void saveChatFile(url, file);
    const blob = await store
      .server(url)
      ?.fileBlob(file.hash, file.type)
      .catch(() => undefined);
    if (blob) window.open(URL.createObjectURL(blob), '_blank', 'noopener');
  };
  return (
    <div className="ch-file">
      <button type="button" className="fo" title={file.name} onClick={() => void open()}>
        <span className="fi">
          <Icon name="file" />
        </span>
        <span className="tx">
          <b>{file.name || t('chat.file')}</b>
          <small>{[sizeText(file.size), kindText(file.name, file.type)].filter(Boolean).join(' · ')}</small>
        </span>
      </button>
      <button type="button" className="dl" title={t('chat.download')} aria-label={t('chat.download')} onClick={() => void saveChatFile(url, file)}>
        <Icon name="download" />
      </button>
    </div>
  );
}

// ---------- writing ----------

/** A file chosen for the message, in the box until Send. */
export interface Going {
  key: string;
  name: string;
  type: string;
  size: number;
  /** A picture of it, from this device, for the box. */
  preview: string | null;
  blob: File;
}

/** The files chosen, in the box to write in over the words: each with its picture or icon, and ×. */
export function Tray({ going, onRemove }: { going: Going[]; onRemove: (key: string) => void }) {
  if (!going.length) return null;
  return (
    <div className="ch-tray">
      {going.map((each) => {
        return (
          <div key={each.key} className={`ch-going-file${each.preview ? ' pic' : ''}`} title={each.name}>
            {each.preview ? (
              <img src={each.preview} alt="" decoding="async" />
            ) : (
              <span className="fi">
                <Icon name={isAudio(each) ? 'audio' : isVideo(each) ? 'playFill' : 'file'} />
              </span>
            )}
            {!each.preview && (
              <span className="tx">
                <b>{each.name}</b>
                <small>{sizeText(each.size)}</small>
              </span>
            )}
            {isVideo(each) && each.preview && (
              <span className="vd">
                <Icon name="playFill" />
              </span>
            )}
            <button type="button" className="x" aria-label={t('chat.removeFile')} title={t('chat.removeFile')} onClick={() => onRemove(each.key)}>
              <Icon name="close" />
            </button>
          </div>
        );
      })}
    </div>
  );
}

/**
 * The files of a message written here, inside it as WhatsApp's while they go: each picture as it
 * will be, soft, with a ring of how far it went; another file with its name and how far. Not sent:
 * the warning, the message's Retry under it.
 */
export function Uploads({ uploads, failed }: { uploads: Upload[]; failed: boolean }) {
  const pictures = uploads.filter((each) => each.preview);
  const grid = pictures.slice(0, 4);
  const part = (each: Upload) => (each.file ? 1 : each.sent / Math.max(1, each.size));
  return (
    <div className="ch-files ch-uploads">
      {grid.length > 0 && (
        <div className={`ch-imgs n${grid.length}`}>
          {grid.map((each, i) => {
            const ratio = each.width && each.height ? each.width / each.height : 4 / 3;
            const more = i === 3 ? pictures.length - 4 : 0;
            return (
              <span key={each.key} className="ch-img" style={grid.length === 1 ? ({ '--r': ratio, aspectRatio: String(ratio) } as CSSProperties) : undefined}>
                <img src={each.preview} alt="" draggable={false} decoding="async" />
                {isVideo(each) && !failed && each.file && (
                  <span className="vd">
                    <Icon name="playFill" />
                  </span>
                )}
                {failed ? <span className="up no"><Icon name="warn" /></span> : !each.file && <Ring part={part(each)} />}
                {more > 0 && <span className="more">+{more}</span>}
              </span>
            );
          })}
        </div>
      )}
      {uploads
        .filter((each) => !each.preview)
        .map((each) => (
          <div key={each.key} className={`ch-going-file${failed ? ' failed' : ''}`} title={each.name}>
            <span className="fi">
              <Icon name={isAudio(each) ? 'audio' : isVideo(each) ? 'playFill' : 'file'} />
            </span>
            <span className="tx">
              <b>{each.name}</b>
              <small>{each.file || failed ? sizeText(each.size) : `${Math.round(part(each) * 100)}%`}</small>
            </span>
            {!each.file && !failed && (
              <span className="prog">
                <span style={{ width: `${Math.round(part(each) * 100)}%` }} />
              </span>
            )}
          </div>
        ))}
    </div>
  );
}

/** How far a picture went, as a ring over it; turning while nothing has gone yet. */
function Ring({ part }: { part: number }) {
  const round = 2 * Math.PI * 16;
  return (
    <span className={`up${part === 0 ? ' wait' : ''}`}>
      <svg viewBox="0 0 40 40" aria-hidden="true">
        <circle cx="20" cy="20" r="16" className="bg" />
        <circle cx="20" cy="20" r="16" className="fg" strokeDasharray={round} strokeDashoffset={round * (1 - Math.max(part, 0.08))} />
      </svg>
    </span>
  );
}

/**
 * A voice message being recorded, in the place of the box: the red dot, its time, how loud it is,
 * Cancel and Send. At fifteen minutes it stops and waits for Send.
 */
export function RecorderBar({ onSend, onCancel, going }: {
  onSend: (blob: Blob, seconds: number) => Promise<void>;
  onCancel: () => void;
  /** A recording already going: on a phone, one held and then locked. */
  going?: Recording;
}) {
  const [recording, setRecording] = useState<Recording | null>(going ?? null);
  const [failed, setFailed] = useState(false);
  const [levels, setLevels] = useState<number[]>([]);
  const [seconds, setSeconds] = useState(0);
  const [sending, setSending] = useState(false);
  const stopped = useRef<Promise<Blob> | null>(null);
  const length = useRef(0);
  // Send has the keyboard once it records: Enter sends, Esc cancels.
  const sendButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (recording) sendButton.current?.focus();
  }, [recording]);
  useEffect(() => {
    // One held and locked on a phone goes on; else it starts here.
    if (going) {
      return () => {
        if (!stopped.current) void going.stop();
      };
    }
    let made: Recording | null = null;
    let live = true;
    void Recording.start().then((started) => {
      if (!live) return void started?.stop();
      if (!started) return setFailed(true);
      made = started;
      setRecording(started);
    });
    return () => {
      live = false;
      if (made && !stopped.current) void made.stop();
    };
  }, []);
  useEffect(() => {
    if (!recording) return;
    const timer = window.setInterval(() => {
      if (stopped.current) return;
      const now = recording.seconds();
      length.current = Math.min(now, MAX_RECORDING_S);
      setSeconds(length.current);
      setLevels((was) => [...was.slice(-59), recording.level()]);
      if (now >= MAX_RECORDING_S) stopped.current = recording.stop();
    }, 100);
    return () => window.clearInterval(timer);
  }, [recording]);
  const send = async () => {
    if (!recording || sending) return;
    setSending(true);
    if (!stopped.current) length.current = Math.min(recording.seconds(), MAX_RECORDING_S);
    stopped.current ??= recording.stop();
    try {
      await onSend(await stopped.current, length.current);
    } catch {
      setSending(false);
    }
  };
  const cancel = () => {
    if (recording) stopped.current ??= recording.stop();
    onCancel();
  };
  // Enter is the focused button's own: Send, or Cancel.
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    cancel();
  };
  if (failed) {
    return (
      <div className="ch-rec" onKeyDown={onKeyDown}>
        <Icon name="warn" />
        <span className="ch-rec-no">{t('format.noMicrophone')}</span>
        <button type="button" className="st-btn" autoFocus onClick={onCancel}>
          {t('dialog.cancel')}
        </button>
      </div>
    );
  }
  return (
    <div className="ch-rec" onKeyDown={onKeyDown}>
      <span className={`rd${stopped.current ? ' still' : ''}`} />
      <span className="tm">{clock(seconds)}</span>
      <span className="wv">
        {levels.map((level, i) => (
          <i key={i} style={{ height: 3 + Math.round(level * 21) }} />
        ))}
      </span>
      {sending && <span className="ch-rec-no">{t('chat.sending')}</span>}
      <button type="button" className="st-btn" onClick={cancel}>
        {t('dialog.cancel')}
      </button>
      <button type="button" ref={sendButton} className="send go" title={t('chat.send')} aria-label={t('chat.send')} disabled={!recording || sending} onClick={() => void send()}>
        <Icon name="send" />
      </button>
    </div>
  );
}

/**
 * Forward…: the message over it, the server's conversations under it, the latest first, five
 * picked at most, and words to go with it (design/chat.md, 3.4).
 */
export function ForwardDialog({ server, message, face, from, titleOf, leadOf, onClose, onDone }: {
  server: ChatServer;
  message: ChatMessage;
  /** The face of whoever wrote it. */
  face: ReactNode;
  /** Who wrote it, where and when: Elif Demir · #dev · 11:40. */
  from: ReactNode;
  titleOf: (chat: ChatInfo) => string;
  leadOf: (chat: ChatInfo) => ReactNode;
  onClose: () => void;
  onDone: (count: number) => void;
}) {
  const [find, setFind] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [going, setGoing] = useState(false);
  const [failed, setFailed] = useState('');
  // Where it can go: what is open to write in, not archived, not a direct message with only those gone.
  const chats = server.chats
    .filter((chat) => (chat.kind === 'direct' || chat.joined) && chat.archived === null && !chat.meeting)
    .filter((chat) => chat.kind !== 'direct' || chat.members.some((person) => person.id !== server.me && !chat.gone.includes(person.id)))
    .sort((a, b) => (b.last?.at ?? b.createdAt) - (a.last?.at ?? a.createdAt));
  const words = find.trim().toLowerCase();
  const shown = chats.filter((chat) => !words || titleOf(chat).toLowerCase().includes(words) || (chat.kind !== 'direct' && chat.spaceName.toLowerCase().includes(words)));
  const forward = async () => {
    if (!picked.length || going) return;
    setGoing(true);
    setFailed('');
    try {
      await store.server(server.url)?.forward(message.id, picked, note);
      onDone(picked.length);
    } catch (error) {
      setFailed(wordRefused(error) ?? t('chat.forwardFailed'));
      setGoing(false);
    }
  };
  const text = plainText(message.body);
  const kinds = [...new Set(message.files.map((file) => (isImage(file) ? t('chat.photo') : isVideo(file) ? t('chat.video') : isAudio(file) ? t('chat.voice') : t('chat.file'))))];
  return (
    <Dialog label={t('chat.forwardTitle')} className="ch-fwd" onClose={onClose}>
      <h2>{t('chat.forwardTitle')}</h2>
      <div className="ch-fq">
        {face}
        <span className="by">{from}</span>
        {text && <p>{text}</p>}
        {kinds.length > 0 && <small>{kinds.join(', ')}</small>}
      </div>
      <label className="ch-ff">
        <Icon name="search" />
        <input autoFocus placeholder={t('chat.findChat')} value={find} onChange={(event) => setFind(event.target.value)} />
      </label>
      <p className="choices-label">{words ? t('chat.found') : t('chat.recent')}</p>
      <div className="ch-picks" role="listbox" aria-multiselectable="true">
        {shown.map((chat) => {
          const on = picked.includes(chat.id);
          return (
            <button
              type="button"
              role="option"
              aria-selected={on}
              key={chat.id}
              className={`ch-pick-row${on ? ' on' : ''}`}
              disabled={!on && picked.length >= 5}
              onClick={() => setPicked(on ? picked.filter((id) => id !== chat.id) : [...picked, chat.id])}
            >
              <span className="bx">{on && <Icon name="check" />}</span>
              {leadOf(chat)}
              <span className="nm">{titleOf(chat)}</span>
              <small>{chat.kind === 'direct' ? t('chat.direct') : chat.spaceName}</small>
            </button>
          );
        })}
        {shown.length === 0 && <p className="ch-none">{t('chat.noneFound')}</p>}
      </div>
      <p className="choices-label">{t('chat.addMessage')}</p>
      <input value={note} aria-label={t('chat.addMessage')} onChange={(event) => setNote(event.target.value)} onKeyDown={(event) => event.key === 'Enter' && (event.preventDefault(), void forward())} />
      {failed && <p className="ch-fail-note">{failed}</p>}
      <div className="dialog-actions">
        <span className="count">{picked.length ? t('chat.picked', { count: picked.length }) : ''}</span>
        <button type="button" onClick={onClose}>
          {t('dialog.cancel')}
        </button>
        <button type="button" className="primary" disabled={!picked.length || going} onClick={() => void forward()}>
          {t('chat.forward')}
        </button>
      </div>
    </Dialog>
  );
}

/**
 * Over the chat lists while this device shows no notifications (design/chat.md, 6.6): Turn on,
 * which a browser asks about with its own window, or × for good on this device; on an iPhone in
 * Safari, what gets them.
 */
export function NotifyBanner({ phone }: { phone?: boolean }) {
  const notify = useNotify();
  const [failed, setFailed] = useState(false);
  if (!notify.banner && !notify.old) return null;
  const home = notify.state === 'homeScreen';
  return (
    <div className={phone ? 'ch-ban phone' : 'ch-ban'}>
      <Icon name="bell" />
      <span className="tx">{t(notify.old ? 'notify.removeOld' : failed ? (isIosApp ? 'notify.iosFailed' : 'notify.failed') : home ? 'notify.bannerHomeScreen' : 'notify.banner')}</span>
      {/* In Safari on an iPhone or an iPad: the steps that put Scrawl on the Home Screen. */}
      {notify.old ? null : home ? (
        <button type="button" className="go" onClick={askHome}>
          {t('notify.showMe')}
        </button>
      ) : (
        <button type="button" className="go" disabled={notify.busy} onClick={() => void turnOn().then((came) => setFailed(came === 'failed'))}>
          {t('notify.turnOn')}
        </button>
      )}
      <button type="button" className="x" aria-label={t('notice.close')} title={t('notice.close')} onClick={closeBanner}>
        <Icon name="close" />
      </button>
    </div>
  );
}

export const NOTIFY: ChatNotify[] = ['all', 'mentions', 'off'];

/**
 * The bell at the top of a conversation (design/chat.md, 6.6): what it tells this person, All,
 * Mentions or Off, each said under its name, the one chosen ticked.
 */
/**
 * What a conversation tells this person, each choice with what it means, the one set ticked; and,
 * muted for a while, until when, with Unmute. The bell's, and the General of its Settings
 * (design/chat-settings.html). The choice set is picked again to end a mute for a while.
 */
export function NotifyChoices({ chat, label, me, onPick, onUnmute, onDone }: {
  chat: ChatInfo;
  label: string;
  me: string;
  onPick: (notify: ChatNotify) => void;
  onUnmute: () => void;
  /** A choice was clicked: the bell closes. */
  onDone?: () => void;
}) {
  const direct = chat.kind === 'direct';
  const notes: Record<ChatNotify, string> = {
    all: direct ? t('chat.notifyAllDirect') : t('chat.notifyAllRoom', { name: label }),
    mentions: direct ? t('chat.notifyMentionsDirect', { name: me }) : t('chat.notifyMentions', { name: me }),
    off: t('chat.notifyOff', { name: label }),
  };
  const names: Record<ChatNotify, string> = { all: t('chat.notifyAll'), mentions: t('chat.notify.mentions'), off: t('chat.notify.off') };
  return (
    <>
      {NOTIFY.map((each) => (
        <button
          type="button"
          key={each}
          role="menuitemradio"
          aria-checked={chat.notify === each}
          className={chat.notify === each ? 'r on' : 'r'}
          onClick={() => {
            onDone?.();
            if (each !== chat.notify || chat.mutedUntil) onPick(each);
          }}
        >
          <b>{names[each]}</b>
          <small>{notes[each]}</small>
          {chat.notify === each && <span className="tk">✓</span>}
        </button>
      ))}
      {chat.mutedUntil && (
        <p className="ch-muted">
          {t('chat.mutedUntil', { time: untilOf(chat.mutedUntil) })}
          {' · '}
          <button
            type="button"
            onClick={() => {
              onDone?.();
              onUnmute();
            }}
          >
            {t('chat.unmute')}
          </button>
        </p>
      )}
    </>
  );
}

export function NotifyBell({ chat, label, me, pill = false, onPick, onUnmute }: {
  chat: ChatInfo;
  /** The conversation as the choices name it: #dev, founders, Elif Demir. */
  label: string;
  /** This person's first name, as a mention of them is read. */
  me: string;
  /** Info's header: the bell with what it tells now, in words, as a button. */
  pill?: boolean;
  onPick: (notify: ChatNotify) => void;
  onUnmute: () => void;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    box.current?.querySelector<HTMLButtonElement>('.r.on')?.focus();
    const close = (event: globalThis.MouseEvent | globalThis.KeyboardEvent) => {
      if ('key' in event ? event.key !== 'Escape' : box.current?.contains(event.target as Node)) return;
      setOpen(false);
    };
    const away = () => setOpen(false);
    window.addEventListener('mousedown', close);
    window.addEventListener('keydown', close);
    window.addEventListener('blur', away);
    return () => {
      window.removeEventListener('mousedown', close);
      window.removeEventListener('keydown', close);
      window.removeEventListener('blur', away);
    };
  }, [open]);
  const move = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    const rows = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('.r')];
    const at = rows.indexOf(document.activeElement as HTMLButtonElement);
    rows[(at + (event.key === 'ArrowDown' ? 1 : rows.length - 1)) % rows.length]?.focus();
  };
  return (
    <span
      className="ch-bellw"
      ref={box}
      // Esc closes the choices, not the window they are in.
      onKeyDown={(event) => open && event.key === 'Escape' && (event.stopPropagation(), setOpen(false), box.current?.querySelector<HTMLButtonElement>('button')?.focus())}
    >
      <button
        type="button"
        className={`${pill ? 'ch-nsel' : 'ib'}${open ? ' down' : ''}`}
        title={t('chat.notifications')}
        aria-label={pill ? undefined : t('chat.notifications')}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <Icon name={chat.notify === 'off' || chat.mutedUntil ? 'bellOff' : 'bell'} />
        {pill && (chat.mutedUntil ? t('chat.mutedUntil', { time: untilOf(chat.mutedUntil) }) : t(chat.notify === 'all' ? 'chat.notifyAll' : `chat.notify.${chat.notify}`))}
        {pill && <Icon name="chevron" />}
      </button>
      {open && (
        <div className="ch-bell" role="menu" onKeyDown={move}>
          <div className="cap">{t('chat.notifyAbout')}</div>
          <NotifyChoices chat={chat} label={label} me={me} onPick={onPick} onUnmute={onUnmute} onDone={() => setOpen(false)} />
        </div>
      )}
    </span>
  );
}
