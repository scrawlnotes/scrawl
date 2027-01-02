import { completionStatus } from '@codemirror/autocomplete';
import { addCursorBelow, defaultKeymap, history, historyKeymap, indentWithTab, redo, undo } from '@codemirror/commands';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { languages } from '@codemirror/language-data';
import {
  closeSearchPanel,
  highlightSelectionMatches,
  openSearchPanel,
  search,
  searchKeymap,
  searchPanelOpen,
  selectNextOccurrence,
  selectSelectionMatches,
} from '@codemirror/search';
import { EditorState, Transaction } from '@codemirror/state';
import {
  crosshairCursor,
  drawSelection,
  dropCursor,
  EditorView,
  keymap,
  lineNumbers,
  placeholder,
  rectangularSelection,
  runScopeHandlers,
} from '@codemirror/view';
import { t } from '@scrawlnotes/i18n';
import { clipboard, visibleText } from './clipboard';
import { copiesField } from './copies';
import {
  formatKeymap,
  insertDivider,
  pendingFormat,
  pendingFormatting,
  insertTable,
  toggleCodeBlock,
  toggleHeading,
  toggleLinePrefix,
  toggleList,
} from './commands';
import { findPanel } from './find';
import { foundField, markFoundWords } from './found';
import { attachmentChanges, widgetMoves } from './media';
import { linkPaste } from './links';
import { cursorBehavior } from './cursor';
import { wordCount } from './words';
import { keepDividers, literalInput } from './literal';
import { livePreview, type LivePreviewOptions, mediaChanged, readOnlyLinks, setSourceMode, sourceMode } from './livePreview';
import { textSelection } from './selection';
import { type SlashItem, slashMenu } from './slash';
import { enterTable, tableGrid, tableRanges } from './table';
import { CALLOUT_ICONS, setCallout } from './callout';
import { calloutBlocks } from './calloutBlock';
import { scrawlTheme } from './theme';

export { clipboard, copyText, MARKDOWN_TYPE, markdownSlice, visibleText } from './clipboard';
export * from './commands';
export { addCursorBelow, closeSearchPanel, openSearchPanel, redo, searchPanelOpen, selectNextOccurrence, selectSelectionMatches, undo };
export { createEnvEditor, type EnvEditor } from './env';
export { createRulesEditor, type RulesEditor, type RulesProblem } from './rules';
export { literalPattern } from './find';
export { showFound } from './found';
export { exportHtml, fontRuns, type OutFile, type OutFiles, PDF_WIDTH, pdfContent, type PdfFonts, type PdfNode, titled } from './export';
export { highlightCodeBlocks, messageHtml } from './message';
export { addCopy, type Copy, copyFollows, copyPosition, copyProgress, dropCopy, progressText, showCopy } from './copies';
export { linkAddress, linkText, pastedLink, pastedUrl } from './links';
export { cursorBehavior, restingPosition } from './cursor';
export { wordCount } from './words';
export { type Heading, headingsOf } from './headings';
export { attachmentChanges, attachmentsIn, type ItemAbout, type ItemAction, sizeText } from './media';
export { buildDecorations, type LinkTap, livePreview, type LivePreviewOptions, setSourceMode, sourceMode } from './livePreview';
export { literalInput, positionsToEscape } from './literal';
export { textSelection } from './selection';
export { cellMarkdown, parseTable, serializeTable, tableGrid } from './table';
export { CALLOUT_ICONS, CALLOUT_TYPES, type CalloutType, calloutAt, changeCallout, findCallouts, removeCallout, setCallout } from './callout';
export { calloutActions, calloutBlocks } from './calloutBlock';
export { scrawlTheme } from './theme';
export type { EditorState, TransactionSpec } from '@codemirror/state';

/** Marks a change that undo passes over: one the app made to follow something else, as a file renamed. */
export const outsideHistory = Transaction.addToHistory.of(false);

/** Enter as the keyboard's own in an editor: a new line, a list going on, a callout or a quote left. */
export const enterInEditor = (view: EditorView): boolean => runScopeHandlers(view, new KeyboardEvent('keydown', { key: 'Enter' }), 'editor');

/** Whether a list the editor opened, as the `/` menu, takes Enter now. */
export const editorTakesEnter = (view: EditorView): boolean => completionStatus(view.state) === 'active';

/** Counts are of the text as it reads on screen: hidden Markdown syntax is not counted. */
export interface EditorStats {
  line: number;
  col: number;
  /** Characters in the note. */
  chars: number;
  /** Words in the note. */
  words: number;
  /** Characters in the selection, summed over all cursors. */
  selectedChars: number;
  /** Words in the selection, summed over all cursors. */
  selectedWords: number;
  /** Lines the main selection spans. */
  selectedLines: number;
  cursors: number;
}

export interface ScrawlEditorOptions extends LivePreviewOptions {
  parent: HTMLElement;
  doc?: string;
  onChange?: (doc: string) => void;
  onStats?: (stats: EditorStats) => void;
  /**
   * Files were pasted, dropped or picked to go in the note at `at`. The host copies them, shows
   * them meanwhile with `addCopy`, and puts them in the note when they are there.
   */
  addFiles?: (files: File[], at: number) => void;
  /** Files copied in the system that a paste did not carry: a computer's app reads them from its clipboard. */
  pastedFiles?: () => Promise<File[]>;
  /** A paste that carried nothing the note takes, no text and no file: a file copied in a folder, in a browser. */
  onEmptyPaste?: () => void;
  /** Starts recording from the microphone, for the `/` menu. */
  record?: () => void;
  /** The note stopped linking to some attached files, or started linking to them, as an edit or undo did. */
  onAttachments?: (removed: string[], added: string[]) => void;
  /** What an empty note shows until something is written in it. */
  placeholder?: (view: EditorView) => HTMLElement;
  /** False for no `/` menu: a chat message, whose headings, tables and callouts its conversation does not show. */
  slash?: boolean;
}

export type { EditorView };

/** How far the cursor is kept from the keyboard, and from the top of what scrolls. */
const CURSOR_MARGIN = 56;

/**
 * Brings the cursor of the editor `dom` is in into what is in sight, a little away from the edge:
 * on a phone, after the keyboard came up over it. False when `dom` is in no editor.
 */
export function revealCursor(dom: Element): boolean {
  const editor = dom.closest<HTMLElement>('.cm-editor');
  const view = editor && EditorView.findFromDOM(editor);
  if (!view) return false;
  view.dispatch({ effects: EditorView.scrollIntoView(view.state.selection.main.head, { y: 'nearest', yMargin: CURSOR_MARGIN }) });
  return true;
}

// On an iPhone the keyboard starts in lower case when an empty editor is focused by a tap or from
// code, or emptied by the app while in use: it decides only as a field takes it, and a field does
// start on a capital. So a hidden field takes the keyboard and hands it back to the editor.
const touchViews = new WeakSet<EditorView>();
const handing = new WeakSet<EditorView>();
/** Editors a finger is held on, or was last held on and not tapped, by when it came down. */
const heldSince = new WeakMap<EditorView, number>();
/** A finger down for this long holds; it does not tap. */
const HOLD_MS = 400;

function handKeyboard(view: EditorView) {
  // Once: a tap that the editor and what holds it both answer hands it over one time.
  if (handing.has(view)) return;
  handing.add(view);
  const field = document.createElement('input');
  field.setAttribute('aria-hidden', 'true');
  field.tabIndex = -1;
  // The keyboard as the editor has it, so that it changes nothing on its way over the field.
  field.autocomplete = 'off';
  field.setAttribute('autocapitalize', 'sentences');
  field.setAttribute('autocorrect', 'on');
  // At the editor's first line, not the page's top: an iPhone moves the page to what takes the keyboard,
  // and Chat's box at the foot had it go up and back, opened and sent from. 16 px, so that the phone does not zoom in on it.
  Object.assign(field.style, { position: 'absolute', top: '0', left: '0', width: '1px', height: '1px', padding: '0', border: '0', opacity: '0', fontSize: '16px' });
  // Inside the editor, so that what holds it does not take the moment for the editor's focus going.
  view.dom.append(field);
  field.focus({ preventScroll: true });
  // At once: handed back a moment later, an iPhone offers no Paste the first time the editor is held.
  view.focus();
  field.remove();
  handing.delete(view);
}

/** Where the page was last pressed. */
let pressed = { x: 0, y: 0 };
globalThis.addEventListener?.('pointerdown', (event) => (pressed = { x: (event as PointerEvent).clientX, y: (event as PointerEvent).clientY }), true);

/**
 * The device's own picker for files; `picked` gets what was chosen. The field stays in the page,
 * unseen, while the picker is open: an iPhone does not tell a field that is in no page what was picked,
 * and opens its menu where the field is: where the page was pressed.
 */
export function pickFiles({ accept = '', many = false, camera = false }: { accept?: string; many?: boolean; camera?: boolean }, picked: (files: File[]) => void) {
  const input = document.createElement('input');
  input.type = 'file';
  input.multiple = many;
  if (accept) input.accept = accept;
  if (camera) input.setAttribute('capture', 'environment');
  input.setAttribute('aria-hidden', 'true');
  input.tabIndex = -1;
  Object.assign(input.style, { position: 'fixed', top: `${pressed.y}px`, left: `${pressed.x}px`, width: '1px', height: '1px', opacity: '0', pointerEvents: 'none' });
  document.body.append(input);
  input.addEventListener('change', () => {
    const files = [...(input.files ?? [])];
    input.remove();
    if (files.length > 0) picked(files);
  });
  input.addEventListener('cancel', () => input.remove());
  input.click();
}

/**
 * Focuses an editor; a phone's empty one with the keyboard on a capital. `tapped`: from a tap elsewhere, as
 * on Reply, which brings the keyboard up: room is made for it first, as for a tap in the editor.
 */
export function focusOnCapital(view: EditorView, tapped = false) {
  if (tapped && touchViews.has(view) && !keyboardUp()) makeRoom(view, view.state.selection.main.head);
  if (touchViews.has(view) && view.state.doc.length === 0) handKeyboard(view);
  else view.focus();
}

// shortcut: a page first seen at a width with the keyboard up, as a phone turned while writing, counts as whole
// until the keyboard goes; worth more only if someone turns a phone while writing.
const tallest = new Map<number, number>();

/** The page's height with no keyboard up. From iOS 27.3 on the page itself ends on the keyboard, so it is the tallest seen at this width. */
export function pageHeight(): number {
  const { clientWidth, clientHeight } = document.documentElement;
  const height = Math.max(tallest.get(clientWidth) ?? 0, clientHeight);
  tallest.set(clientWidth, height);
  return height;
}

/** Whether a page that shows `height` has a phone's keyboard under it: it takes at least this much. */
export const keyboardOver = (height: number) => pageHeight() - height > 120;

const keyboardUp = () => window.visualViewport !== null && keyboardOver(window.visualViewport.height);

// shortcut: half the screen stands for the keyboard, a little more than one held upright takes; on its
// side it takes more, and revealCursor brings the cursor the rest of the way once the keyboard is up.
const KEYBOARD_SHARE = 0.5;

/** The nearest box around `dom`, or `dom` itself, that scrolls up and down. */
const scrollerOf = (dom: Element): Element | null => {
  for (let at: Element | null = dom; at; at = at.parentElement) {
    if (at.scrollHeight > at.clientHeight && /auto|scroll/.test(getComputedStyle(at).overflowY)) return at;
  }
  return null;
};

/** The event a phone's editor sends when tapped where the keyboard will be, before it comes: the app makes room for it (apps/web's sheets.tsx). */
export const KEYBOARD_COMING = 'scrawl-keyboard-coming';

/**
 * Brings the line at `pos`, the one tapped, over where the keyboard will be: scrolled up, or, with
 * nothing to scroll, as in Chat's box at the foot of the page, by the app ending on the keyboard already.
 */
function makeRoom(view: EditorView, pos: number) {
  const over = pageHeight() * (1 - KEYBOARD_SHARE);
  const under = (view.coordsAtPos(pos)?.bottom ?? 0) + CURSOR_MARGIN - over;
  if (under <= 0) return;
  const scroller = scrollerOf(view.scrollDOM);
  const before = scroller?.scrollTop ?? 0;
  // A box all of which the keyboard will cover, as Chat's with many lines in it, brings nothing up by scrolling.
  if (scroller && scroller.getBoundingClientRect().top < over) scroller.scrollBy(0, under);
  if ((scroller?.scrollTop ?? 0) - before < under - 1) view.dom.dispatchEvent(new Event(KEYBOARD_COMING, { bubbles: true }));
}

/**
 * A tap in a phone's editor that brings the keyboard up: the cursor goes where it was tapped, and that
 * line over where the keyboard will be, before the keyboard comes. Left to itself an iPhone pushes the
 * whole page up to show the cursor, and the app, made smaller a moment later, brings it back down.
 */
function tapToWrite(view: EditorView, event: MouseEvent) {
  const pos = view.posAtCoords({ x: event.clientX, y: event.clientY }, false);
  view.dispatch({ selection: { anchor: pos }, userEvent: 'select.pointer' });
  makeRoom(view, pos);
  // The editor's own focus scrolls nothing into sight.
  view.focus();
}

/**
 * A phone's editor gets the keyboard on a capital whenever it is empty and comes into use: tapped,
 * focused from anywhere in the app (a photo added, a picker closed, Reply), or emptied by the app.
 */
const capitalsOnTouch = [
  EditorView.domEventHandlers({
    touchstart(_event, view) {
      heldSince.set(view, Date.now());
      return false;
    },
    touchend(_event, view) {
      if (Date.now() - (heldSince.get(view) ?? 0) < HOLD_MS) heldSince.delete(view);
      return false;
    },
    mousedown(event, view) {
      // Tapped while it kept the focus with the keyboard down, as after a photo picker or a sheet (an
      // iPhone does not take the focus to a button tapped): handed over all the same. With the
      // keyboard up a tap is the editor's own, so that a tap on the cursor still offers Paste.
      if (view.hasFocus && (view.state.doc.length > 0 || keyboardUp())) return false;
      event.preventDefault();
      if (view.state.doc.length > 0) tapToWrite(view, event);
      else {
        makeRoom(view, 0);
        handKeyboard(view);
      }
      return true;
    },
    // Focused from code, whatever called it; the editor's own focus as the field hands it back is let be.
    // So is one the phone gives as the box is held for Paste: the focus gone for a moment takes that menu away.
    focus(_event, view) {
      if (heldSince.delete(view)) return false;
      if (view.state.doc.length === 0) handKeyboard(view);
      return false;
    },
  }),
  EditorView.updateListener.of((update) => {
    const emptied = update.docChanged && update.state.doc.length === 0 && update.startState.doc.length > 0;
    if (emptied && update.view.hasFocus && !update.transactions.some((tr) => tr.isUserEvent('input') || tr.isUserEvent('delete'))) handKeyboard(update.view);
  }),
];

/** Where a note was scrolled to in the editor. */
/** Where a note was scrolled to in the editor: the line at its top, and how far into it. */
export type ScrollPlace = ReturnType<EditorView['scrollSnapshot']>;

export interface ScrawlEditor {
  view: EditorView;
  /** A fresh editing state for a note. Each open tab keeps its own, with its undo history. */
  createState(doc: string): EditorState;
  /**
   * Shows another note in the editor, scrolled to `place` when it was open before, else at its
   * top. The current state is `view.state`.
   */
  setState(state: EditorState, place?: ScrollPlace): void;
  /** Where the note shown is scrolled to, for `setState` to come back to. */
  scrollPlace(): ScrollPlace;
  /** Shows the note as plain Markdown instead of the formatted preview. */
  setSourceMode(on: boolean): void;
  /** Draws the note's images, files and recordings anew, after files of it came back. */
  refreshMedia(): void;
  destroy(): void;
}

/** The icons of the `/` menu on a touch screen. */
const SLASH_ICONS = {
  list: '<path d="M10 6.5h10M10 12h10M10 17.5h10"/><circle cx="5" cy="6.5" r="1.3" fill="currentColor" stroke="none"/><circle cx="5" cy="12" r="1.3" fill="currentColor" stroke="none"/><circle cx="5" cy="17.5" r="1.3" fill="currentColor" stroke="none"/>',
  ordered: '<path d="M10.5 6.5h9.5M10.5 12h9.5M10.5 17.5h9.5"/><path d="M4.4 5.2 5.6 4.4v4.2"/><path d="M4.2 10.9c.3-.6 2.1-.8 2.1.4 0 .9-2.1 1.7-2.1 2.9h2.3"/><path d="M4.3 16h2l-1 1.3c.7 0 1.2.4 1.2 1s-.6 1.2-1.3 1.2c-.4 0-.8-.2-1-.4"/>',
  quote: '<path d="M5.5 5v14"/><path d="M10 8h9M10 12h9M10 16h6"/>',
  callout: CALLOUT_ICONS.callout,
  codeBlock: '<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><path d="M9.5 9.5L7 12l2.5 2.5M14.5 9.5L17 12l-2.5 2.5"/>',
  table: '<rect x="3.5" y="5" width="17" height="14" rx="1.5"/><path d="M3.5 10h17M3.5 14.5h17M9.5 5v14M15 5v14"/>',
  divider: '<path d="M4 12h16"/>',
  audio: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/>',
  image: '<rect x="4" y="5" width="16" height="14" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M5 17l4.5-4.5 3 3 2.5-2.5L20 18"/>',
};

function statsOf(state: EditorState, chars: number, words: number): EditorStats {
  const main = state.selection.main;
  const line = state.doc.lineAt(main.head);
  const selected = state.selection.ranges.filter((r) => !r.empty).map((r) => visibleText(state, r.from, r.to));
  return {
    line: line.number,
    col: visibleText(state, line.from, main.head).length + 1,
    chars,
    words,
    selectedChars: selected.reduce((sum, text) => sum + text.length, 0),
    selectedWords: selected.reduce((sum, text) => sum + wordCount(text), 0),
    selectedLines: state.doc.lineAt(main.to).number - state.doc.lineAt(main.from).number + 1,
    cursors: state.selection.ranges.length,
  };
}

/** Pasted and dropped files go to `addFiles`, with where they land. */
function fileInput(addFiles: (files: File[], at: number) => void, pastedFiles?: () => Promise<File[]>, onEmptyPaste?: () => void) {
  return EditorView.domEventHandlers({
    paste(event, view) {
      const data = event.clipboardData;
      const at = view.state.selection.main.head;
      // Files as the page is given them, or as items where only those carry them.
      let files = [...(data?.files ?? [])];
      if (!files.length) files = [...(data?.items ?? [])].filter((item) => item.kind === 'file').map((item) => item.getAsFile()).filter((file): file is File => file !== null);
      if (files.length) {
        event.preventDefault();
        addFiles(files, at);
        return true;
      }
      // With no text either, it may be files copied in a folder, which the page is not given: the
      // computer's app reads them from the clipboard; else the person is told how to bring one in.
      if (data && (data.getData('text/plain') || data.getData('text/html'))) return false;
      event.preventDefault();
      if (!pastedFiles) onEmptyPaste?.();
      else
        void pastedFiles().then(
          (found) => (found.length ? addFiles(found, at) : onEmptyPaste?.()),
          () => onEmptyPaste?.(),
        );
      return true;
    },
    drop(event, view) {
      const files = [...(event.dataTransfer?.files ?? [])];
      if (!files.length) return false;
      event.preventDefault();
      addFiles(files, view.posAtCoords({ x: event.clientX, y: event.clientY }) ?? view.state.selection.main.head);
      return true;
    },
  });
}

// Pasted addresses are made into links by `linkPaste`, which writes the syntax so that it is not
// escaped as typed text; the language's own version of that is left out.
const markdownSupport = markdown({ base: markdownLanguage, codeLanguages: languages, pasteURLAsLink: false });

export interface ScrawlViewer {
  view: EditorView;
  /** Shows another text, from the top. */
  show(doc: string): void;
  /** Marks words found in it, where they are; none takes the marks away. */
  mark(spans: [number, number][]): void;
  destroy(): void;
}

/** A note as it reads in the editor, without editing: for looking at an earlier version, or on a quick note's card. */
export function createViewer(options: LivePreviewOptions & { parent: HTMLElement; doc?: string }): ScrawlViewer {
  const extensions = [
    EditorState.readOnly.of(true),
    EditorView.editable.of(false),
    EditorView.lineWrapping,
    markdownSupport,
    livePreview(options),
    readOnlyLinks(options),
    tableGrid,
    calloutBlocks(),
    foundField,
    scrawlTheme,
  ];
  const view = new EditorView({ parent: options.parent, state: EditorState.create({ doc: options.doc ?? '', extensions }) });
  return {
    view,
    show(doc) {
      view.setState(EditorState.create({ doc, extensions }));
      view.scrollDOM.scrollTop = 0;
    },
    mark: (spans) => markFoundWords(view, spans),
    destroy: () => view.destroy(),
  };
}

/** Inserts a table and starts typing in its first cell. */
export const addTable = (view: EditorView): boolean => {
  insertTable(view);
  const end = view.state.selection.main.head;
  const table = tableRanges(view.state).find((t) => t.to === end);
  if (table) enterTable(view, table.from);
  return true;
};

export function createEditor(options: ScrawlEditorOptions): ScrawlEditor {
  // The note's length is recounted only when its text or view mode changes, and debounced during
  // active typing so long notes never walk the entire syntax tree synchronously on every keystroke.
  let counted: { doc: unknown; source: boolean; chars: number; words: number } | null = null;
  let countTimer = 0;
  const recount = (state: EditorState) => {
    const source = state.field(sourceMode);
    if (counted?.doc !== state.doc || counted.source !== source) {
      const text = visibleText(state, 0, state.doc.length);
      counted = { doc: state.doc, source, chars: text.length, words: wordCount(text) };
    }
    return counted;
  };
  const stats = (state: EditorState, deferCount = false) => {
    if (options.touch) {
      // Touch UI hides the desktop status bar; skip full-document visibleText/wordCount walks.
      const main = state.selection.main;
      const line = state.doc.lineAt(main.head);
      return { line: line.number, col: main.head - line.from + 1, chars: 0, words: 0, selectedChars: 0, selectedWords: 0, selectedLines: 1, cursors: state.selection.ranges.length };
    }
    const source = state.field(sourceMode);
    if (deferCount && counted && counted.source === source && counted.doc !== state.doc) {
      window.clearTimeout(countTimer);
      countTimer = window.setTimeout(() => {
        countTimer = 0;
        options.onStats?.(stats(view.state, false));
      }, 250);
      return statsOf(state, counted.chars, counted.words);
    }
    const fresh = recount(state);
    return statsOf(state, fresh.chars, fresh.words);
  };
  const addFiles = options.addFiles;
  const record = options.record;
  const slashItems: SlashItem[] = [
    { label: t('slash.heading1'), icon: 'H1', run: toggleHeading(1) },
    { label: t('slash.heading2'), icon: 'H2', run: toggleHeading(2) },
    { label: t('slash.heading3'), icon: 'H3', run: toggleHeading(3) },
    { label: t('slash.list'), icon: SLASH_ICONS.list, run: toggleList('bullet') },
    { label: t('slash.ordered'), icon: SLASH_ICONS.ordered, run: toggleList('ordered') },
    { label: t('slash.quote'), icon: SLASH_ICONS.quote, run: toggleLinePrefix('quote') },
    { label: t('slash.callout'), icon: SLASH_ICONS.callout, run: setCallout('note') },
    { label: t('slash.codeBlock'), icon: SLASH_ICONS.codeBlock, run: toggleCodeBlock },
    { label: t('slash.table'), icon: SLASH_ICONS.table, run: addTable },
    { label: t('slash.divider'), icon: SLASH_ICONS.divider, run: insertDivider },
  ];
  if (record) slashItems.push({ label: t('slash.recording'), detail: t('slash.fromMicrophone'), icon: SLASH_ICONS.audio, run: () => record() });
  if (addFiles) {
    slashItems.push({
      label: t('slash.image'),
      detail: t('slash.fromFile'),
      icon: SLASH_ICONS.image,
      run(view) {
        pickFiles({ accept: 'image/*' }, ([file]) => {
          addFiles([file!], view.state.selection.main.head);
          view.focus();
        });
      },
    });
  }

  const createState = (doc: string) =>
    EditorState.create({
      doc,
      extensions: [
        lineNumbers(),
        history(),
        drawSelection(),
        textSelection,
        dropCursor(),
        EditorState.allowMultipleSelections.of(true),
        rectangularSelection(),
        crosshairCursor(),
        highlightSelectionMatches(),
        search({ top: false, createPanel: findPanel }),
        EditorView.lineWrapping,
        markdownSupport,
        livePreview(options),
        tableGrid,
        calloutBlocks(options),
        options.placeholder ? placeholder(options.placeholder) : [],
        // On a phone the keyboard starts a sentence with a capital, after a full stop and on a new
        // line, as a notes app's does, and suggests words, which come only with the phone's own
        // autocorrect setting; the editor's own defaults turn both off.
        options.touch ? [EditorView.contentAttributes.of({ autocapitalize: 'sentences', autocorrect: 'on' }), capitalsOnTouch] : [],
        options.slash === false ? [] : slashMenu(slashItems, options.touch),
        cursorBehavior,
        pendingFormatting,
        clipboard,
        linkPaste(),
        keepDividers,
        // Before `fileInput`: a dragged image comes with a file, which here is moved, not copied.
        widgetMoves,
        addFiles ? fileInput(addFiles, options.pastedFiles, options.onEmptyPaste) : [],
        copiesField,
        foundField,
        scrawlTheme,
        keymap.of([...formatKeymap, ...searchKeymap, ...historyKeymap, ...defaultKeymap, indentWithTab]),
        EditorView.updateListener.of((update) => {
          // `view.state`, not `update.state`: another listener may have changed the note again from
          // inside this update, and the text to save is the newest one.
          if (update.docChanged) options.onChange?.(update.view.state.doc.toString());
          if (update.docChanged && options.onAttachments) {
            const removed = new Set<string>();
            const added = new Set<string>();
            for (const tr of update.transactions) {
              const change = attachmentChanges(tr);
              // A link taken away and put back within one update is neither.
              for (const src of change.removed) if (!added.delete(src)) removed.add(src);
              for (const src of change.added) if (!removed.delete(src)) added.add(src);
            }
            if (removed.size || added.size) options.onAttachments([...removed], [...added]);
          }
          const modeChanged = update.startState.field(sourceMode) !== update.state.field(sourceMode);
          // Bold pressed before writing lights its button with nothing typed yet.
          const pendingChanged = update.startState.field(pendingFormat) !== update.state.field(pendingFormat);
          if (update.docChanged || update.selectionSet || modeChanged || pendingChanged) {
            options.onStats?.(stats(update.view.state, update.docChanged && !modeChanged));
          }
        }),
        // Last on purpose: it changes the note again from inside an update. Any listener after it
        // would then be called with the older text after the newer one, and save the older.
        literalInput(),
      ],
    });
  const view = new EditorView({ parent: options.parent, state: createState(options.doc ?? '') });
  if (options.touch) touchViews.add(view);
  options.onStats?.(stats(view.state));

  return {
    view,
    createState,
    setState(state, place) {
      window.clearTimeout(countTimer);
      countTimer = 0;
      view.setState(state);
      // The editor keeps where it was scrolled to; another note starts at its top, or where it was left.
      if (place) view.dispatch({ effects: place });
      else view.scrollDOM.scrollTop = 0;
      options.onStats?.(stats(state));
    },
    scrollPlace: () => view.scrollSnapshot(),
    setSourceMode: (on) => view.dispatch({ effects: setSourceMode.of(on) }),
    refreshMedia: () => view.dispatch({ effects: mediaChanged.of(null) }),
    destroy: () => {
      window.clearTimeout(countTimer);
      view.destroy();
    },
  };
}
