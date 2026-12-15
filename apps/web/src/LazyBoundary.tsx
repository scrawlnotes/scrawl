import { t } from '@scrawlnotes/i18n';
import { Component, type ReactNode, Suspense } from 'react';

const CHUNK_ERROR =
  /failed to fetch dynamically imported module|importing a module script failed|error loading dynamically imported module|unable to preload css|loading chunk|chunkloaderror|expected a javascript.*module|strict mime type/i;

/** Whether an error came from a missing or stale lazy chunk (e.g. SPA HTML fallback after a deploy). */
export function isChunkError(error: unknown): boolean {
  const message = error instanceof Error ? `${error.name}: ${error.message}` : String(error ?? '');
  return CHUNK_ERROR.test(message);
}

const listeners = new Set<() => void>();
let reloadHandler: () => void = () => window.location.reload();
let listenerInstalled = false;

/** Subscribes to chunk/module load failures so App can show a non-destructive Reload notice. */
export function subscribeChunkError(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Registers the app-level reload handler (flushes unsaved edits before activating a waiting SW or reloading). */
export function registerChunkReload(handler: () => void): () => void {
  reloadHandler = handler;
  return () => {
    if (reloadHandler === handler) reloadHandler = () => window.location.reload();
  };
}

/** Runs the registered reload handler (called from inline fallback Reload buttons). */
export function triggerChunkReload(): void {
  reloadHandler();
}

/** Reports a failed dynamic import / preload to show the non-destructive "New version ready — Reload" notice. */
export function reportChunkError(): void {
  for (const listener of listeners) listener();
}

/**
 * Reports Vite preload failures (e.g. stale CSS/JS after a web deploy) without auto-reloading over
 * open forms. Intentionally does NOT call `event.preventDefault()`, because Vite's `__vitePreload`
 * resolves `import()` to `undefined` when prevented, turning the chunk error into an unrecognized
 * property-read crash instead of propagating the real error to `LazyBoundary`.
 */
export function installChunkErrorListener(): void {
  if (listenerInstalled || typeof window === 'undefined') return;
  listenerInstalled = true;
  window.addEventListener('vite:preloadError', () => {
    reportChunkError();
  });
}

interface LazyBoundaryProps {
  /** Called when a lazy dialog chunk fails to load so the modal closes cleanly without blanking the app. */
  onClose?: () => void;
  /** Render an inline reload prompt inside a page/tab slot instead of closing. */
  inline?: boolean;
  children: ReactNode;
}

interface LazyBoundaryState {
  chunkFailed: boolean;
  fatal: unknown;
}

/**
 * Wraps `React.lazy` screens so a missing/stale chunk never blanks the screen or auto-reloads
 * over unsaved edits: shows a non-destructive Reload notice (and inline Reload button when embedded).
 */
export class LazyBoundary extends Component<LazyBoundaryProps, LazyBoundaryState> {
  override state: LazyBoundaryState = { chunkFailed: false, fatal: null };

  static getDerivedStateFromError(error: unknown): LazyBoundaryState {
    return isChunkError(error) ? { chunkFailed: true, fatal: null } : { chunkFailed: false, fatal: error };
  }

  override componentDidCatch(error: unknown) {
    if (!isChunkError(error)) return;
    reportChunkError();
    if (this.props.onClose) {
      queueMicrotask(() => this.props.onClose?.());
    }
  }

  override render() {
    if (this.state.fatal !== null) throw this.state.fatal;
    if (this.state.chunkFailed) {
      if (!this.props.inline) return null;
      return (
        <div className="lazy-reload" role="alert">
          <strong>{t('status.updateReady')}</strong>
          <p>{t('status.updateMessage')}</p>
          <button type="button" className="primary" onClick={triggerChunkReload}>
            {t('status.reload')}
          </button>
        </div>
      );
    }
    return <Suspense fallback={null}>{this.props.children}</Suspense>;
  }
}
