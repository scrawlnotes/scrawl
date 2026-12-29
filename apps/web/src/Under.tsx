import { type Board, canGoUnder, type Card, cardsUnder, columnOf, columnStatus, isFinished, keyOf, parentOf, underProgress } from '@scrawlnotes/core';
import { t } from '@scrawlnotes/i18n';
import { Fragment, type KeyboardEvent, useEffect, useRef, useState } from 'react';
import { isPhone } from './device';
import { Dialog, type MenuItem } from './dialogs';
import { Icon } from './Icon';
import { Sheet, SheetClose } from './sheets';
import { StatusIcon } from './StatusIcon';

// Cards under a card (design/cards-under.html), apart from the list in the card itself: whose a
// card is, on its face and over its title, and the window that puts one under another.

/** What is done with cards under cards, on the board at the path given. */
export interface UnderActions {
  /** Turns subtasks of a card into cards under it, saying so with Undo. */
  turn: (board: string, id: string, steps: string[]) => void;
  /** Puts a line under a card before another of it, or last. */
  move: (board: string, id: string, row: string, before: string | null) => void;
  /** Asks which card this one goes under; with `put`, which card goes under this one. */
  ask: (board: string, id: string, put?: boolean) => void;
  /** Takes a card out from under the one it is under. */
  takeOut: (board: string, id: string) => void;
  /** Shows only the cards under one, on its board. */
  showOnly: (board: string, id: string) => void;
}

/** Whose a card is, faint beside its key or its title: the name of the big one it is under. */
export function ParentMark({ board, card }: { board: Board; card: Card }) {
  const parent = parentOf(board, card);
  if (!parent) return null;
  return (
    <span className="under-of" title={`${keyOf(board, parent)} ${parent.title}`}>
      <Icon name="parent" />
      <span>{parent.title}</span>
    </span>
  );
}

/** Over a card's title: the big one it is under, how much of that is done; a click opens it. */
export function ParentLine({ board, card, onOpen }: { board: Board; card: Card; onOpen: (id: string) => void }) {
  const parent = parentOf(board, card);
  if (!parent) return null;
  return (
    <button type="button" className="cp-parent" title={t('under.open', { key: keyOf(board, parent) })} onClick={() => onOpen(parent.id)}>
      <Icon name="parent" />
      <span className="key">{keyOf(board, parent)}</span>
      <span className="nm">{parent.title}</span>
      <small>{t('subtasks.progress', underProgress(board, parent))}</small>
    </button>
  );
}

/** What a card's menu has of this: putting it under another, taking it out, and for a big one showing only its cards. */
export function underItems(path: string, board: Board, card: Card, actions: UnderActions): MenuItem[] {
  // A deal's window has blocks of its own in the place of its subtasks.
  if (board.blocks?.length) return [];
  if (cardsUnder(board, card.id).length > 0) return [{ label: t('under.showOnly'), icon: 'filter', run: () => actions.showOnly(path, card.id) }];
  const parent = parentOf(board, card);
  return [
    { label: t('under.moveMenu'), icon: 'under', run: () => actions.ask(path, card.id) },
    ...(parent ? [{ label: t('under.takeOut', { key: keyOf(board, parent) }), icon: 'takeOut' as const, run: () => actions.takeOut(path, card.id) }] : []),
  ];
}

/** The most cards the window lists; typing finds the rest. */
const MOST = 100;

/**
 * Picks the card one goes under, those that have cards under them first; or with `put` the card
 * that goes under this one. Typing narrows them by key or title. A window on a computer, a sheet
 * on a phone.
 */
export function UnderDialog({ board, card, put = false, onPick, onClose }: { board: Board; card: Card; put?: boolean; onPick: (id: string) => void; onClose: () => void }) {
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const typed = query.trim().toLowerCase();
  const can = (each: Card) => (put ? canGoUnder(board, each, card) && parentOf(board, each)?.id !== card.id : canGoUnder(board, card, each) && parentOf(board, card)?.id !== each.id);
  const found = board.cards
    .filter((each) => can(each) && `${keyOf(board, each)} ${each.title}`.toLowerCase().includes(typed))
    // The open ones first, the newest first among each.
    .sort((a, b) => Number(isFinished(board, a)) - Number(isFinished(board, b)) || b.key - a.key);
  const isBig = (each: Card) => !put && cardsUnder(board, each.id).length > 0;
  const big = found.filter(isBig);
  const shown = [...big, ...found.filter((each) => !isBig(each))].slice(0, MOST);
  const selected = shown[Math.min(index, shown.length - 1)];
  const title = t(put ? 'under.putTitle' : 'under.moveTitle', { key: keyOf(board, card) });
  const heading = (i: number) => (big.length === 0 ? null : i === 0 ? t('under.withCards') : i === big.length ? t('under.others') : null);
  const count = (each: Card) => isBig(each) && <small>{t('subtasks.progress', underProgress(board, each))}</small>;
  const status = (each: Card) => {
    const column = columnOf(board, each);
    return column && <StatusIcon status={columnStatus(board, column)} />;
  };
  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [selected]);

  if (isPhone()) {
    const groups = big.length > 0 ? [big, shown.slice(big.length)] : [shown];
    return (
      <Sheet label={title} className="mb-create" onClose={onClose}>
        <div className="mb-sh">
          <b>{title}</b>
          <SheetClose onClose={onClose} />
        </div>
        <div className="mb-form">
          <label className="mb-search">
            <Icon name="search" />
            <input type="search" aria-label={t('under.search')} placeholder={t('under.search')} enterKeyHint="done" autoComplete="off" value={query} onChange={(event) => setQuery(event.target.value)} />
          </label>
          {groups.map(
            (cards, i) =>
              cards.length > 0 && (
                <Fragment key={i}>
                  {big.length > 0 && <div className="mb-cap">{t(i === 0 ? 'under.withCards' : 'under.others')}</div>}
                  <div className="mb-group">
                    {cards.map((each) => (
                      <button key={each.id} type="button" className="mb-fr pick under-pick" onClick={() => onPick(each.id)}>
                        {status(each)}
                        <span className="key">{keyOf(board, each)}</span>
                        <span className="in">{each.title}</span>
                        {count(each)}
                      </button>
                    ))}
                  </div>
                </Fragment>
              ),
          )}
          {shown.length === 0 && <p className="under-none">{t('under.noneFound')}</p>}
        </div>
      </Sheet>
    );
  }
  const onKey = (event: KeyboardEvent) => {
    if (event.key === 'ArrowDown') setIndex(Math.min(index + 1, shown.length - 1));
    else if (event.key === 'ArrowUp') setIndex(Math.max(index - 1, 0));
    else if (event.key === 'Enter' && selected) onPick(selected.id);
    else return;
    event.preventDefault();
  };
  return (
    <Dialog label={title} className="move-task under-dialog" onClose={onClose} onKeyDown={onKey}>
      <h2>{title}</h2>
      <input
        aria-label={t('under.search')}
        placeholder={t('under.search')}
        autoFocus
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setIndex(0);
        }}
      />
      <div ref={list} className="choices" role="listbox" aria-label={title}>
        {shown.map((each, i) => (
          <Fragment key={each.id}>
            {heading(i) && <p className="choices-label">{heading(i)}</p>}
            <button type="button" role="option" aria-selected={each === selected} tabIndex={-1} onMouseDown={(event) => event.preventDefault()} onClick={() => onPick(each.id)}>
              {status(each)}
              <span className="key">{keyOf(board, each)}</span>
              <span className="nm">{each.title}</span>
              {count(each)}
            </button>
          </Fragment>
        ))}
        {shown.length === 0 && <p>{t('under.noneFound')}</p>}
      </div>
    </Dialog>
  );
}
