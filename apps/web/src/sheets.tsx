import { KEYBOARD_COMING, keyboardOver } from '@scrawlnotes/editor';
import { t } from '@scrawlnotes/i18n';
import { createContext, Fragment, type KeyboardEvent, type ReactNode, type RefObject, type TouchEvent, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import type { MenuHead, MenuItem } from './dialogs';
import { Icon, type IconName } from './Icon';
import { settle, Speed, stillMotion } from './motion';

// The windows and menus of a phone, after the Phone create and Phone menus views of
// design/mockups.html. A window is a sheet that comes up from the bottom, its buttons at its top,
// where the keyboard never covers them; pulled down it closes. A menu is an action sheet: what it
// is about on top, Delete last and red, Cancel apart.

/** How far a sheet is pulled down before it closes when let go. */
const PULL = 90;
/** How fast a sheet is flicked down, pixels a millisecond, to close however little it was pulled. */
const FLICK = 0.5;
/** How long a closing sheet or menu takes to go down, at most and at least. */
const LEAVE_MS = 280;
const LEAVE_FAST_MS = 140;

/** How fast the last sheet was let go of, pulled down: the copy going down carries on at that speed. */
let flung = 0;

/** The path of child indexes from `from` down to `to`, inside it. */
const pathTo = (from: Element, to: Element): number[] => {
  const path: number[] = [];
  for (let at: Element | null = to; at && at !== from; at = at.parentElement) path.unshift(Array.prototype.indexOf.call(at.parentElement?.children ?? [], at));
  return path;
};

/**
 * A copy of something as it is on screen, with what is typed in it; `place`, once it is in the page,
 * scrolls what `scrollers` finds in it to where it was, without asking every node of the tree.
 */
export function stillOf(each: HTMLElement, scrollers: string): { copy: HTMLElement; place: () => void } {
  const copy = each.cloneNode(true) as HTMLElement;
  const scrollFrom = [each, ...each.querySelectorAll<HTMLElement>(scrollers)];
  const scrollTo = [copy, ...copy.querySelectorAll<HTMLElement>(scrollers)];
  const scrolled = scrollFrom.flatMap((element, i) =>
    element.scrollTop || element.scrollLeft ? [{ copy: scrollTo[i]!, top: element.scrollTop, left: element.scrollLeft }] : [],
  );
  const inputTo = copy.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea');
  each.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea').forEach((element, i) => {
    if (inputTo[i]) inputTo[i]!.value = element.value;
  });
  const place = () => {
    for (const { copy, top, left } of scrolled) {
      copy.scrollTop = top;
      copy.scrollLeft = left;
    }
  };
  return { copy, place };
}

/**
 * A sheet or a menu that closes goes down off the screen and its dim fades, as on iOS: React takes
 * the real one away at once, so a copy of it, put where it was, does. Whatever closes it, Cancel, a
 * choice or the caller, it goes so, without the callers knowing. In React's StrictMode an effect is
 * undone and done again at once: the copy is put in a moment later, only if it was not.
 */
export function useLeaving(back: RefObject<HTMLElement | null>, panel: RefObject<HTMLElement | null>) {
  const alive = useRef(false);
  useLayoutEffect(() => {
    alive.current = true;
    const backNow = back.current;
    const panelNow = panel.current;
    const parent = backNow?.parentElement;
    return () => {
      alive.current = false;
      if (!backNow || !panelNow || !parent || !panelNow.isConnected || stillMotion()) return;
      const box = panelNow.getBoundingClientRect();
      const nested = backNow.contains(panelNow);
      const copies = (nested ? [backNow] : [backNow, panelNow]).map((each) => stillOf(each, '.mb-scroll, .choices, .mb-sheet, .mb-acts, .mb-form'));
      const panelCopy = nested ? (pathTo(backNow, panelNow).reduce<Element | undefined>((at, i) => at?.children[i], copies[0]!.copy) as HTMLElement | undefined) : copies[1]!.copy;
      const distance = Math.max(0, window.innerHeight - box.top);
      // Pulled down, it is already that far on its way: it goes from there to below the screen.
      const pulled = new DOMMatrix(getComputedStyle(panelNow).transform).m42;
      const ms = Math.round(flung > 0 ? Math.max(LEAVE_FAST_MS, Math.min(LEAVE_MS, distance / Math.max(flung, 1.2))) : LEAVE_MS);
      flung = 0;
      queueMicrotask(() => {
        if (alive.current) return;
        for (const { copy, place } of copies) {
          copy.classList.add('mb-leaving');
          copy.setAttribute('aria-hidden', 'true');
          copy.inert = true;
          copy.style.setProperty('--leave-ms', `${ms}ms`);
          parent.append(copy);
          place();
        }
        panelCopy?.classList.add('mb-leaving-panel');
        panelCopy?.style.setProperty('--leave', `${distance + pulled}px`);
        window.setTimeout(() => copies.forEach(({ copy }) => copy.remove()), ms + 40);
      });
    };
    // Once: what it leaves is what it was when it went.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}

/** The dims on screen, the lowest first: only the top one is seen, so a sheet over another does not darken the page twice. */
const dims: HTMLElement[] = [];
export function useOneDim(dim: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const mine = dim.current!;
    dims.at(-1)?.classList.add('mb-under');
    dims.push(mine);
    return () => {
      dims.splice(dims.indexOf(mine), 1);
      const under = dims.at(-1);
      under?.classList.remove('mb-under');
      under?.style.removeProperty('opacity');
      under?.style.removeProperty('transition');
    };
  }, [dim]);
}

/** What closes each window, sheet and menu open over the page, the lowest first. */
const over = new Set<() => unknown>();
/** What is open over the page goes as a notification is clicked: what it opens comes on screen, not under it. */
export function useClosedByNotice(onClose: () => unknown) {
  const latest = useRef(onClose);
  latest.current = onClose;
  useEffect(() => {
    const close = () => latest.current();
    over.add(close);
    return () => void over.delete(close);
  }, []);
}
/** A notification clicked: each closes as its own × does, the top one first. False when one says it stays: it could not save. */
export async function closeForNotice(): Promise<boolean> {
  for (const close of [...over].reverse()) if ((await close()) === false) return false;
  return true;
}

/** How long a quick add sheet says what it added last. */
const ADDED_MS = 4000;

/** The phone's own frame (Phone.tsx), where menus are drawn. */
let phoneFrame: HTMLElement | null = null;
export const setPhoneFrame = (frame: HTMLElement | null) => {
  phoneFrame = frame;
};
/**
 * A menu drawn beside the phone's frame, over the tab bar and the page's bar. Drawn inside a page, an
 * iPhone keeps what is fixed in its scrolled part under them, Cancel behind the tab bar. Not inside
 * the frame: being fixed, it holds what is in it under a sheet drawn beside it, as Add task's, whose
 * Priority menu then opened behind it.
 */
export const overAll = (menu: ReactNode) => (phoneFrame ? createPortal(menu, phoneFrame.parentElement ?? phoneFrame) : menu);

/**
 * Within a page of the phone: whether it is the page on top; null outside pages. A sheet opened from
 * a page is drawn in the phone's frame, over the tab bar: in the page's scrolled part an iPhone keeps
 * it under the tab bar, its buttons cut off. While another page is over its own, it is not seen.
 */
export const PageOnTop = createContext<boolean | null>(null);

/**
 * What a quick add sheet added last, said above it for a moment while the sheet stays open for
 * the next one: `say` tells it, `line` shows it, as the sheet's `toast`.
 */
export function useAdded() {
  const [added, setAdded] = useState<{ text: string; key: number } | null>(null);
  useEffect(() => {
    if (!added) return;
    const timer = window.setTimeout(() => setAdded(null), ADDED_MS);
    return () => window.clearTimeout(timer);
  }, [added]);
  const line = added && (
    <p key={added.key} className="added" role="status">
      <Icon name="check" />
      <span>{added.text}</span>
    </p>
  );
  return { say: (text: string) => setAdded({ text, key: Date.now() }), line };
}

/** Whether something that takes the keyboard is focused: a field, or an editor. */
export const typingIn = () => document.activeElement?.matches('input, textarea, select, [contenteditable]:not([contenteditable="false"])') ?? false;

/** What the phone showed over its keyboard the last time it was up, held upright and on its side. */
const SEEN_KEY = 'scrawl.overKeyboard';
const seenOver = (): Record<string, number> => {
  try {
    return JSON.parse(localStorage.getItem(SEEN_KEY) ?? '{}') as Record<string, number>;
  } catch {
    return {};
  }
};
/** How long a keyboard that was said to come is waited for. */
const COMING_MS = 1000;
/** The height left over a keyboard on its way, until it is there. */
let coming: number | null = null;

/** The part of the page the phone shows: the keyboard, when up or on its way, is not in it. */
export function useViewport() {
  const read = () => {
    const view = window.visualViewport;
    const height = coming ?? view?.height ?? window.innerHeight;
    return { top: view?.offsetTop ?? 0, height, typing: coming !== null || typingIn() };
  };
  const [box, setBox] = useState(read);
  useEffect(() => {
    const view = window.visualViewport;
    if (!view) return;
    const update = () => {
      const next = read();
      setBox((prev) => (prev.top === next.top && prev.height === next.height && prev.typing === next.typing ? prev : next));
    };
    // An iPhone can move the page for the cursor on the first letter or as Send empties the box.
    // Follow it before this frame is drawn, even when the keyboard's height has not changed.
    const shifted = () => flushSync(update);
    const resized = () => {
      if (typingIn() && keyboardOver(view.height)) {
        coming = null;
        const seen = seenOver();
        const side = String(document.documentElement.clientWidth);
        if (seen[side] !== view.height) {
          try {
            localStorage.setItem(SEEN_KEY, JSON.stringify({ ...seen, [side]: view.height }));
          } catch {
            // No storage: the app makes room once the keyboard is there, as the first time.
          }
        }
      }
      shifted();
    };
    // Tapped where the keyboard will be: room is made in the tap, else an iPhone pushes the page up for the
    // cursor and the app brings it back. Once the keyboard is there its own height is taken; not come, none.
    let timer = 0;
    const comes = () => {
      const height = seenOver()[document.documentElement.clientWidth];
      if (!height || !keyboardOver(height)) return;
      coming = height;
      flushSync(update);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        coming = null;
        update();
      }, COMING_MS);
    };
    document.addEventListener(KEYBOARD_COMING, comes);
    // After the focus has moved: going from one field to the next leaves nothing focused for a moment.
    const moved = () => window.setTimeout(update);
    view.addEventListener('resize', resized);
    view.addEventListener('scroll', shifted);
    document.addEventListener('focusin', moved);
    document.addEventListener('focusout', moved);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener(KEYBOARD_COMING, comes);
      view.removeEventListener('resize', resized);
      view.removeEventListener('scroll', shifted);
      document.removeEventListener('focusin', moved);
      document.removeEventListener('focusout', moved);
    };
  }, []);
  // The page's height, not the window's: on the Home Screen an iPhone scrolled over a box at the
  // foot says the window is only as tall as what shows, while the page keeps its own. And only
  // while something is typed in: put away by its ✓, an iPhone tells the short size for seconds more.
  // Asked each time, typing or not: so the page's whole height is seen before a keyboard cuts it.
  const over = keyboardOver(box.height);
  return { top: box.top, height: box.height, keyboard: box.typing && over };
}

/**
 * A window on a phone: it comes up from the bottom over a dimmed page, sits above the keyboard,
 * and closes when the dim is tapped or when it is pulled down by its top.
 */
export function Sheet({ label, className, onClose, onEscape = onClose, onKeyDown, toast, children }: {
  label: string;
  className?: string;
  onClose: () => void;
  /** What Esc does, when it is not closing. */
  onEscape?: () => void;
  onKeyDown?: (event: KeyboardEvent) => void;
  /** Said for a moment over the page right above the sheet: the sheet does not move, and touches go through it. */
  toast?: ReactNode;
  children: ReactNode;
}) {
  const view = useViewport();
  const onTop = useContext(PageOnTop);
  const back = useRef<HTMLDivElement>(null);
  const dim = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const toastBox = useRef<HTMLDivElement>(null);
  /** The finger on the sheet: where it started, sheet height cached on start, how far down it has pulled, and how fast. */
  const touch = useRef<{ y: number; height: number; pull: number | null; speed: Speed } | null>(null);
  useLeaving(back, panel);
  useOneDim(dim);
  useClosedByNotice(onClose);

  /** The sheet `pull` pixels down, the page under it lighter as it goes; `ease` animates it there. */
  const place = (pull: number, height: number, ease?: { ms: number; easing: string }) => {
    const sheet = panel.current;
    if (!sheet) return;
    const transition = ease ? `transform ${ease.ms}ms ${ease.easing}` : 'none';
    for (const each of [sheet, toastBox.current]) {
      if (!each) continue;
      each.style.transition = transition;
      each.style.transform = pull ? `translate3d(0, ${pull}px, 0)` : '';
    }
    // The dim of the sheet under it comes back as this one's goes.
    const under = dim.current && dims[dims.indexOf(dim.current) - 1];
    for (const each of [dim.current, under]) {
      if (!each) continue;
      const gone = Math.min(1, pull / Math.max(1, height));
      each.style.transition = ease ? `opacity ${ease.ms}ms ${ease.easing}` : 'none';
      each.style.opacity = pull ? String(each === under ? gone : 1 - gone) : '';
    }
  };

  useEffect(() => {
    // Take the keyboard away from the editor, unless a field inside asked for it itself.
    if (!panel.current?.contains(document.activeElement)) panel.current?.focus({ preventScroll: true });
  }, []);

  // Pulled down by its top, or anywhere while its content is at the top and nothing is typed into.
  // A sheet over another, as a folder chosen for Add space, moves alone: its touches stay with it.
  const start = (event: TouchEvent) => {
    event.stopPropagation();
    const sheet = panel.current;
    if (!sheet) return;
    const point = event.touches[0]!;
    const target = event.target as HTMLElement;
    const rect = sheet.getBoundingClientRect();
    const top = point.clientY - rect.top < 64;
    const scroller = target.closest('.mb-scroll, .choices');
    if (!top && (target.closest('input, textarea, select') || (scroller && scroller.scrollTop > 0) || sheet.scrollTop > 0)) return;
    touch.current = { y: point.clientY, height: rect.height || sheet.offsetHeight || 1, pull: null, speed: new Speed() };
  };
  const move = (event: TouchEvent) => {
    event.stopPropagation();
    const at = touch.current;
    if (!at) return;
    const dy = event.touches[0]!.clientY - at.y;
    if (at.pull === null && dy < 6) {
      // Moving up, or hardly at all: the sheet scrolls instead.
      if (dy < 0) touch.current = null;
      return;
    }
    at.pull = Math.max(0, dy);
    at.speed.add(at.pull);
    place(at.pull, at.height);
  };
  const end = (event: TouchEvent) => {
    event.stopPropagation();
    const at = touch.current;
    touch.current = null;
    if (!at || at.pull === null) return;
    const speed = at.speed.read();
    // Flicked down, or pulled far enough and not flicked back up: it goes, at the finger's speed.
    if (speed > FLICK || (at.pull > PULL && speed > -FLICK)) {
      flung = Math.max(0, speed);
      // Kept only for this close: one that asks first, and stays, leaves it to no other.
      window.setTimeout(() => (flung = 0));
      return onClose();
    }
    place(0, at.height, settle(at.pull, -speed));
  };

  const drawn = (
    <div
      ref={back}
      className={view.keyboard ? 'mb-sheet-back kb' : 'mb-sheet-back'}
      style={{ top: view.top, height: view.height, display: onTop === false ? 'none' : undefined }}
      onMouseDown={(event) => event.target === event.currentTarget && onClose()}
    >
      <div ref={dim} className="mb-sheet-dim" aria-hidden="true" />
      {toast && (
        <div ref={toastBox} className="mb-sheet-toast">
          {toast}
        </div>
      )}
      <div
        ref={panel}
        className={className ? `mb-sheet ${className}` : 'mb-sheet'}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        onTouchStart={start}
        onTouchMove={move}
        onTouchEnd={end}
        onTouchCancel={end}
        onKeyDown={(event) => {
          if (event.key !== 'Escape') return onKeyDown?.(event);
          event.preventDefault();
          event.stopPropagation();
          onEscape();
        }}
      >
        <span className="mb-grab" aria-hidden="true" />
        {/* A sheet over this one is drawn in it. */}
        <PageOnTop.Provider value={null}>{children}</PageOnTop.Provider>
      </div>
    </div>
  );
  return onTop !== null && phoneFrame ? createPortal(drawn, phoneFrame) : drawn;
}

/**
 * A page of a phone with nothing in it yet: its icon in a circle, what will be there, and the
 * button that adds the first thing, where there is one.
 */
export function Empty({ icon, title, text, action, small }: {
  icon: IconName;
  title: string;
  text?: string;
  action?: { label: string; run: () => void };
  /** Within part of a page, as a column of a board. */
  small?: boolean;
}) {
  return (
    <div className={small ? 'mb-empty-state small' : 'mb-empty-state'}>
      <span className="ic">
        <Icon name={icon} />
      </span>
      <b>{title}</b>
      {text && <p>{text}</p>}
      {action && (
        <button type="button" className="mb-btn" onClick={action.run}>
          {action.label}
        </button>
      )}
    </div>
  );
}

/** The × at the top right of a sheet that has no Cancel. */
export function SheetClose({ onClose }: { onClose: () => void }) {
  return (
    <button type="button" className="mb-x" aria-label={t('dialog.close')} title={t('dialog.close')} onClick={onClose}>
      <Icon name="close" />
    </button>
  );
}

/**
 * Lifts a copy of a row over the dim of the menu its hold opened, where the row is, until the next
 * touch: the menu's own choice, or Cancel.
 */
export function liftUntilTouch(row: HTMLElement) {
  const box = row.getBoundingClientRect();
  const copy = row.cloneNode(true) as HTMLElement;
  copy.classList.remove('lifted', 'opened');
  copy.classList.add('mb-lifted');
  copy.setAttribute('aria-hidden', 'true');
  Object.assign(copy.style, { top: `${box.top}px`, left: `${box.left}px`, width: `${box.width}px`, height: `${box.height}px` });
  document.body.append(copy);
  const drop = () => {
    copy.remove();
    window.removeEventListener('pointerdown', drop, true);
  };
  // After the touch that held it has ended.
  window.setTimeout(() => window.addEventListener('pointerdown', drop, true), 0);
}

/** Takes the press and the click that come after a finger lifted from a hold: what is under it now is the menu or the sheet the hold opened. */
export function suppressClick() {
  const take = (event: Event) => {
    event.preventDefault();
    event.stopPropagation();
  };
  for (const each of ['mousedown', 'click']) {
    window.addEventListener(each, take, { capture: true, once: true });
    window.setTimeout(() => window.removeEventListener(each, take, { capture: true }), 250);
  }
}

/**
 * Where an action sheet sits: at the foot of the page, or, while the keyboard is up, right above it
 * as a window does. An iPhone keeps what is fixed to the foot under the keyboard, and the keyboard
 * may still be coming up as the menu opens: the part of the page shown is followed as it changes.
 */
export function useActsPlace() {
  const view = useViewport();
  return view.keyboard ? { bottom: `calc(100% - ${view.top + view.height}px + 8px)`, maxHeight: view.height - 60 } : undefined;
}

/** A menu on a phone. A Delete, or anything else that takes something away, comes last and red. */
export function ActionSheet({ head, items: all, onClose }: { head?: MenuHead; items: MenuItem[]; onClose: () => void }) {
  const place = useActsPlace();
  // An item with a menu of its own shows that menu in the sheet's place, under the item's name.
  const [sub, setSub] = useState<MenuItem | null>(null);
  const items = sub?.items ?? all;
  if (sub) head = { icon: head?.icon ?? 'menu', title: sub.label, ...(head && { sub: head.title }) };
  const groups: MenuItem[][] = [];
  for (const item of items.filter((each) => !each.danger)) {
    if (item.apart || groups.length === 0) groups.push([]);
    groups[groups.length - 1]!.push(item);
  }
  const danger = items.filter((each) => each.danger);
  if (danger.length > 0) groups.push(danger);
  const back = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  useLeaving(back, panel);
  useOneDim(back);
  useClosedByNotice(onClose);
  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => event.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return overAll(
    <>
      <div ref={back} className="mb-acts-back" onClick={onClose} />
      <div ref={panel} className="mb-acts" role="menu" aria-label={head?.title} style={place}>
        <div className="mb-card">
          {head && (
            <div className="hd">
              {head.picture ?? <Icon name={head.icon} />}
              <span>
                <b>{head.title}</b>
                {head.sub && <small>{head.sub}</small>}
              </span>
            </div>
          )}
          {/* An item's own menu goes back to the menu it came from, first; Cancel still closes it all. */}
          {sub && (
            <button type="button" role="menuitem" className="a" onClick={() => setSub(null)}>
              <Icon name="back" />
              <span className="lb">{t('dialog.back')}</span>
            </button>
          )}
          {groups.map((group, i) => (
            <Fragment key={i}>
              {(i > 0 || sub) && <div className="sep" />}
              {group.map((item) => (
                <button
                  key={item.label}
                  type="button"
                  role="menuitem"
                  className={['a', item.danger && 'red', item.className].filter(Boolean).join(' ')}
                  disabled={item.disabled !== undefined}
                  onClick={() => {
                    if (item.items) return setSub(item);
                    onClose();
                    item.run();
                  }}
                >
                  {item.icon && <Icon name={item.icon} />}
                  <span className="lb">
                    {item.label}
                    {item.disabled && <small>{item.disabled}</small>}
                  </span>
                  {(item.value || item.checked) && <span className="on">{item.value ?? '✓'}</span>}
                  {item.items && <Icon name="chevron" />}
                </button>
              ))}
            </Fragment>
          ))}
          {head?.foot && <div className="ft">{head.foot}</div>}
        </div>
        <div className="mb-card">
          <button type="button" className="a cancel" onClick={onClose}>
            {t('dialog.cancel')}
          </button>
        </div>
      </div>
    </>,
  );
}

/** Asks before something is taken away, as an action sheet: what will happen, the action, Cancel. */
export function AskSheet({ title, message, action, danger = true, onConfirm, onClose }: {
  title: string;
  message: string;
  action: string;
  danger?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const place = useActsPlace();
  const back = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  useLeaving(back, panel);
  useOneDim(back);
  useClosedByNotice(onClose);
  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => event.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return overAll(
    <>
      <div ref={back} className="mb-acts-back" onClick={onClose} />
      <div ref={panel} className="mb-acts" role="alertdialog" aria-label={title} style={place}>
        <div className="mb-card">
          <div className="ask">
            <b>{title}</b>
            <small>{message}</small>
          </div>
          <button type="button" className={danger ? 'a red center' : 'a center'} onClick={onConfirm}>
            {action}
          </button>
        </div>
        <div className="mb-card">
          <button type="button" className="a cancel" onClick={onClose}>
            {t('dialog.cancel')}
          </button>
        </div>
      </div>
    </>,
  );
}
