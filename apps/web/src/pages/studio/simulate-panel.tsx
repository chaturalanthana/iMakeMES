import { useMemo, useState } from 'react';
import { simulateFlow, validateStudioDocument, type StudioDocument, type StudioIssue } from '@imake/shared';
import { Button, TextInput } from '@imake/ui';

export function SimulatePanel({ document }: { document: StudioDocument }) {
  const [qty, setQty] = useState('25');
  const [ran, setRan] = useState(false);
  const validation = useMemo(() => validateStudioDocument(document), [document]);

  const result = useMemo(() => {
    if (!ran) return null;
    if (!validation.document) return { steps: [], issues: validation.issues };
    const run = simulateFlow(validation.document, qty || '0');
    return { steps: run.steps, issues: [...validation.issues, ...run.issues] as StudioIssue[] };
  }, [document, qty, ran, validation]);

  return (
    <div className="grid gap-4 lg:grid-cols-[280px_minmax(0,1fr)]">
      <section className="rounded-[var(--radius-sm)] border border-[var(--color-line)] bg-[var(--color-surface)] p-4">
        <h3 className="mb-3 text-sm font-semibold">Flow simulation</h3>
        <label className="mb-3 block text-xs font-medium text-[var(--color-muted)]">
          Start quantity
          <TextInput value={qty} onChange={(event) => setQty(event.target.value)} />
        </label>
        <Button onClick={() => setRan(true)}>Run simulation</Button>
        <p className="mt-3 text-xs text-[var(--color-muted)]">
          Checks the flow graph and quantity splits. It does not schedule labour or tools.
        </p>
      </section>
      <section className="rounded-[var(--radius-sm)] border border-[var(--color-line)] bg-[var(--color-surface)] p-4">
        <h3 className="mb-3 text-sm font-semibold">Results</h3>
        {!ran ? <p className="text-sm text-[var(--color-muted)]">Run a simulation to see quantity at each node.</p> : null}
        {result?.issues.length ? (
          <ul className="mb-4 space-y-1">
            {result.issues.map((issue, index) => (
              <li key={`${issue.path}-${index}`} className={`text-sm ${issue.level === 'error' ? 'text-[var(--color-danger,#b42318)]' : 'text-amber-700'}`}>
                [{issue.level}] {issue.path || 'document'}: {issue.message}
              </li>
            ))}
          </ul>
        ) : null}
        {result?.steps.length ? (
          <ol className="space-y-2">
            {result.steps.map((step) => (
              <li key={`${step.nodeId}-${step.qty}`} className="flex items-center justify-between rounded-[var(--radius-sm)] border border-[var(--color-line)] px-3 py-2 text-sm">
                <span>
                  <strong>{step.nodeId}</strong>
                  <span className="ml-2 text-[var(--color-muted)]">{step.kind}</span>
                </span>
                <span>{step.qty}</span>
              </li>
            ))}
          </ol>
        ) : null}
      </section>
    </div>
  );
}
