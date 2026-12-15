import { log } from './log';

// shortcut: a temporary measure, taken out once it has told what moves on an iPhone as writing begins (Chat, a
// note). For a moment after a field takes the keyboard, the first letter after a pause and Send, what moved and
// when goes to Settings › Logs as one line: sizes and places only, nothing of what is written.

/** How long is watched after the last of what starts it, and at most. */
const AFTER_MS = 2000;
const MOST_MS = 6000;
/** A letter after this long without one begins a new watch. */
const PAUSE_MS = 2000;
const MOST_LINES = 80;

const EDITABLE = 'input, textarea, [contenteditable]:not([contenteditable="false"])';
const nameOf = (target: EventTarget | null) => {
  if (!(target instanceof Element)) return target === document ? 'page' : 'view';
  return `${target.tagName.toLowerCase()}.${(target.getAttribute('class') ?? '').split(' ')[0] ?? ''}`;
};
const at = (n: number | undefined) => (n === undefined ? '-' : String(Math.round(n * 10) / 10));

/** Where everything that could move is now. */
function places(): string {
  const view = window.visualViewport;
  const focused = document.activeElement;
  const editor = focused?.closest('.cm-editor') ?? focused;
  const rows = document.querySelectorAll('.mb-page.top .ch-m');
  const talk = document.querySelector<HTMLElement>('.mb-page.top .ch-msgs');
  const rect = (element: Element | null | undefined) => {
    const box = element?.getBoundingClientRect();
    return box ? `${at(box.top)}..${at(box.bottom)}` : '-';
  };
  // Whatever around the field is scrolled, even what should never be.
  const scrolled: string[] = [];
  for (let each: Element | null = focused; each; each = each.parentElement) if (each.scrollTop) scrolled.push(`${nameOf(each)}=${at(each.scrollTop)}`);
  return [
    `focus ${nameOf(focused)}`,
    `view ${at(view?.height)}+${at(view?.offsetTop)} page ${at(view?.pageTop)}`,
    `window ${window.innerHeight}+${at(window.scrollY)} page ${document.documentElement.clientHeight}`,
    `app ${rect(document.querySelector('.mb'))}${document.querySelector('.mb.keyboard') ? ' kb' : ''}`,
    `field ${rect(editor)}`,
    talk && focused !== editor ? `editable ${rect(focused)}` : '',
    `box ${rect(document.querySelector('.mb-page.top .chp-row'))}`,
    talk ? `talk ${rect(talk)} top ${at(talk.scrollTop)} foot ${at(talk.scrollHeight - talk.scrollTop - talk.clientHeight)} last ${rect(rows[rows.length - 1])}` : '',
    scrolled.length ? `scrolled ${scrolled.join(' ')}` : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

/** Watches from now until the app closes; returns what stops it. */
export function measureKeyboard(): () => void {
  let began = 0;
  let until = 0;
  let typed = 0;
  let lines: string[] = [];
  let last = '';
  const say = (text: string) => began && lines.length < MOST_LINES && lines.push(`${Math.round(performance.now() - began)} ${text}`);
  const frame = () => {
    const now = places();
    if (now !== last) say((last = now));
    if (performance.now() < Math.min(until, began + MOST_MS)) return void requestAnimationFrame(frame);
    const said = lines.join('\n    ');
    began = 0;
    lines = [];
    log('info', 'keyboard', said);
  };
  const watch = (why: string) => {
    until = performance.now() + AFTER_MS;
    if (began) return say(`> ${why}`);
    began = performance.now();
    last = '';
    const home = window.matchMedia('(display-mode: standalone)').matches ? 'home screen' : 'browser';
    say(`> ${why} · ${home} · page ${document.documentElement.clientHeight} · screen ${window.screen.height} · kept ${localStorage.getItem('scrawl.overKeyboard') ?? '-'}`);
    say((last = places()));
    requestAnimationFrame(frame);
  };
  const onFocus = (event: Event) => event.target instanceof Element && event.target.matches(EDITABLE) && watch(`${event.type} ${nameOf(event.target)}`);
  const onType = (event: Event) => {
    const now = performance.now();
    if (now - typed > PAUSE_MS) watch(`first ${(event as InputEvent).inputType}`);
    typed = now;
  };
  const onClick = (event: Event) => event.target instanceof Element && event.target.closest('.chp-row .send') && watch('send');
  const onScroll = (event: Event) => say(`> scroll ${nameOf(event.target)} ${at(event.target instanceof Element ? event.target.scrollTop : window.scrollY)}`);
  const onView = (event: Event) => say(`> view ${event.type}`);
  document.addEventListener('focusin', onFocus, true);
  document.addEventListener('focusout', onFocus, true);
  document.addEventListener('beforeinput', onType, true);
  document.addEventListener('click', onClick, true);
  document.addEventListener('scroll', onScroll, true);
  window.visualViewport?.addEventListener('resize', onView);
  window.visualViewport?.addEventListener('scroll', onView);
  return () => {
    document.removeEventListener('focusin', onFocus, true);
    document.removeEventListener('focusout', onFocus, true);
    document.removeEventListener('beforeinput', onType, true);
    document.removeEventListener('click', onClick, true);
    document.removeEventListener('scroll', onScroll, true);
    window.visualViewport?.removeEventListener('resize', onView);
    window.visualViewport?.removeEventListener('scroll', onView);
  };
}
