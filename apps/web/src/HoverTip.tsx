import { type ReactNode, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { pageBox, pageWindow } from './device';

/** How long the pointer rests on something before its tip shows. */
const TIP_MS = 500;
/** How wide a tip may be before it goes on to another line. */
const ROOM = 420;

/** Whether a label is cut short, its end hidden behind an ellipsis. */
export const cutShort = (label: Element | null) => !!label && label.scrollWidth > label.clientWidth;

interface TipData {
  lines: string[];
  left: number;
  top: number;
}

class TipStore {
  value: TipData | null = null;
  private listeners = new Set<() => void>();
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  read = () => this.value;
  set(next: TipData | null) {
    if (this.value === next) return;
    this.value = next;
    for (const listener of this.listeners) listener();
  }
}

function TipOverlay({ store }: { store: TipStore }) {
  const tip = useSyncExternalStore(store.subscribe, store.read);
  if (!tip) return null;
  return createPortal(
    // A long name goes on to another line.
    <div className="hover-tip" role="tooltip" style={{ left: tip.left, top: tip.top, maxWidth: ROOM }}>
      {tip.lines.map((line, i) => (
        <div key={i} className={i > 0 ? 'where' : undefined}>
          {line}
        </div>
      ))}
    </div>,
    document.body,
  );
}

/**
 * A tip under something once the pointer rests on it: a name in full where it is cut short, and
 * where it is, on a second line. Shown by `show`, gone with `hide`; `tip` is drawn anywhere.
 * State lives inside `<TipOverlay>` so hovering never re-renders the caller (`App` or `Sidebar`).
 */
export function useHoverTip() {
  const [store] = useState(() => new TipStore());
  const timer = useRef(0);
  const show = (under: Element, lines: (string | null)[], from: Element = under) => {
    const shown = lines.filter((line): line is string => !!line);
    window.clearTimeout(timer.current);
    if (!shown.length) return store.set(null);
    const box = pageBox(under);
    // Under the name it tells, or further left near the window's edge, so that it has room.
    const left = Math.max(8, Math.min(pageBox(from).left, pageWindow().width - ROOM - 12));
    timer.current = window.setTimeout(() => store.set({ lines: shown, left, top: box.bottom + 4 }), TIP_MS);
  };
  const hide = () => {
    window.clearTimeout(timer.current);
    store.set(null);
  };
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const node: ReactNode = <TipOverlay store={store} />;
  return { show, hide, tip: node };
}
