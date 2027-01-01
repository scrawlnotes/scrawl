import { createViewer, sizeText } from '@scrawlnotes/editor';
import { t } from '@scrawlnotes/i18n';
import { useEffect, useRef, useState } from 'react';
import { isPhone } from './device';
import { Dialog } from './dialogs';
import { Icon } from './Icon';
import { type MarkdownFile, setMarkdownWindow } from './markdownFiles';
import { useClosedByNotice } from './sheets';
import { downloadBlob, saveFile } from './storage';

// A Markdown file attached somewhere, read in the app as a note reads (design/calendar-and-menus.html,
// md eki): from a message, a card, a note or Files, on every device. Any other file opens as before.

/** The window, on a phone a page, there once in the app and drawn while a file is open in it. */
export function MarkdownFileWindow() {
  const [file, setFile] = useState<MarkdownFile | null>(null);
  useEffect(() => {
    setMarkdownWindow(setFile);
    return () => setMarkdownWindow(null);
  }, []);
  return file && <Shown file={file} onClose={() => setFile(null)} />;
}

function Shown({ file, onClose }: { file: MarkdownFile; onClose: () => void }) {
  const [got, setGot] = useState<{ blob: Blob; text: string } | 'failed' | null>(null);
  const [tried, setTried] = useState(0);
  const host = useRef<HTMLDivElement>(null);
  useClosedByNotice(onClose);
  useEffect(() => {
    let live = true;
    setGot(null);
    void file
      .read()
      .then(async (blob) => ({ blob, text: await blob.text() }))
      .then(
        (read) => live && setGot(read),
        () => live && setGot('failed'),
      );
    return () => {
      live = false;
    };
  }, [file, tried]);
  const read = got === 'failed' ? null : got;
  const empty = read?.text.trim() === '';
  useEffect(() => {
    if (!read || empty) return;
    const viewer = createViewer({ parent: host.current!, doc: read.text });
    return () => viewer.destroy();
  }, [read, empty]);
  const share = async ({ blob }: { blob: Blob }) => {
    const files = [new File([blob], file.name, { type: 'text/markdown' })];
    try {
      if (navigator.canShare?.({ files })) await navigator.share({ files });
      else downloadBlob(file.name, blob);
    } catch {
      // Shared nowhere: the share sheet was closed.
    }
  };
  const body =
    got === 'failed' ? (
      <div className="md-none">
        {t('files.notOpened')}
        <button type="button" onClick={() => setTried(tried + 1)}>
          {t('sync.retry')}
        </button>
      </div>
    ) : empty ? (
      <div className="md-none">{t('files.emptyFile')}</div>
    ) : (
      <div className="md-body" ref={host} aria-busy={got === null} />
    );
  if (isPhone())
    return (
      <div className="cd-page md-page" role="dialog" aria-label={file.name}>
        <div className="cd-page-head">
          <button type="button" aria-label={t('dialog.back')} onClick={onClose}>
            <Icon name="back" />
          </button>
          <b>{file.name}</b>
          <button type="button" aria-label={t('files.share')} disabled={!read} onClick={() => read && void share(read)}>
            <Icon name="share" />
          </button>
        </div>
        {body}
      </div>
    );
  return (
    <Dialog label={file.name} className="md-file" onClose={onClose}>
      <div className="md-head">
        <Icon name="note" />
        <b title={file.name}>{file.name}</b>
        {file.size !== undefined && <small>{sizeText(file.size)}</small>}
        <button type="button" className="save" disabled={!file.reveal && !read} onClick={() => (file.reveal ? file.reveal() : read && void saveFile(file.name, read.blob, 'md'))}>
          {t(file.reveal ? 'files.reveal' : 'files.download')}
        </button>
        <button type="button" className="x" title={t('dialog.close')} aria-label={t('dialog.close')} onClick={onClose}>
          <Icon name="close" />
        </button>
      </div>
      {body}
    </Dialog>
  );
}
