import { encode } from 'uqr';
import { escape, page } from './pages';

// The pages of a link opened in a browser (design/join-once.md). Whoever is invited has no Scrawl
// yet, so the link's page does the work: they join there, or set the new password the link is for,
// and the install page then gives the app for what it is open on. A code opens the app signed in.
// The device's key stays in the tab's session storage; the API is asked from the page.

const DOWNLOADS = 'https://github.com/scrawlnotes/scrawl/releases/latest/download';
const TESTFLIGHT_APP = 'https://apps.apple.com/app/testflight/id899247664';
/**
 * The public link that installs the iPhone app by TestFlight; null until Apple has approved a
 * build for it. Without it an iPhone goes on in the browser, as Android does.
 */
const TESTFLIGHT: string | null = null;

/** What the page is open on, from its browser; an iPad that says it is a Mac is told apart on the page. */
export type Visitor = 'Mac' | 'Windows' | 'iPhone' | 'iPad' | 'Android' | 'other';

export const visitorOf = (agent = ''): Visitor => (/(iPhone|iPad|Android)/.exec(agent)?.[1] as Visitor | undefined) ?? (/Mac/.test(agent) ? 'Mac' : /Windows/.test(agent) ? 'Windows' : 'other');

/** What a link turned out to be, for its page. */
export type JoinFound =
  | { kind: 'space'; space: string; by: string; expires: number | null }
  | { kind: 'reset'; email: string; expires: number }
  | { kind: 'used' | 'expired' | 'ended' | 'none' };

/** A link as a QR code: its path, and how many squares wide it is. */
export function qrPath(link: string): { path: string; size: number } {
  const { data, size } = encode(link, { border: 0 });
  return { path: data.flatMap((row, y) => row.map((on, x) => (on ? `M${x} ${y}h1v1h-1z` : ''))).join(''), size };
}

/** The page's own look, over the one every page of the server has; on a phone the fields are rows, as in the app. */
const STYLE = `<style>
[hidden] { display: none !important; }
section { display: contents; }
.seg { display: flex; gap: 3px; width: 100%; max-width: 320px; margin-top: 8px; padding: 3px; border-radius: 9px; background: color-mix(in srgb, var(--dim) 15%, transparent); }
.seg label { position: relative; flex: 1; padding: 6px 4px; border-radius: 7px; font-size: 13.5px; text-align: center; cursor: pointer; }
.seg label:has(:checked) { background: var(--bg); color: var(--fg); font-weight: 600; box-shadow: 0 1px 2px rgb(0 0 0 / 18%); }
.seg label:has(:focus-visible) { outline: 2px solid var(--accent); }
.seg input { position: absolute; opacity: 0; pointer-events: none; }
form { margin-top: 2px; }
form .told { color: var(--fg); font-size: 13.5px; text-wrap: wrap; overflow-wrap: anywhere; }
form .note { font-size: 13px; text-align: left; text-wrap: wrap; }
form .primary { margin-top: 4px; padding: 10px 22px; border-radius: 9px; font-size: 15px; overflow-wrap: anywhere; }
button:disabled { opacity: 0.6; cursor: default; }
button.link, a.link { margin: 0; padding: 0; border: none; background: none; color: var(--accent); font: inherit; text-decoration: none; }
button.link:hover, a.link:hover { color: var(--accent); text-decoration: underline; }
h1 { overflow-wrap: anywhere; }
.short { display: none; }
a:not([href]) { opacity: 0.5; }
.phone { display: flex; align-items: center; gap: 16px; width: 100%; margin-top: 4px; padding: 14px 16px; border: 1px solid color-mix(in srgb, var(--dim) 35%, transparent); border-radius: 12px; text-align: left; }
.phone svg { flex: none; width: 112px; height: 112px; padding: 7px; border-radius: 8px; background: #fff; fill: #000; }
.phone svg.old { opacity: 0.25; }
.phone div { display: flex; flex-direction: column; align-items: flex-start; gap: 4px; min-width: 0; }
.phone b { font-weight: 600; }
.phone span { color: var(--dim); font-size: 13.5px; }
.phone .left { font-size: 12.5px; font-variant-numeric: tabular-nums; }
p.small b { color: var(--fg); font-weight: 600; }
p.small + p.small { margin-top: 0; }
@media (max-width: 560px) {
  body { padding-top: 40px; }
  main { width: 100%; }
  main > p, section > p { font-size: 15px; }
  .seg, form { max-width: none; }
  .seg label { padding: 9px 4px; font-size: 14.5px; }
  .fields { overflow: hidden; border-radius: 12px; background: color-mix(in srgb, var(--dim) 13%, transparent); }
  .fields label { flex-direction: row; align-items: center; gap: 12px; padding: 0 14px; color: var(--fg); font-size: 16px; }
  .fields label:not([hidden]) + label { border-top: 1px solid color-mix(in srgb, var(--dim) 25%, transparent); }
  .fields label > span { flex: none; min-width: 84px; }
  .fields input { flex: 1; min-width: 0; min-height: 46px; padding: 0; border: none; border-radius: 0; background: none; font-size: 16px; outline: none; }
  .fields label:focus-within > span { color: var(--accent); }
  .long { display: none; }
  .short { display: inline; }
  form :is(.told, .note, .error) { padding: 0 14px; }
  form .primary, a.go.big { width: 100%; min-height: 50px; border-radius: 12px; font-size: 16px; text-align: center; }
  a.go.big { padding: 13px 26px; }
  button.link { min-height: 32px; }
  .steps li { gap: 12px; padding: 14px; }
  .steps :is(a.go, a.plain) { display: grid; place-items: center; min-height: 44px; font-size: 15px; }
}
@media (min-width: 561px) { .fields { display: flex; flex-direction: column; gap: 10px; } }
</style>`;

/** What both pages' scripts use: asking the server, and the words for what it refuses, which are the app's. */
const ASK = `
const KEPT = 'scrawl.install';
const $ = (selector) => document.querySelector(selector);
const show = (view) => { for (const each of document.querySelectorAll('section')) each.hidden = each.id !== view; };
async function ask(path, body, token, method = 'POST') {
  let response;
  try {
    response = await fetch('/api/v1' + path, { method, headers: { 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }) }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(20000) });
  } catch {
    throw { code: 'offline' };
  }
  const answer = await response.json().catch(() => null);
  if (!response.ok) throw { status: response.status, code: answer?.error?.code, message: answer?.error?.message };
  return answer;
}
const WHY = {
  offline: 'The server cannot be reached.',
  'no-account': 'No account with this email here.',
  'wrong-password': 'The password is not right.',
  'too-many': 'Too many tries. Wait a minute, then try again.',
  'short-password': 'The password needs at least 8 characters.',
  'bad-email': 'Enter an email.',
  'invite-used': 'This link was used already. Ask whoever sent it for a new one.',
  'invite-expired': 'This link ran out. Ask whoever sent it for a new one.',
  'invite-ended': 'This invite link no longer works. Ask whoever sent it for a new one.',
};
/** Sends a form once at a time, and says under its fields why it was refused. */
function onSubmit(form, run) {
  const error = form.querySelector('.error');
  const button = form.querySelector('.primary');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (button.disabled) return;
    button.disabled = true;
    error.hidden = true;
    try {
      await run();
    } catch (failure) {
      error.textContent = WHY[failure.code] ?? (failure.message ? 'The server says: ' + failure.message : 'Something went wrong. Try again.');
      error.hidden = false;
    }
    button.disabled = false;
  });
}
/** Signed in on this page: its key for the install page, which comes in this one's place. */
function goOn(token, account, title) {
  sessionStorage.setItem(KEPT, JSON.stringify({ token, name: account.name || account.email, title }));
  location.replace('/install');
}
`;

const JOIN = `<script type="module">
${ASK}
const form = $('#form');
const code = form.dataset.code;
const device = form.dataset.device;
if (form.dataset.kind === 'reset') {
  onSubmit(form, async () => {
    const { token, account } = await ask('/invites/' + code + '/reset', { password: form.password.value, device });
    goOn(token, account, 'Your new password is set');
  });
} else {
  const isNew = () => $('#new').checked;
  const side = () => {
    for (const each of document.querySelectorAll('[data-side]')) each.hidden = (each.dataset.side === 'new') !== isNew();
    form.elements.name.required = isNew();
    form.password.autocomplete = isNew() ? 'new-password' : 'current-password';
    form.querySelector('.error').hidden = true;
    form.querySelector('.told').hidden = true;
  };
  for (const each of document.querySelectorAll('[name=side]')) each.addEventListener('change', side);
  // Going back to the page, the browser keeps which side was chosen.
  side();
  onSubmit(form, async () => {
    const email = form.email.value.trim();
    try {
      const { token, account, space } = await ask('/invites/' + code + '/accept', { name: form.elements.name.value, email, password: form.password.value, device, known: !isNew() });
      goOn(token, account, 'You are in ' + space.name);
    } catch (failure) {
      if (failure.code !== 'wrong-password' || !isNew()) throw failure;
      // The email has an account: the other side, for its password.
      $('#have').checked = true;
      side();
      const told = form.querySelector('.told');
      told.textContent = email + ' has an account here already. Enter its password.';
      told.hidden = false;
      form.password.value = '';
      form.password.focus();
    }
  });
  const forgot = $('#forgot-form');
  $('#forgot-button').addEventListener('click', () => {
    forgot.email.value = form.email.value;
    show('forgot');
    forgot.email.focus();
  });
  for (const each of document.querySelectorAll('.back')) each.addEventListener('click', () => show('join'));
  onSubmit(forgot, async () => {
    const email = forgot.email.value.trim();
    await ask('/password-requests', { email });
    $('#asked-email').textContent = email;
    show('asked');
  });
}
</script>`;

const field = (label: string, name: string, attributes: string, more = '') => `<label${more}><span>${label}</span><input name="${name}" ${attributes} required></label>`;
const ERROR = '<p class="error" role="alert" hidden></p>';

/**
 * The page of a link: joining a space, as someone new or with an account here, or setting a new
 * password. Forgot password? sends no mail and sets nothing, as anyone may have the link: it asks
 * whoever runs the server for a link. One used, run out, turned off or unknown says so.
 */
export function joinPage(options: { host: string; version: string; code: string; found: JoinFound; visitor: Visitor }): string {
  const { found, visitor } = options;
  const day = (at: number) => new Date(at).toLocaleDateString('en', { month: 'short', day: 'numeric' });
  const form = (kind: 'join' | 'reset', body: string) => `<form id="form" method="post" data-kind="${kind}" data-code="${escape(options.code)}" data-device="${visitor === 'other' ? 'Browser' : visitor}">${body}</form>`;
  let body: string;
  if (found.kind === 'space') {
    const space = escape(found.space);
    body = `<section id="join">
      <h1>${found.by ? `${escape(found.by)} invited you to ${space}` : `You are invited to ${space}`}</h1>
      <p>${space} is your team’s space in Scrawl.${found.expires === null ? '' : ` The link works until ${day(found.expires)}.`}</p>
      <div class="seg" role="radiogroup" aria-label="Your account here">
        <label><input type="radio" name="side" id="new" checked>I’m new here</label>
        <label><input type="radio" name="side" id="have">I have an account</label>
      </div>
      ${form(
        'join',
        `<p class="told" role="status" hidden></p>
        <div class="fields">
          ${field('Name', 'name', 'autocomplete="name" maxlength="200" spellcheck="false"', ' data-side="new"')}
          ${field('Email', 'email', 'type="email" autocomplete="username"')}
          ${field('<span data-side="new"><span class="long">Choose a password</span><span class="short">Password</span></span><span data-side="have" hidden>Password</span>', 'password', 'type="password"')}
        </div>
        <p class="note" data-side="new">At least 8 characters.</p>
        <p class="note" data-side="have" hidden><button type="button" class="link" id="forgot-button">Forgot password?</button></p>
        ${ERROR}
        <button type="submit" class="primary">Join ${space}</button>`,
      )}
    </section>
    <section id="forgot" hidden>
      <h1>Forgot your password?</h1>
      <p>Whoever runs this server sends you a link for a new one.</p>
      <form id="forgot-form" method="post">
        <div class="fields">${field('Email', 'email', 'type="email" autocomplete="username"')}</div>
        ${ERROR}
        <button type="submit" class="primary">Ask for a link</button>
      </form>
      <button type="button" class="back">Back</button>
    </section>
    <section id="asked" hidden>
      <h1>Asked for a new password</h1>
      <p role="status">If <span id="asked-email"></span> has an account here, whoever runs this server was told. They send you a link; open it to choose a new password.</p>
      <button type="button" class="back">Back</button>
    </section>
    ${STYLE}${JOIN}`;
  } else if (found.kind === 'reset') {
    body = `<h1>A new password for ${escape(found.email)}</h1>
      <p>It works once, until ${day(found.expires)}.</p>
      ${form(
        'reset',
        `<input type="hidden" name="email" value="${escape(found.email)}" autocomplete="username">
        <div class="fields">${field('<span class="long">New password</span><span class="short">Password</span>', 'password', 'type="password" autocomplete="new-password"')}</div>
        <p class="note">At least 8 characters. Your other devices sign in again with it.</p>
        ${ERROR}
        <button type="submit" class="primary">Set password</button>`,
      )}
      ${STYLE}${JOIN}`;
  } else {
    const why = found.kind === 'used' ? 'This link was used already' : found.kind === 'expired' ? 'This link ran out' : found.kind === 'ended' ? 'This invite link no longer works' : 'This link leads nowhere';
    body = `<h1>${why}</h1>
      <p>Ask whoever sent it for a new one.</p>`;
  }
  return page(escape(options.host), options.version, body);
}

const INSTALL = `<script type="module">
${ASK}
const root = $('#in');
const { server, app, device, host } = root.dataset;
let kept = null;
let made = 0;
let phone = null;
let ticks = 0;
const out = () => {
  sessionStorage.removeItem(KEPT);
  kept = null;
  show('out');
};
const newCode = async () => {
  try {
    return await ask('/me/device-codes', undefined, kept.token);
  } catch (failure) {
    if (failure.status === 401) out();
    return null;
  }
};
/** A fresh code in the links that open Scrawl: a code works for ten minutes, and installing may take longer. */
async function renewLinks() {
  made = Date.now();
  const fresh = await newCode();
  if (!fresh) return void (made = 0);
  const after = '#device=' + server.replace(/^https:\\/\\//, '') + '/' + fresh.code;
  for (const each of document.querySelectorAll('[data-open]')) each.href = (each.dataset.open === 'app' ? 'scrawl://open' : app + '/') + after;
}
async function renewPhone() {
  phone = { until: 0 };
  const fresh = await newCode();
  if (!fresh) return void (phone = null);
  phone = { code: fresh.code, until: Date.now() + fresh.seconds * 1000 };
  const svg = $('.phone svg');
  svg.setAttribute('viewBox', '0 0 ' + fresh.qr.size + ' ' + fresh.qr.size);
  svg.querySelector('path').setAttribute('d', fresh.qr.path);
  svg.classList.remove('old');
  $('#phone-new').hidden = true;
  left();
}
function left() {
  const seconds = Math.max(0, Math.round((phone.until - Date.now()) / 1000));
  $('.phone .left').textContent = 'Only for you. Works once, for ' + Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0') + ' more';
}
async function watchPhone() {
  const { code } = phone;
  const used = await ask('/me/device-codes/' + code, undefined, kept.token, 'GET').catch(() => null);
  if (!used || used.device === null || phone?.code !== code) return;
  phone.used = true;
  $('.phone .left').textContent = used.device ? 'Opened on your ' + used.device + '.' : 'Opened on another device.';
  $('.phone svg').classList.add('old');
  $('#phone-new').hidden = false;
}
function tick() {
  if (!kept || document.visibilityState !== 'visible') return;
  // Not asked at every second while the server cannot be reached.
  ticks++;
  if (Date.now() - made > 300000 && (made || ticks % 5 === 0)) void renewLinks();
  if (!$('.phone')) return;
  if (!phone) return void (ticks % 5 === 0 && renewPhone());
  if (phone.used || !phone.until) return;
  if (phone.until < Date.now()) return void renewPhone();
  left();
  if (ticks % 3 === 0) void watchPhone();
}
async function start() {
  const code = location.hash.slice(1);
  if (code) {
    // Another device's page shows it: this one signs in with it, once.
    history.replaceState(null, '', location.pathname + location.search);
    try {
      const { spaces } = await ask('/device-codes/' + code, undefined, undefined, 'GET');
      const { token, account } = await ask('/device-codes/' + code, { device });
      sessionStorage.setItem(KEPT, JSON.stringify({ token, name: account.name || account.email, title: spaces.length === 1 ? 'You are in ' + spaces[0] : 'You are signed in to ' + host }));
    } catch (failure) {
      if (failure.code === 'code-used' || failure.code === 'code-expired') $('#out h1').textContent = failure.code === 'code-used' ? 'This code was used already' : 'This code ran out';
      if (failure.code === 'offline') $('#out p').textContent = WHY.offline + ' Scan the code again in a moment.';
      else $('#out p').textContent = 'Scan the one on your other device now: it makes a new one.';
      return show('out');
    }
  }
  kept = JSON.parse(sessionStorage.getItem(KEPT) ?? 'null');
  if (!kept) return show('out');
  $('#in h1').textContent = kept.title;
  $('#name').textContent = kept.name;
  show('in');
  void renewLinks();
  if ($('.phone')) void renewPhone();
  setInterval(tick, 1000);
}
// A code opened once is Scrawl's: the next press has its own.
for (const each of document.querySelectorAll('[data-open]')) each.addEventListener('click', () => setTimeout(() => kept && renewLinks(), 1000));
addEventListener('pageshow', (event) => event.persisted && kept && void renewLinks());
$('#phone-new')?.addEventListener('click', () => void renewPhone());
// An iPad's browser says it is a Mac's.
if (device === 'Mac' && navigator.maxTouchPoints > 1) location.replace('/install?on=iPad' + location.hash);
else void start();
</script>`;

const step = (title: string, sub: string, action: string) => `<li><span><b>${title}</b><small>${sub}</small></span>${action}</li>`;

/**
 * The page after joining, or after a new password: Scrawl for the device it is open on, which
 * opens signed in with a code from here. On a computer a QR code brings the phone to this page too.
 */
export function installPage(options: { host: string; version: string; url: string; appUrl: string; visitor: Visitor; testFlight?: string | null }): string {
  const { visitor, testFlight = TESTFLIGHT } = options;
  const host = escape(options.host);
  const apple = visitor === 'iPhone' || visitor === 'iPad';
  const signedIn = 'It opens signed in as <span id="name"></span>.';
  const self = `<p class="small">Opened Scrawl yourself? Sign in there with <b>${host}</b>, your email and your password.</p>`;
  const phone = `<div class="phone">
        <svg role="img" aria-label="QR code" shape-rendering="crispEdges"><path/></svg>
        <div><b>Your phone too</b><span>Point its camera at the code. It opens signed in as well.</span><span class="left" role="status"></span><button type="button" id="phone-new" hidden>New code</button></div>
      </div>`;
  let way: string;
  if (visitor === 'Mac' || visitor === 'Windows') {
    const file = { Mac: 'Scrawl.dmg', Windows: 'Scrawl-setup.exe' };
    const other = visitor === 'Mac' ? 'Windows' : 'Mac';
    way = `<p>Now get Scrawl on this ${visitor === 'Mac' ? 'Mac' : 'computer'}. ${signedIn}</p>
      <ol class="steps">
        ${step('Install Scrawl', `For ${visitor}. Also for <a href="${DOWNLOADS}/${file[other]}" rel="noreferrer">${other}</a>`, `<a class="plain" href="${DOWNLOADS}/${file[visitor]}" rel="noreferrer">Download</a>`)}
        ${step('Open it from here', 'No password to type', '<a class="go" data-open="app">Open Scrawl</a>')}
      </ol>
      ${phone}
      ${self}
      <p class="small">Can’t install it? <a class="link" data-open="web">Use it in the browser</a></p>`;
  } else if (apple && testFlight) {
    way = `<p>Now get Scrawl on this ${visitor}. ${signedIn}</p>
      <ol class="steps">
        ${step('Get TestFlight', 'Apple’s app that installs Scrawl', `<a class="plain" href="${TESTFLIGHT_APP}" rel="noreferrer">Get</a>`)}
        ${step('Install Scrawl', 'It opens in TestFlight', `<a class="plain" href="${escape(testFlight)}" rel="noreferrer">Install</a>`)}
        ${step('Open it from here', 'No password to type', '<a class="go" data-open="web">Open</a>')}
      </ol>
      ${self}`;
  } else if (visitor === 'other') {
    way = `<p>Scrawl runs in your browser here. ${signedIn}</p>
      <a class="go big" data-open="web">Open Scrawl</a>
      ${phone}`;
  } else {
    way = `<p>Scrawl opens in your browser, signed in as <span id="name"></span>. From there it goes on your Home Screen.</p>
      <a class="go big" data-open="web">Open Scrawl</a>`;
  }
  const body = `<section id="in" data-server="${escape(options.url)}" data-app="${escape(options.appUrl)}" data-device="${visitor === 'other' ? 'Computer' : visitor}" data-host="${host}" hidden>
      <h1></h1>
      ${way}
    </section>
    <section id="out" hidden>
      <h1>Open your invite link again</h1>
      <p>Sign in there with your account, and this page comes back with Scrawl for this device.</p>
    </section>
    ${STYLE}${INSTALL}`;
  return page(host, options.version, body);
}
