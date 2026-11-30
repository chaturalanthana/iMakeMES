import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { Button, FormField, Modal, TextInput } from '@imake/ui';
import { api } from '../api.js';
import { ListPageHero } from './list-page-hero.js';

type Factory = { id: string; code: string; name: string; status: string };
type List = {
  items: Factory[];
  page: { limit: number; offset: number; total?: number; hasMore: boolean; nextCursor: null };
  sort: string;
  filters: Record<string, string>;
};

const emptyForm = () => ({ code: '', name: '' });

function FactoryGlyph() {
  return (
    <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
      <path d="M3.5 20.5h17" strokeLinecap="round" />
      <path d="M5 20.5V9.5l5 3V9.5l5 3V6.5h4v14" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M16.5 9.5V6.5" strokeLinecap="round" />
    </svg>
  );
}

export function RegistryPage() {
  const navigate = useNavigate();
  const client = useQueryClient();
  const [search, setSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const query = useQuery({ queryKey: ['factories'], queryFn: () => api<List>('/v1/factories') });

  const factories = useMemo(() => {
    const items = query.data?.items ?? [];
    const needle = appliedSearch.trim().toLowerCase();
    if (!needle) return items;
    return items.filter((row) => `${row.code} ${row.name}`.toLowerCase().includes(needle));
  }, [appliedSearch, query.data?.items]);

  function openCreate() {
    setForm(emptyForm());
    setError('');
    setOpen(true);
  }

  async function save() {
    const code = form.code.trim().toUpperCase();
    const name = form.name.trim();
    if (!code) {
      setError('Code is required.');
      return;
    }
    if (!name) {
      setError('Name is required.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await api('/v1/factories', { method: 'POST', body: JSON.stringify({ code, name }) });
      setOpen(false);
      setForm(emptyForm());
      void client.invalidateQueries({ queryKey: ['factories'] });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="ibilz-page">
      <ListPageHero
        title="Factories"
        search={search}
        onSearchChange={setSearch}
        onSubmit={() => setAppliedSearch(search)}
        onReset={() => {
          setSearch('');
          setAppliedSearch('');
        }}
        actions={<Button onClick={openCreate}>New</Button>}
      >
      <div className="mt-2">
        {query.isLoading ? (
          <p className="text-sm text-[var(--color-muted)]">Loading factories…</p>
        ) : factories.length === 0 ? (
          <button
            type="button"
            onClick={openCreate}
            className="flex w-full flex-col items-center justify-center gap-3 rounded-[var(--radius-md)] border border-dashed border-[var(--color-line)] bg-[var(--color-canvas)] px-6 py-14 text-center transition-colors hover:border-[var(--color-brand)] hover:bg-[rgb(118_184_82_/_0.06)]"
          >
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[rgb(118_184_82_/_0.14)] text-[var(--color-brand-strong)]">
              <FactoryGlyph />
            </span>
            <span className="text-base font-semibold text-[var(--color-ink)]">
              {appliedSearch.trim() ? 'No factories match this search' : 'Add a factory'}
            </span>
          </button>
        ) : (
          <div className="grid max-w-4xl grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {factories.map((factory) => (
              <button
                key={factory.id}
                type="button"
                onClick={() =>
                  navigate(`/masters/factories/${encodeURIComponent(factory.code)}/warehouses`)
                }
                className="rounded-[var(--radius-md)] border border-[var(--color-line)] bg-[var(--color-surface)] p-4 text-left transition-colors hover:border-[var(--color-brand)] hover:bg-[rgb(118_184_82_/_0.04)]"
              >
                <div className="flex items-start gap-3">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[rgb(118_184_82_/_0.12)] text-[var(--color-brand-strong)]">
                    <FactoryGlyph />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-base font-semibold text-[var(--color-ink)]">{factory.name}</p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex rounded-md bg-[var(--color-canvas)] px-2 py-0.5 text-xs font-bold tracking-wide text-[var(--color-muted)]">
                        {factory.code}
                      </span>
                      {factory.status ? (
                        <span className="inline-flex rounded-md bg-[var(--color-canvas)] px-2 py-0.5 text-xs font-semibold capitalize text-[var(--color-muted)]">
                          {factory.status}
                        </span>
                      ) : null}
                    </div>
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
      </ListPageHero>

      <Modal
        open={open}
        title="Add factory"
        scrollForm
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) {
            setForm(emptyForm());
            setError('');
          }
        }}
      >
        <form
          className="ibilz-modal-form"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <div className="ibilz-modal-form__scroll">
            <div className="flex flex-col gap-4">
              <FormField
                label="Code"
                htmlFor="factory-code"
                required
                error={error && !form.code.trim() ? error : undefined}
              >
                <TextInput
                  id="factory-code"
                  value={form.code}
                  onChange={(event) => {
                    setError('');
                    setForm((current) => ({ ...current, code: event.target.value.toUpperCase() }));
                  }}
                  placeholder="FAC-01"
                  autoFocus
                />
              </FormField>
              <FormField
                label="Name"
                htmlFor="factory-name"
                required
                error={error && form.code.trim() && !form.name.trim() ? error : undefined}
              >
                <TextInput
                  id="factory-name"
                  value={form.name}
                  onChange={(event) => {
                    setError('');
                    setForm((current) => ({ ...current, name: event.target.value }));
                  }}
                  placeholder="Main plant"
                />
              </FormField>
              {error && form.code.trim() && form.name.trim() ? (
                <p className="text-sm text-[var(--color-danger)]">{error}</p>
              ) : null}
            </div>
          </div>
          <div className="ibilz-modal-form__foot flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={busy}>
              Save
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
