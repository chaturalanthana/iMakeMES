import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { StudioDocument } from '@imake/shared';
import { Button, TextInput } from '@imake/ui';
import { api } from '../../api.js';
import { panelsTemplate } from './document.js';

type TemplateList = { items: { id: string; name: string; createdAt: string }[] };

export function TemplatesPanel({
  onLoadDocument,
  onSaveTemplate,
  saving,
}: {
  onLoadDocument: (document: StudioDocument, label: string) => void;
  onSaveTemplate: (name: string) => Promise<void>;
  saving: boolean;
}) {
  const [name, setName] = useState('');
  const templates = useQuery({
    queryKey: ['studio-templates'],
    queryFn: () => api<TemplateList>('/v1/studio/templates'),
  });

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <section className="rounded-[var(--radius-sm)] border border-[var(--color-line)] bg-[var(--color-surface)] p-4">
        <h3 className="mb-3 text-sm font-semibold">Built-in starters</h3>
        <div className="space-y-2">
          <Button variant="secondary" onClick={() => onLoadDocument(panelsTemplate(), 'Panels line template')}>
            Load panels line template
          </Button>
        </div>
        <h3 className="mb-2 mt-6 text-sm font-semibold">Saved templates</h3>
        {templates.isLoading ? <p className="text-sm text-[var(--color-muted)]">Loading…</p> : null}
        <ul className="space-y-2">
          {(templates.data?.items ?? []).map((template) => (
            <li key={template.id} className="flex items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--color-line)] px-3 py-2">
              <div>
                <p className="text-sm font-medium">{template.name}</p>
                <p className="text-xs text-[var(--color-muted)]">{new Date(template.createdAt).toLocaleString()}</p>
              </div>
              <Button
                variant="secondary"
                onClick={async () => {
                  const full = await api<{ document: StudioDocument }>(`/v1/studio/templates/${template.id}`);
                  onLoadDocument(full.document, template.name);
                }}
              >
                Use
              </Button>
            </li>
          ))}
          {!templates.isLoading && (templates.data?.items.length ?? 0) === 0 ? (
            <p className="text-sm text-[var(--color-muted)]">No saved templates yet.</p>
          ) : null}
        </ul>
      </section>
      <section className="rounded-[var(--radius-sm)] border border-[var(--color-line)] bg-[var(--color-surface)] p-4">
        <h3 className="mb-3 text-sm font-semibold">Save current document as template</h3>
        <label className="mb-3 block text-xs font-medium text-[var(--color-muted)]">
          Template name
          <TextInput value={name} onChange={(event) => setName(event.target.value)} placeholder="Panels v2" />
        </label>
        <Button
          loading={saving}
          disabled={!name.trim()}
          onClick={async () => {
            await onSaveTemplate(name.trim());
            setName('');
            await templates.refetch();
          }}
        >
          Save template
        </Button>
      </section>
    </div>
  );
}
