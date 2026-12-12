// How things move under a finger on a phone, as iOS moves them: how fast the finger went when it let
// go, a finish that starts at that speed, a rubber band past an end, a tap of the Taptic Engine.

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

/** How long something let go of takes to settle where it goes: at most a page's slide (phone.css), at least half of it. */
const SETTLE_MS = 320;
const SETTLE_MIN_MS = 160;
/** The curve it settles on, a page's slide's: it starts at four times its average speed. */
const EASE = 'cubic-bezier(0.2, 0.8, 0.2, 1)';

/**
 * How something let go of goes the `distance` left, at `speed` pixels a millisecond towards where it
 * goes (negative: away from it): on a page's curve, the quicker as the finger was, so that it starts
 * at the finger's speed. A curve of the browser's own: an iPhone runs it apart from the page's work.
 */
export function settle(distance: number, speed: number): { ms: number; easing: string } {
  if (distance < 1) return { ms: 0, easing: EASE };
  const ms = speed > 0 ? Math.max(SETTLE_MIN_MS, Math.min(SETTLE_MS, (4 * distance) / speed)) : SETTLE_MS;
  return { ms: Math.round(ms), easing: EASE };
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
    // Its clicks are the tap's alone: nothing else on the page hears them.
    for (const each of [tapSwitch, input]) each.addEventListener('click', (event) => event.stopPropagation());
    document.body.append(tapSwitch);
  }
  tapSwitch.click();
}
