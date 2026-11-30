import { useState } from 'react';
import { Button, PageHeader } from '@imake/ui';
import { api } from '../api.js';

type Preview = { id: string; summary: { rows: number; ok: number; failed: number }; rows: Array<{ row: number; errors: string[] }> };

export function ImportsPage() {
  const [csv, setCsv] = useState('externalRef,productCode,factoryCode,qty,uom\n');
  const [preview, setPreview] = useState<Preview | null>(null);
  const [message, setMessage] = useState('');
  return (
    <div className="ibilz-page">
      <PageHeader title="CSV import" />
      <textarea className="mb-3 h-48 w-full rounded-[var(--radius-sm)] border border-[var(--color-line)] p-3 font-mono text-sm" value={csv} onChange={(event) => setCsv(event.target.value)} />
      <div className="flex gap-2">
        <Button onClick={async () => setPreview(await api('/v1/work-orders/imports', { method: 'POST', body: JSON.stringify({ filename: 'orders.csv', csv }) }))}>Preview</Button>
        <Button variant="secondary" disabled={!preview} onClick={async () => {
          if (!preview) return;
          const result = await api<{ created: unknown[] }>(`/v1/work-orders/imports/${preview.id}/commit`, { method: 'POST' });
          setMessage(`Created ${result.created.length} work orders`);
        }}>Commit valid rows</Button>
      </div>
      {preview ? <p className="mt-4 text-sm">{preview.summary.ok} valid, {preview.summary.failed} with errors.</p> : null}
      <ul className="mt-2 text-sm text-[var(--color-danger)]">
        {preview?.rows.filter((row) => row.errors.length).map((row) => <li key={row.row}>Row {row.row}: {row.errors.join(', ')}</li>)}
      </ul>
      {message ? <p className="mt-3 text-sm">{message}</p> : null}
    </div>
  );
}
