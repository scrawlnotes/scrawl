import { type Board, columnOfRole, type ColumnRole } from '@scrawlnotes/core';
import { type MessageKey, t } from '@scrawlnotes/i18n';
import { useState } from 'react';
import { CopyBox, useCopy } from './Agents';
import { Dialog } from './dialogs';
import { Icon } from './Icon';

/**
 * Run agents… on an Agents board (design/agent-board.md 8): the /loop words for one agent that
 * does all of it, or for a team of three sessions, made of the board's name and its columns'
 * names as they are now. A team is shown first: nothing is checked by the one who built it.
 */
export function RunAgents({ name, board, onHelp, onClose }: { name: string; board: Board; onHelp: () => void; onClose: () => void }) {
  const [team, setTeam] = useState(true);
  const [copied, copy] = useCopy();
  // A column given by its role, by the template's name when its role has been taken off.
  const column = (role: ColumnRole, fallback: string) => columnOfRole(board, role)?.name ?? fallback;
  const words = {
    board: name,
    inbox: column('plan', 'Inbox'),
    ready: column('build', 'Ready'),
    checking: column('check', 'Checking'),
    done: board.columns.find((c) => c.kind === 'done')?.name ?? 'Done',
  };
  const roles: { key: string; label: MessageKey; text: MessageKey; command: MessageKey }[] = [
    { key: 'plan', label: 'runAgents.planner', text: 'runAgents.plannerText', command: 'runAgents.planCommand' },
    { key: 'build', label: 'runAgents.builder', text: 'runAgents.builderText', command: 'runAgents.buildCommand' },
    { key: 'check', label: 'runAgents.checker', text: 'runAgents.checkerText', command: 'runAgents.checkCommand' },
  ];
  const one = t('runAgents.oneCommand', words);
  const title = t('runAgents.title', { board: name });
  return (
    <Dialog label={title} className="run-agents" onClose={onClose}>
      <div className="ra-head">
        <h2>{title}</h2>
        <button type="button" className="x" aria-label={t('dialog.close')} title={t('dialog.close')} onClick={onClose}>
          <Icon name="close" />
        </button>
      </div>
      <span className="segs" role="radiogroup" aria-label={title}>
        {[false, true].map((each) => (
          <button key={String(each)} type="button" role="radio" aria-checked={team === each} className={team === each ? 'on' : undefined} onClick={() => setTeam(each)}>
            {t(each ? 'runAgents.team' : 'runAgents.one')}
          </button>
        ))}
      </span>
      <p className="ra-lead">{t(team ? 'runAgents.teamLead' : 'runAgents.oneLead')}</p>
      {team ? (
        roles.map((role) => {
          const command = t(role.command, words);
          return (
            <div key={role.key} className="ra-role">
              <b>
                {t(role.label)} <small>{t(role.text, words)}</small>
              </b>
              <CopyBox text={command} copied={copied === role.key} onCopy={() => copy(role.key, command)} />
            </div>
          );
        })
      ) : (
        <CopyBox text={one} copied={copied === 'one'} onCopy={() => copy('one', one)} />
      )}
      <p className="ra-hint">
        {t('runAgents.hint')}{' '}
        <button type="button" className="link" onClick={onHelp}>
          {t('runAgents.help')}
        </button>
      </p>
      <div className="dialog-actions">
        <button type="button" className="primary" onClick={onClose}>
          {t('agents.done')}
        </button>
      </div>
    </Dialog>
  );
}
