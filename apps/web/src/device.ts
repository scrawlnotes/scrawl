import { type Audience, setNumberLocale } from '@scrawlnotes/core';
import { languages, setLanguage } from '@scrawlnotes/i18n';
import { invoke } from '@tauri-apps/api/core';
import { isTauri } from './storage';
import { setTwelveHours } from './text';
import { paletteOf, type Shade, shadeOf, themeById } from './themes';

// What this device remembers about the app, apart from any space: the mode, the theme, the size,
// the language and how numbers are written. Storage can be missing or refuse (a private window); the app then starts with
// what is usual.

/** Light or dark as chosen: the device's own setting, or one of them whatever the device uses. */
export type Mode = 'system' | 'light' | 'dark';

const MODE = 'scrawl.mode';
const THEME = 'scrawl.theme';
const LANGUAGE = 'scrawl.language';
const SIZE = { phone: 'scrawl.sizePhone', computer: 'scrawl.sizeComputer' } as const;
const CALENDAR_RANGE = 'scrawl.calendarRange';
/** The side the New app window shows first, kept apart for the personal space and for the others. */
const APP_SIDE = { personal: 'scrawl.appSidePersonal', other: 'scrawl.appSideOther' } as const;
const NUMBERS = 'scrawl.numbers';
/** The theme's colours, for index.html to paint the page with before the app's code comes. */
const BOOT = 'scrawl.boot';

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Not kept; the choice holds until the app closes.
  }
}

export function loadMode(): Mode {
  const value = read(MODE);
  return value === 'light' || value === 'dark' ? value : 'system';
}

export const saveMode = (mode: Mode) => write(MODE, mode === 'system' ? null : mode);

/** The theme kept on this device; the first one when none is, or it is no longer there. */
export const loadTheme = () => themeById(read(THEME) ?? '').id;

export const saveTheme = (id: string) => write(THEME, id);

const darkQuery = () => window.matchMedia('(prefers-color-scheme: dark)');

/** Whether the device is light or dark right now. */
export const systemShade = (): Shade => (darkQuery().matches ? 'dark' : 'light');

export const shadeOfMode = (mode: Mode, system: Shade): Shade => (mode === 'system' ? system : mode);

/** Calls back each time the device turns light or dark. */
export function onSystemShade(listener: () => void): () => void {
  const query = darkQuery();
  query.addEventListener('change', listener);
  return () => query.removeEventListener('change', listener);
}

/** Where the size comes from: a phone's, or a computer's (a browser, the desktop app, a tablet). */
export type SizeKind = keyof typeof SIZE;

/** The sizes to choose from, in percent of the computer's own. */
export const SIZES = [90, 100, 110, 125, 140, 160] as const;

/** A phone has a layout of its own, drawn for a finger, so it starts at its own size too. */
const DEFAULT_SIZE: Record<SizeKind, number> = { phone: 100, computer: 100 };

/** A touch screen that is narrow either way it is held. */
export const isPhone = () => window.matchMedia('(pointer: coarse)').matches && Math.min(window.screen.width, window.screen.height) < 600;

export const thisSizeKind = (): SizeKind => (isPhone() ? 'phone' : 'computer');

/** An iPhone or an iPad, an iPad saying it is a Mac. */
export const onIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

/**
 * Whether a phone's clock has 12 hours; a computer writes 24. An iPhone tells a page `en-US` whatever
 * it is set to, but draws its own time field by its setting: with AM or PM it is wider than the digits.
 */
function twelveHours(): boolean {
  if (!isPhone()) return false;
  if (!onIos()) return new Intl.DateTimeFormat(undefined, { hour: 'numeric' }).resolvedOptions().hour12 ?? false;
  const width = (el: HTMLElement) => {
    el.style.cssText = 'position:absolute;visibility:hidden;width:auto;min-width:0;padding:0;border:0;font:16px monospace;white-space:nowrap;-webkit-appearance:none;appearance:none';
    document.body.append(el);
    const wide = el.offsetWidth;
    el.remove();
    return wide;
  };
  const field = Object.assign(document.createElement('input'), { type: 'time', value: '22:00' });
  const digits = Object.assign(document.createElement('span'), { textContent: '22:00' });
  return width(field) > width(digits) * 1.2;
}

/** Has times written as this device's clock writes them, before anything is drawn. */
export const applyClock = () => setTwelveHours(twelveHours());

/** Opened from the Home Screen, as an app: on an iPhone, the only Scrawl a push reaches. */
export const standalone = () => window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;

export function loadSize(kind: SizeKind): number {
  const value = Number(read(SIZE[kind]));
  return (SIZES as readonly number[]).includes(value) ? value : DEFAULT_SIZE[kind];
}

export const saveSize = (kind: SizeKind, size: number) => write(SIZE[kind], size === DEFAULT_SIZE[kind] ? null : String(size));

/**
 * How numbers are written: as the browser's language does, or one way whatever it is. A browser
 * knows its language and not the region, so an English one writes 1,234.56 in Turkey too.
 */
export type Numbers = 'browser' | 'tr-TR' | 'en-US';

export const NUMBER_CHOICES: readonly Numbers[] = ['browser', 'tr-TR', 'en-US'];

export function loadNumbers(): Numbers {
  const value = read(NUMBERS);
  return value === 'tr-TR' || value === 'en-US' ? value : 'browser';
}

export const saveNumbers = (numbers: Numbers) => write(NUMBERS, numbers === 'browser' ? null : numbers);

/** Writes numbers from now on as this device keeps it. */
export const applyNumbers = (numbers: Numbers = loadNumbers()) => setNumberLocale(numbers === 'browser' ? undefined : numbers);

// The page ends on the keyboard, as `index.html` has it too: left as tall as before, an iPhone moves it up to show
// the cursor and the app brings it back. Known from iOS 27.3 on; a phone before that takes no notice.
const VIEWPORT = 'viewport-fit=cover, interactive-widget=resizes-content';

/** Whether a phone is on its side: its screen's word, as a page cut short by the keyboard can be wider than tall. */
const onItsSide = () => screen.orientation?.type.startsWith('landscape') ?? window.matchMedia('(orientation: landscape)').matches;

/**
 * Draws the whole app larger or smaller, everything in step. A phone is told it is narrower than
 * it is, so that its browser scales everything up to fill it, the way it does any page; turned
 * sideways it is told again. A computer zooms the page.
 */
export function applySize() {
  const scale = loadSize(thisSizeKind()) / 100;
  const viewport = document.querySelector('meta[name="viewport"]');
  const phone = isPhone();
  document.documentElement.classList.toggle('is-phone', phone);
  if (phone) {
    document.documentElement.style.zoom = '';
    const across = onItsSide() ? Math.max(window.screen.width, window.screen.height) : Math.min(window.screen.width, window.screen.height);
    viewport?.setAttribute('content', scale === 1 ? `width=device-width, initial-scale=1.0, ${VIEWPORT}` : `width=${Math.round(across / scale)}, ${VIEWPORT}`);
    return;
  }
  viewport?.setAttribute('content', `width=device-width, initial-scale=1.0, ${VIEWPORT}`);
  document.documentElement.style.zoom = scale === 1 ? '' : String(scale);
}

/** How much a computer's page is zoomed by its size; a phone's is not, it scales in its own way. */
export const pageZoom = () => Number(document.documentElement.style.zoom) || 1;

/**
 * A zoomed page is drawn larger than its own pixels: what the screen gives (a pointer, a box, the
 * window) is that much larger than what the page sets with CSS. These turn the screen's into the
 * page's, so that what is placed by them lands where it is meant to.
 */
export const onPage = (screen: number) => screen / pageZoom();

/** The box of an element in the page's own pixels. */
export function pageBox(element: Element) {
  const box = element.getBoundingClientRect();
  const zoom = pageZoom();
  return { left: box.left / zoom, top: box.top / zoom, right: box.right / zoom, bottom: box.bottom / zoom, width: box.width / zoom, height: box.height / zoom };
}

/** The window's width and height in the page's own pixels. */
export const pageWindow = () => ({ width: onPage(window.innerWidth), height: onPage(window.innerHeight) });

const FIELDS = 'input, textarea, [contenteditable]';

/**
 * What is typed stays as it is typed, in every field as in a note, whose editor sees to it
 * itself: the keyboard does not finish a word and does not underline one, and on a computer it
 * does not correct one. On a phone correcting is the phone's own setting: its word suggestions
 * come only with it, and whoever does not want words corrected turns that off there (a field
 * that turns it off itself, as an address, stays off). Each field is set as it comes into the page.
 */
export function keepTyping() {
  const phone = isPhone();
  const set = (field: Element) => {
    if (!phone && field.getAttribute('autocorrect') !== 'off') field.setAttribute('autocorrect', 'off');
    if (field.getAttribute('spellcheck') !== 'false') field.setAttribute('spellcheck', 'false');
    if (field.getAttribute('writingsuggestions') !== 'false') field.setAttribute('writingsuggestions', 'false');
  };
  // Set attributes lazily on focusin rather than observing every DOM mutation on document.body.
  document.addEventListener(
    'focusin',
    (event) => {
      const target = event.target;
      if (target instanceof Element && target.matches(FIELDS)) set(target);
    },
    true,
  );
}

/**
 * How large an attached file comes by itself, in bytes: 10 MB, on every device, with nothing to
 * set. A larger one waits in the cloud, in its place in the note, until it is asked for.
 */
export const LEAVE_OVER = 10 * 1024 * 1024;

/** How much the calendar shows: a day, a week or the month. A phone shows a week as its day. */
export type CalendarRange = 'day' | 'week' | 'month';

export const loadCalendarRange = (): CalendarRange => {
  const range = read(CALENDAR_RANGE);
  return range === 'day' || range === 'week' || range === 'month' ? range : isPhone() ? 'day' : 'month';
};

export const saveCalendarRange = (range: CalendarRange) => write(CALENDAR_RANGE, range);

/** Who the New app window's templates are for as it opens: the side last chosen there, else Personal in the personal space, Business in the others. */
export function loadAppSide(personal: boolean): Audience {
  const kept = read(APP_SIDE[personal ? 'personal' : 'other']);
  return kept === 'business' || kept === 'personal' ? kept : personal ? 'personal' : 'business';
}

export const saveAppSide = (personal: boolean, side: Audience) => write(APP_SIDE[personal ? 'personal' : 'other'], side === (personal ? 'personal' : 'business') ? null : side);

/** Sizes the app again each time a phone is turned. */
export function onTurn(listener: () => void): () => void {
  const query = window.matchMedia('(orientation: landscape)');
  query.addEventListener('change', listener);
  return () => query.removeEventListener('change', listener);
}

/** Paints the interface in a theme, in its light or dark side. */
export function applyTheme(id: string, shade: Shade) {
  const theme = themeById(id);
  const root = document.documentElement;
  // Some things are drawn differently on light and on dark, apart from their colours.
  root.dataset.theme = shadeOf(theme, shade);
  const palette = paletteOf(theme, shade);
  for (const [name, colour] of Object.entries(palette)) root.style.setProperty(`--sl-${name}`, colour);
  // On a phone the bar above the app takes the colour of the tab bar under it.
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', palette.side);
  // The page under the app is the theme's too, and so is the next opening's boot screen; on the
  // desktop the window opens in it too, before its page is there.
  root.style.background = palette.bg;
  write(BOOT, JSON.stringify({ bg: palette.bg, side: palette.side }));
  if (isTauri) void invoke('boot_color', { bg: palette.bg }).catch(() => undefined);
}

/** The language the interface is shown in, as kept on this device. */
export const languageTag = () => read(LANGUAGE) ?? languages[0]!.tag;

/** Shows the interface in the language kept on this device, before anything is drawn. */
export function applyLanguage() {
  const kept = languages.find((language) => language.tag === languageTag());
  if (kept && kept !== languages[0]) setLanguage(kept.tag, kept.dictionary);
}

/** Keeps another language; every word on screen changes, so the app starts again in it. */
export function chooseLanguage(tag: string) {
  write(LANGUAGE, tag === languages[0]!.tag ? null : tag);
  window.location.reload();
}

/** The region the device is set to, as a code, `TR`: from the browser's language; undefined when it says none. */
export function deviceRegion(): string | undefined {
  try {
    return new Intl.Locale(navigator.language).maximize().region;
  } catch {
    return undefined;
  }
}
