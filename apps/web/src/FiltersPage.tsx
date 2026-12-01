import { t } from '@scrawlnotes/i18n';
import { type FormEvent, useState } from 'react';
import { Dialog } from './dialogs';

// What is left of Filters & Labels (design/tasks.md 6): saving Tasks as a filter. The saved filters
// are under Saved in Filter's menu, and a label is starred in Labels.

/** Save as filter: its name, made of what it picks until another is typed, and Add to favorites. */
export function SaveFilterDialog({ name, onSave, onClose }: { name: string; onSave: (name: string, favorite: boolean) => void; onClose: () => void }) {
  const [value, setValue] = useState(name);
  // Not ticked: nothing goes into Favorites by itself (design/tasks.md 3).
  const [favorite, setFavorite] = useState(false);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSave(value.trim() || name, favorite);
  };
  return (
    <Dialog label={t('filters.saveAs')} className="new-item save-filter" onClose={onClose}>
      <h2>{t('filters.saveAs')}</h2>
      <form onSubmit={submit}>
        <div className="dialog-body">
          <label className="field">
            <span>{t('create.name')}</span>
            <input autoFocus value={value} onFocus={(event) => event.target.select()} onChange={(event) => setValue(event.target.value)} />
          </label>
          <label className="check">
            <input type="checkbox" checked={favorite} onChange={(event) => setFavorite(event.target.checked)} />
            <span>{t('favorites.add')}</span>
          </label>
        </div>
        <div className="dialog-actions">
          <button type="button" onClick={onClose}>
            {t('dialog.cancel')}
          </button>
          <button type="submit" className="primary">
            {t('filters.save')}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
