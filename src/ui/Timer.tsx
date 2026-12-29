import { useEffect, useState } from 'react';

export function Timer({ endsAt }: { endsAt: number }) {
  const [left, setLeft] = useState(() => Math.max(0, Math.ceil((endsAt - Date.now()) / 1000)));
  useEffect(() => {
    const id = window.setInterval(() => setLeft(Math.max(0, Math.ceil((endsAt - Date.now()) / 1000))), 250);
    return () => window.clearInterval(id);
  }, [endsAt]);
  return (
    <div className="step-pill" data-testid="timer">
      {left}s left
    </div>
  );
}
