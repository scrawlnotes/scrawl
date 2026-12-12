import { log } from './log';

// How things move under a finger on a phone, as iOS moves them: how fast the finger went when it let
// go, a spring that carries on at that speed and settles, a rubber band past an end, a tap of the
// Taptic Engine, and how smoothly it went (for Settings › Logs).

/** How far back the finger's speed is read when it lets go; a finger that rested longer has none. */
const SPEED_WINDOW_MS = 80;

/** How fast a finger moves along one axis, from where it was lately: pixels a millisecond. */
export class Speed {
  private points: { at: number; x: number }[] = [];

  add(x: number, at = performance.now()) {
    this.points.push({ at, x });
    while (this.points.length > 2 && at - this.points[0]!.at > SPEED_WINDOW_MS) this.points.shift();
  }

  /** Positive when the finger went the way its numbers grow; nothing when it rested before letting go. */
  read(now = performance.now()): number {
    const last = this.points[this.points.length - 1];
    const first = this.points[0];
    if (!last || !first || last === first || now - last.at > SPEED_WINDOW_MS) return 0;
    return (last.x - first.x) / Math.max(1, last.at - first.at);
  }
}

/** How quickly the spring settles: about a page's slide on iOS. */
const RESPONSE_S = 0.42;
const OMEGA = (2 * Math.PI) / RESPONSE_S;
const supportsLinear = typeof CSS !== 'undefined' && CSS.supports('transition-timing-function', 'linear(0, 1)');

/**
 * A critically damped spring over `distance` pixels, starting at `speed` pixels a millisecond towards
 * its end (negative: away from it), as a CSS easing and how long it lasts. It does not go past its end.
 */
export function spring(distance: number, speed: number): { ms: number; easing: string } {
  if (distance < 1) return { ms: 0, easing: 'linear' };
  const v = Math.max(-OMEGA, Math.min(OMEGA, (speed * 1000) / distance));
  const at = (s: number) => 1 - (1 + (OMEGA - v) * s) * Math.exp(-OMEGA * s);
  let end = 1 / 60;
  while (end < 1 && 1 - at(end) > 0.002) end += 1 / 60;
  const ms = Math.round(end * 1000);
  if (!supportsLinear) return { ms: Math.min(ms, 400), easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' };
  const steps = Math.max(8, Math.round(end * 60));
  const points = Array.from({ length: steps + 1 }, (_, i) => (i === steps ? 1 : Math.round(at((end * i) / steps) * 1000) / 1000));
  return { ms, easing: `linear(${points.join(', ')})` };
}

/** How far something moves when pulled `over` pixels past its end, in a box `size` long: less and less, as iOS's rubber band. */
export const rubber = (over: number, size: number) => (1 - 1 / ((over * 0.55) / size + 1)) * size;

/** A swipe back starts this close to the left edge of a page that has one under it (Phone.tsx). */
export const BACK_EDGE = 24;
/** Whether a touch that starts at `x` is a swipe back's: a row there does not swipe, nor a day. */
export const backFromEdge = (x: number) => x <= BACK_EDGE && document.querySelector('.mb-stage > .mb-page.under') !== null;

/** Whether this device asks for less motion. */
export const stillMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

let tapSwitch: HTMLLabelElement | null = null;
/**
 * A light tap of the phone's Taptic Engine: when a held row lifts, when a swipe crosses where it acts.
 * An iPhone gives a web page none, but taps when a switch is flipped (iOS 18), so a hidden one is.
 */
export function haptic() {
  if (navigator.vibrate) {
    if (navigator.userActivation?.hasBeenActive) navigator.vibrate(10);
    return;
  }
  if (!/iPhone|iPad/.test(navigator.userAgent)) return;
  if (!tapSwitch) {
    tapSwitch = document.createElement('label');
    tapSwitch.setAttribute('aria-hidden', 'true');
    tapSwitch.style.cssText = 'position:fixed;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none;left:-10px;top:0';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.setAttribute('switch', '');
    input.tabIndex = -1;
    tapSwitch.append(input);
    document.body.append(tapSwitch);
  }
  tapSwitch.click();
}

/**
 * Counts the frames while something moves under the finger, and when it ends says in Settings ›
 * Logs how smooth it was: frames a second, frames missed, the longest wait between two.
 * shortcut: a measurement for the iPhone (design/mobile.md), taken out once the moves are smooth there.
 */
export function measureFrames(what: string): () => void {
  const gaps: number[] = [];
  let last = 0;
  let frame = requestAnimationFrame(function tick(now) {
    if (last) gaps.push(now - last);
    last = now;
    frame = requestAnimationFrame(tick);
  });
  return () => {
    cancelAnimationFrame(frame);
    if (gaps.length < 5) return;
    const sorted = [...gaps].sort((a, b) => a - b);
    // A frame's time is the screen's: the quickest gaps, not the usual one, which is slow when most are.
    const usual = sorted[Math.floor(sorted.length / 10)]!;
    const missed = gaps.reduce((sum, gap) => sum + Math.max(0, Math.round(gap / usual) - 1), 0);
    const total = gaps.reduce((sum, gap) => sum + gap, 0);
    log('info', 'Motion', `${what}: ${Math.round((gaps.length * 1000) / total)} fps, ${missed} missed, longest ${Math.round(sorted[sorted.length - 1]!)} ms`);
  };
}
