import { useState, type ReactNode } from 'react';

export function VotePick({
  options,
  locked,
  waitingOn,
  onSubmit,
  submitLabel = 'Submit vote',
}: {
  options: Array<{
    id: string;
    label: ReactNode;
    disabled?: boolean;
    note?: string;
    testId?: string;
  }>;
  locked: boolean;
  waitingOn: string[];
  onSubmit: (id: string) => void;
  submitLabel?: string;
}) {
  const [selected, setSelected] = useState<string | null>(null);

  return (
    <div className="stack">
      {options.map((option) => {
        const chosen = selected === option.id;
        return (
          <button
            key={option.id}
            type="button"
            className={`vote-btn ${chosen ? 'selected' : ''} ${option.disabled ? 'own' : ''}`}
            data-testid={option.testId ?? 'vote-choice'}
            data-selected={chosen ? 'true' : 'false'}
            disabled={locked || option.disabled}
            onClick={() => setSelected(option.id)}
          >
            <span className="vote-label">
              {option.label}
              {option.note ? <span className="muted"> {option.note}</span> : null}
            </span>
            {chosen ? <span className="vote-check" aria-hidden="true">✓</span> : null}
          </button>
        );
      })}
      {locked ? (
        <p className="muted" data-testid="vote-locked">
          Vote locked.{' '}
          {waitingOn.length ? `Waiting on: ${waitingOn.join(', ')}` : 'Waiting for the reveal…'}
        </p>
      ) : selected ? (
        <button className="btn" data-testid="vote-submit" onClick={() => onSubmit(selected)}>
          {submitLabel}
        </button>
      ) : (
        <p className="muted">Tap an answer to select it, then submit.</p>
      )}
    </div>
  );
}

export function waitingNames(
  players: Array<{ id: string; name: string }>,
  doneIds: string[],
  youId: string,
): string[] {
  return players.filter((player) => player.id !== youId && !doneIds.includes(player.id)).map((player) => player.name);
}
