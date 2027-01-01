import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const handlers = new Map<string, (event: { payload: unknown }) => void>();
vi.mock('@tauri-apps/api/event', () => ({ listen: (name: string, run: (event: { payload: unknown }) => void) => (handlers.set(name, run), Promise.resolve(() => undefined)) }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: () => new Promise(() => undefined) }));
vi.mock('@tauri-apps/api/app', () => ({ getVersion: () => Promise.resolve('0.1.23') }));
vi.mock('./storage', () => ({ isDesktop: true }));

const kept = new Map<string, string>();
vi.stubGlobal('localStorage', { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value) });
const touches = new Map<string, () => void>();
vi.stubGlobal('window', {
  addEventListener: (name: string, run: () => void) => touches.set(name, run),
  removeEventListener: (name: string) => touches.delete(name),
  setInterval: (run: () => void, ms: number) => setInterval(run, ms),
  clearInterval: (id: number) => clearInterval(id),
});

const { askOnce, closeUpdate, downloadUpdate, openUpdate, startDesktopUpdates, useUpdateView } = await import('./desktopUpdate');
// The store's snapshot, read without React.
let view: ReturnType<typeof useUpdateView>;
vi.mock('react', () => ({ useSyncExternalStore: (_: unknown, get: () => unknown) => get() }));
const read = () => (view = useUpdateView());
const shell = (payload: unknown) => handlers.get('update')!({ payload });

describe('the desktop update window', () => {
  beforeAll(() => startDesktopUpdates());

  it('opens from the sidebar too', () => {
    shell({ state: 'available', version: '0.1.24' });
    expect(read()).toMatchObject({ ask: null, found: '0.1.24' });
    openUpdate();
    expect(read().ask).toBe('ask');
    closeUpdate();
    expect(read().ask).toBe(null);
  });

  it('downloads only on Update, and asks to restart when its window was closed', () => {
    void downloadUpdate();
    expect(read().ask).toBe('download');
    closeUpdate();
    shell({ state: 'downloading', version: '0.1.24', percent: 40 });
    expect(read()).toMatchObject({ ask: null, found: '0.1.24' });
    shell({ state: 'ready', version: '0.1.24' });
    expect(read().ask).toBe('ready');
    expect(view.status.state).toBe('ready');
    closeUpdate();
  });

  it('asks nothing of a version downloaded by itself', () => {
    shell({ state: 'downloading', version: '0.1.25', percent: 40 });
    shell({ state: 'ready', version: '0.1.25' });
    expect(read().ask).toBe(null);
  });
});

describe('a version found while the window is open', () => {
  let busy = false;
  beforeEach(() => {
    vi.useFakeTimers();
    kept.clear();
    busy = false;
    const stop = askOnce(() => busy);
    shell({ state: 'available', version: '0.1.26' });
    return () => {
      stop();
      closeUpdate();
      vi.useRealTimers();
    };
  });

  it('is asked about once, and not again after Later', () => {
    vi.advanceTimersByTime(9_000);
    expect(read().ask).toBe(null);
    vi.advanceTimersByTime(2_000);
    expect(read().ask).toBe('ask');
    closeUpdate();
    vi.advanceTimersByTime(60_000);
    expect(read().ask).toBe(null);
    shell({ state: 'available', version: '0.1.27' });
    vi.advanceTimersByTime(1_000);
    expect(read().ask).toBe('ask');
  });

  it('waits while the person types or is busy', () => {
    vi.advanceTimersByTime(8_000);
    touches.get('keydown')!();
    vi.advanceTimersByTime(8_000);
    expect(read().ask).toBe(null);
    busy = true;
    vi.advanceTimersByTime(60_000);
    expect(read().ask).toBe(null);
    busy = false;
    vi.advanceTimersByTime(1_000);
    expect(read().ask).toBe('ask');
  });
});
