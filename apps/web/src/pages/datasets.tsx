import { useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router-dom';
import { Button, DataTable, FormField, Modal, Switch, TextInput, type Column } from '@imake/ui';
import { api } from '../api.js';
import { BackIcon, CancelIcon, PencilIcon, PlusIcon, SaveIcon, TrashIcon, UploadIcon } from '../ui-icons.js';
import { ListPageHero } from './list-page-hero.js';

type DatasetItem = {
  id: string;
  value: string;
  label: string;
  active: boolean;
};

export type Dataset = {
  id: string;
  code: string;
  name: string;
  description: string;
  items: DatasetItem[];
  updatedAt: string;
};

type List<T> = { items: T[] };

type DatasetForm = {
  code: string;
  name: string;
  description: string;
};

type ValueForm = {
  id: string | null;
  value: string;
  label: string;
};

function codeFromName(name: string) {
  return name
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
}

function newValueId(index = 0) {
  return `opt_${Date.now().toString(36)}_${index.toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

const DATASET_ITEM_LIMIT = 500;
const VALUE_HEADERS = new Set(['value', 'code', 'key']);
const LABEL_HEADERS = new Set(['label', 'name', 'title']);

type ImportDraft = {
  line: number;
  value: string;
  label: string;
  action: 'add' | 'update' | 'unchanged' | 'error';
  message: string;
};

function parseTable(text: string): string[][] {
  const source = text.replace(/^\uFEFF/, '');
  const firstLine = source.split(/\r?\n/).find((line) => line.trim()) ?? '';
  const delimiter = firstLine.split('\t').length > firstLine.split(',').length ? '\t' : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index] ?? '';
    if (quoted) {
      if (char === '"') {
        if (source[index + 1] === '"') {
          cell += '"';
          index += 1;
        } else {
          quoted = false;
        }
      } else {
        cell += char;
      }
      continue;
    }
    if (char === '"') {
      quoted = true;
      continue;
    }
    if (char === delimiter) {
      row.push(cell);
      cell = '';
      continue;
    }
    if (char === '\n' || char === '\r') {
      if (char === '\r' && source[index + 1] === '\n') index += 1;
      row.push(cell);
      cell = '';
      if (row.some((entry) => entry.trim())) rows.push(row);
      row = [];
      continue;
    }
    cell += char;
  }
  row.push(cell);
  if (row.some((entry) => entry.trim())) rows.push(row);
  return rows;
}

function buildImport(existing: DatasetItem[], text: string, replace: boolean) {
  const grid = parseTable(text);
  const drafts: ImportDraft[] = [];
  const empty = {
    rows: drafts,
    items: existing,
    added: 0,
    updated: 0,
    unchanged: 0,
    errors: 0,
    removed: 0,
  };
  if (grid.length === 0) return empty;

  let start = 0;
  let valueIndex = 0;
  let labelIndex = (grid[0]?.length ?? 0) > 1 ? 1 : 0;
  const header = (grid[0] ?? []).map((entry) => entry.trim().toLowerCase());
  const named = header.filter((entry) => VALUE_HEADERS.has(entry) || LABEL_HEADERS.has(entry));
  const filled = header.filter((entry) => entry);
  if (named.length > 0 && named.length === filled.length) {
    start = 1;
    const valueAt = header.findIndex((entry) => VALUE_HEADERS.has(entry));
    const labelAt = header.findIndex((entry) => LABEL_HEADERS.has(entry));
    valueIndex = valueAt >= 0 ? valueAt : 0;
    labelIndex = labelAt >= 0 ? labelAt : valueIndex;
  }

  const seen = new Set<string>();
  const incoming: DatasetItem[] = [];
  grid.slice(start).forEach((cells, offset) => {
    const value = (cells[valueIndex] ?? '').trim();
    const label = (cells[labelIndex] ?? '').trim() || value;
    const line = start + offset + 1;
    const key = value.toLowerCase();
    if (!value || !label) {
      drafts.push({ line, value, label, action: 'error', message: 'Value and label are required.' });
      return;
    }
    if (value.length > 64) {
      drafts.push({ line, value, label, action: 'error', message: 'Value must be 64 characters or fewer.' });
      return;
    }
    if (label.length > 120) {
      drafts.push({ line, value, label, action: 'error', message: 'Label must be 120 characters or fewer.' });
      return;
    }
    if (seen.has(key)) {
      drafts.push({ line, value, label, action: 'error', message: 'Duplicate value in this file.' });
      return;
    }
    seen.add(key);
    const current = existing.find((item) => item.value.trim().toLowerCase() === key);
    if (current && current.label === label && current.active !== false) {
      drafts.push({ line, value, label, action: 'unchanged', message: 'Already in this dataset.' });
      incoming.push({ ...current, value, label, active: true });
      return;
    }
    if (current) {
      drafts.push({ line, value, label, action: 'update', message: 'Updates the existing label.' });
      incoming.push({ ...current, value, label, active: true });
      return;
    }
    drafts.push({ line, value, label, action: 'add', message: 'New value.' });
    incoming.push({ id: newValueId(incoming.length), value, label, active: true });
  });

  const applicable = drafts.some((row) => row.action !== 'error');
  if (replace && !applicable) {
    return { ...empty, rows: drafts, errors: drafts.length };
  }

  const incomingKeys = new Set(incoming.map((item) => item.value.trim().toLowerCase()));
  const kept = replace ? [] : existing.filter((item) => !incomingKeys.has(item.value.trim().toLowerCase()));
  let items = [...kept, ...incoming];
  if (items.length > DATASET_ITEM_LIMIT) {
    let extra = items.length - DATASET_ITEM_LIMIT;
    for (let index = drafts.length - 1; index >= 0 && extra > 0; index -= 1) {
      const draft = drafts[index];
      if (!draft || draft.action !== 'add') continue;
      drafts[index] = {
        ...draft,
        action: 'error',
        message: `A dataset can hold ${DATASET_ITEM_LIMIT} values.`,
      };
      const key = draft.value.trim().toLowerCase();
      items = items.filter((item) => item.value.trim().toLowerCase() !== key);
      extra -= 1;
    }
  }

  const removed = replace ? existing.filter((item) => !items.some((next) => next.id === item.id)).length : 0;
  return {
    rows: drafts,
    items,
    added: drafts.filter((row) => row.action === 'add').length,
    updated: drafts.filter((row) => row.action === 'update').length,
    unchanged: drafts.filter((row) => row.action === 'unchanged').length,
    errors: drafts.filter((row) => row.action === 'error').length,
    removed,
  };
}

function useDatasets() {
  return useQuery({
    queryKey: ['datasets'],
    queryFn: () => api<List<Dataset>>('/v1/datasets'),
  });
}

async function putDataset(dataset: Dataset, items: DatasetItem[]) {
  await api(`/v1/datasets/${encodeURIComponent(dataset.id)}`, {
    method: 'PUT',
    body: JSON.stringify({
      code: dataset.code,
      name: dataset.name,
      description: dataset.description,
      items,
    }),
  });
}

export function DatasetsPage() {
  const navigate = useNavigate();
  const client = useQueryClient();
  const datasets = useDatasets();

  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<DatasetForm>({ code: '', name: '', description: '' });
  const [autoCode, setAutoCode] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');

  const rows = useMemo(() => {
    const items = datasets.data?.items ?? [];
    const needle = appliedSearch.trim().toLowerCase();
    if (!needle) return items;
    return items.filter((row) =>
      [row.code, row.name, row.description, ...row.items.map((item) => `${item.value} ${item.label}`)]
        .join(' ')
        .toLowerCase()
        .includes(needle),
    );
  }, [appliedSearch, datasets.data?.items]);

  function openCreate() {
    setForm({ code: '', name: '', description: '' });
    setAutoCode(true);
    setError('');
    setOpen(true);
  }

  async function save() {
    const name = form.name.trim();
    const code = (form.code.trim() || codeFromName(name)).toUpperCase();
    if (!name) {
      setError('Name is required.');
      return;
    }
    if (!code) {
      setError('Code is required.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const created = await api<Dataset>('/v1/datasets', {
        method: 'POST',
        body: JSON.stringify({ code, name, description: form.description.trim(), items: [] }),
      });
      setOpen(false);
      await client.invalidateQueries({ queryKey: ['datasets'] });
      navigate(`/masters/datasets/${encodeURIComponent(created.code)}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="ibilz-page">
      <ListPageHero
        title="Datasets"
        search={search}
        onSearchChange={setSearch}
        onSubmit={() => setAppliedSearch(search)}
        onReset={() => {
          setSearch('');
          setAppliedSearch('');
        }}
        actions={
          <Button onClick={openCreate}>
            <PlusIcon />
            New dataset
          </Button>
        }
      >
        {datasets.isLoading ? (
          <p className="text-sm text-[var(--color-muted)]">Loading datasets…</p>
        ) : datasets.error ? (
          <p className="text-sm text-[var(--color-danger)]">
            {datasets.error instanceof Error ? datasets.error.message : 'Could not load datasets'}
          </p>
        ) : rows.length === 0 ? (
          <button
            type="button"
            onClick={openCreate}
            className="flex w-full flex-col items-center justify-center gap-2 rounded-[var(--radius-md)] border border-dashed border-[var(--color-line)] bg-[var(--color-canvas)] px-6 py-14 text-center transition-colors hover:border-[var(--color-brand)] hover:bg-[rgb(118_184_82_/_0.06)]"
          >
            <span className="inline-flex items-center gap-2 text-base font-semibold text-[var(--color-ink)]">
              <PlusIcon />
              Create a dataset
            </span>
            <span className="max-w-md text-sm text-[var(--color-muted)]">
              Shifts, machine operators, categories — then open the card to add its values.
            </span>
          </button>
        ) : (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-3">
            {rows.map((dataset) => {
              const count = dataset.items.filter((item) => item.active !== false).length;
              return (
                <button
                  key={dataset.id}
                  type="button"
                  onClick={() => navigate(`/masters/datasets/${encodeURIComponent(dataset.code)}`)}
                  className="flex h-full min-h-[132px] flex-col gap-2 rounded-[var(--radius-md)] border border-[var(--color-line)] bg-[var(--color-surface)] p-4 text-left shadow-sm transition-[border-color,box-shadow] hover:border-[var(--color-brand)] hover:shadow-[var(--shadow-card)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-brand)]"
                >
                  <div className="min-w-0">
                    <p className="truncate text-[15px] font-semibold leading-snug text-[var(--color-ink)]">
                      {dataset.name}
                    </p>
                    <p className="mt-0.5 truncate text-xs font-semibold tracking-wide text-[var(--color-muted)]">
                      {dataset.code}
                    </p>
                  </div>
                  {dataset.description ? (
                    <p className="line-clamp-2 text-sm leading-snug text-[var(--color-muted)]">{dataset.description}</p>
                  ) : null}
                  <p className="mt-auto inline-flex w-fit items-baseline gap-1.5 rounded-full bg-[rgb(118_184_82_/_0.16)] px-2.5 py-1">
                    <span className="text-lg font-semibold leading-none text-[var(--color-brand-strong)]">{count}</span>
                    <span className="text-xs font-semibold text-[var(--color-brand-strong)]">
                      {count === 1 ? 'value' : 'values'}
                    </span>
                  </p>
                </button>
              );
            })}
          </div>
        )}
      </ListPageHero>

      <Modal
        open={open}
        title="New dataset"
        scrollForm
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) setError('');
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
              <FormField label="Name" htmlFor="dataset-name" required>
                <TextInput
                  id="dataset-name"
                  value={form.name}
                  autoFocus
                  placeholder="Shifts"
                  onChange={(event) => {
                    const name = event.target.value;
                    setForm((current) => ({
                      ...current,
                      name,
                      code: autoCode ? codeFromName(name) : current.code,
                    }));
                  }}
                />
              </FormField>
              <FormField label="Code" htmlFor="dataset-code" required>
                <TextInput
                  id="dataset-code"
                  value={form.code}
                  placeholder="SHIFTS"
                  onChange={(event) => {
                    setAutoCode(false);
                    setForm((current) => ({ ...current, code: event.target.value.toUpperCase() }));
                  }}
                />
              </FormField>
              <FormField label="Description" htmlFor="dataset-description">
                <textarea
                  id="dataset-description"
                  className="min-h-20 w-full rounded-[var(--radius-sm)] border border-[var(--color-line)] bg-[var(--color-surface)] px-3.5 py-2.5 text-[15px] outline-none transition-colors focus:border-[var(--color-brand)] focus:ring-2 focus:ring-[var(--color-brand)]/20"
                  value={form.description}
                  onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))}
                />
              </FormField>
              {error ? <p className="text-sm text-[var(--color-danger)]">{error}</p> : null}
            </div>
          </div>
          <div className="ibilz-modal-form__foot flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
              <CancelIcon />
              Cancel
            </Button>
            <Button type="submit" loading={busy}>
              <SaveIcon />
              Save
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function DatasetDetailPage() {
  const { code = '' } = useParams<{ code: string }>();
  const navigate = useNavigate();
  const client = useQueryClient();
  const datasets = useDatasets();
  const dataset = (datasets.data?.items ?? []).find(
    (item) => item.code.toLowerCase() === decodeURIComponent(code).toLowerCase(),
  );

  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<ValueForm>({ id: null, value: '', label: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState('');
  const [replaceValues, setReplaceValues] = useState(false);
  const [importError, setImportError] = useState('');
  const [deleteOpen, setDeleteOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  function openCreate() {
    setForm({ id: null, value: '', label: '' });
    setError('');
    setOpen(true);
  }

  function openEdit(item: DatasetItem) {
    setForm({ id: item.id, value: item.value, label: item.label });
    setError('');
    setOpen(true);
  }

  async function saveValue() {
    if (!dataset) return;
    const value = form.value.trim();
    const label = form.label.trim();
    if (!value || !label) {
      setError('Value and label are required.');
      return;
    }
    const next: DatasetItem[] = form.id
      ? dataset.items.map((item) => (item.id === form.id ? { ...item, value, label, active: true } : item))
      : [...dataset.items, { id: newValueId(), value, label, active: true }];
    setBusy(true);
    setError('');
    try {
      await putDataset(dataset, next);
      setOpen(false);
      await client.invalidateQueries({ queryKey: ['datasets'] });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setBusy(false);
    }
  }

  async function removeValue() {
    if (!dataset || !form.id) return;
    setBusy(true);
    setError('');
    try {
      await putDataset(
        dataset,
        dataset.items.filter((item) => item.id !== form.id),
      );
      setOpen(false);
      await client.invalidateQueries({ queryKey: ['datasets'] });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed');
    } finally {
      setBusy(false);
    }
  }

  async function removeDataset() {
    if (!dataset) return;
    setBusy(true);
    try {
      await api(`/v1/datasets/${encodeURIComponent(dataset.id)}`, { method: 'DELETE' });
      await client.invalidateQueries({ queryKey: ['datasets'] });
      navigate('/masters/datasets');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed');
      setBusy(false);
    }
  }

  function openImport() {
    setImportText('');
    setReplaceValues(false);
    setImportError('');
    setImportOpen(true);
  }

  const rows = useMemo(() => {
    const items = dataset?.items ?? [];
    const needle = appliedSearch.trim().toLowerCase();
    if (!needle) return items;
    return items.filter((item) => `${item.label} ${item.value}`.toLowerCase().includes(needle));
  }, [appliedSearch, dataset?.items]);

  const tableData = useMemo(
    () => ({
      items: rows,
      page: {
        limit: rows.length || 1,
        offset: 0,
        total: rows.length,
        hasMore: false,
        nextCursor: null as null,
      },
      sort: 'label.asc',
      filters: {} as Record<string, string>,
    }),
    [rows],
  );

  const importPlan = useMemo(
    () => buildImport(dataset?.items ?? [], importText, replaceValues),
    [dataset?.items, importText, replaceValues],
  );

  const columns: Column<DatasetItem>[] = [
    {
      id: 'label',
      header: 'Label',
      pickerLocked: true,
      cell: (row) => <span className="font-semibold text-[var(--color-ink)]">{row.label}</span>,
    },
    {
      id: 'value',
      header: 'Value',
      pickerLocked: true,
      cell: (row) => row.value,
    },
    {
      id: 'actions',
      header: '',
      sticky: 'right',
      pickerLocked: true,
      cell: (row) => (
        <button
          type="button"
          data-row-action
          className="inline-flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] text-[var(--color-muted)] transition-colors hover:bg-[rgb(118_184_82_/_0.12)] hover:text-[var(--color-brand-strong)]"
          aria-label={`Edit ${row.label}`}
          title="Edit"
          onClick={() => openEdit(row)}
        >
          <PencilIcon />
        </button>
      ),
    },
  ];

  async function readImportFile(file: File) {
    const name = file.name.toLowerCase();
    if (name.endsWith('.xlsx') || name.endsWith('.xls')) {
      setImportError('Save the sheet as CSV, or paste the rows here.');
      return;
    }
    const text = await file.text();
    if (text.includes('\u0000')) {
      setImportError('Save the sheet as CSV, or paste the rows here.');
      return;
    }
    setImportText(text);
    setImportError('');
  }

  async function commitImport() {
    if (!dataset) return;
    if (importPlan.added + importPlan.updated + importPlan.removed === 0) {
      setImportError('Nothing new to import.');
      return;
    }
    setBusy(true);
    setImportError('');
    try {
      await putDataset(dataset, importPlan.items);
      setImportOpen(false);
      await client.invalidateQueries({ queryKey: ['datasets'] });
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Import failed');
    } finally {
      setBusy(false);
    }
  }

  const importChanges = importPlan.added + importPlan.updated + importPlan.removed;
  const previewRows = importPlan.rows.filter((row) => row.action !== 'unchanged').slice(0, 8);
  const listError = datasets.error instanceof Error
    ? datasets.error.message
    : !datasets.isLoading && !dataset
      ? 'This dataset is no longer available.'
      : undefined;

  return (
    <div className="ibilz-page">
      <ListPageHero
        title={dataset?.name ?? 'Dataset'}
        badge={
          dataset ? (
            <span className="rounded-full bg-[var(--color-canvas)] px-2.5 py-0.5 text-xs font-bold tracking-wide text-[var(--color-muted)]">
              {dataset.code}
            </span>
          ) : null
        }
        back={
          <Button variant="secondary" className="mb-3" onClick={() => navigate('/masters/datasets')}>
            <BackIcon />
            Back
          </Button>
        }
        search={search}
        onSearchChange={setSearch}
        onSubmit={() => setAppliedSearch(search)}
        onReset={() => {
          setSearch('');
          setAppliedSearch('');
        }}
        actions={
          dataset ? (
            <>
              <Button variant="danger" onClick={() => setDeleteOpen(true)}>
                <TrashIcon />
                Delete
              </Button>
              <Button variant="secondary" onClick={openImport}>
                <UploadIcon />
                Import
              </Button>
              <Button onClick={openCreate}>
                <PlusIcon />
                New value
              </Button>
            </>
          ) : null
        }
      >
        {dataset?.description ? (
          <p className="mb-3 text-sm text-[var(--color-muted)]">{dataset.description}</p>
        ) : null}
        <DataTable
          tableId="masters.dataset-values"
          columns={columns}
          data={tableData}
          loading={datasets.isLoading}
          error={listError}
          emptyTitle={appliedSearch.trim() ? 'No matching values' : 'No values yet'}
          emptyDetail={
            appliedSearch.trim()
              ? 'Try a different search.'
              : 'Add a value, or import a CSV. These values become the selections when a form uses this dataset.'
          }
          getRowKey={(row) => row.id}
          onRowClick={openEdit}
        />
      </ListPageHero>

      <Modal
        open={open}
        title={form.id ? 'Edit value' : 'New value'}
        scrollForm
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) setError('');
        }}
      >
        <form
          className="ibilz-modal-form"
          onSubmit={(event) => {
            event.preventDefault();
            void saveValue();
          }}
        >
          <div className="ibilz-modal-form__scroll">
            <div className="flex flex-col gap-4">
              <FormField label="Label" htmlFor="dataset-value-label" required error={error || undefined}>
                <TextInput
                  id="dataset-value-label"
                  value={form.label}
                  autoFocus
                  placeholder="Morning"
                  onChange={(event) => {
                    setError('');
                    setForm((current) => ({ ...current, label: event.target.value }));
                  }}
                />
              </FormField>
              <FormField label="Value" htmlFor="dataset-value-code" required>
                <TextInput
                  id="dataset-value-code"
                  value={form.value}
                  placeholder="MORNING"
                  onChange={(event) => {
                    setError('');
                    setForm((current) => ({ ...current, value: event.target.value }));
                  }}
                />
              </FormField>
            </div>
          </div>
          <div className="ibilz-modal-form__foot flex items-center justify-between gap-2">
            {form.id ? (
              <Button type="button" variant="danger" loading={busy} onClick={() => void removeValue()}>
                <TrashIcon />
                Delete
              </Button>
            ) : (
              <span />
            )}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
                <CancelIcon />
                Cancel
              </Button>
              <Button type="submit" loading={busy}>
                <SaveIcon />
                Save
              </Button>
            </div>
          </div>
        </form>
      </Modal>

      <Modal
        open={importOpen}
        title="Import values"
        scrollForm
        onOpenChange={(next) => {
          setImportOpen(next);
          if (!next) setImportError('');
        }}
      >
        <form
          className="ibilz-modal-form"
          onSubmit={(event) => {
            event.preventDefault();
            void commitImport();
          }}
        >
          <div className="ibilz-modal-form__scroll">
            <div className="flex flex-col gap-4">
              <p className="text-sm leading-relaxed text-[var(--color-muted)]">
                Choose a CSV file, or paste rows from Excel. Use columns <span className="font-semibold text-[var(--color-ink)]">value</span> and <span className="font-semibold text-[var(--color-ink)]">label</span>. A header row is optional. One column is used as both.
              </p>
              <div className="flex flex-wrap items-center gap-3">
                <input
                  ref={fileRef}
                  type="file"
                  accept=".csv,.txt,text/csv,text/plain"
                  className="hidden"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = '';
                    if (file) void readImportFile(file);
                  }}
                />
                <Button type="button" variant="secondary" onClick={() => fileRef.current?.click()}>
                  <UploadIcon />
                  Choose file
                </Button>
                <label className="inline-flex items-center gap-2 text-sm text-[var(--color-ink)]">
                  <Switch
                    checked={replaceValues}
                    onCheckedChange={setReplaceValues}
                    onLabel="On"
                    offLabel="Off"
                    aria-label="Replace current values"
                  />
                  Replace current values
                </label>
              </div>
              <FormField label="Rows" htmlFor="dataset-import-text">
                <textarea
                  id="dataset-import-text"
                  className="min-h-40 w-full rounded-[var(--radius-sm)] border border-[var(--color-line)] bg-[var(--color-surface)] px-3.5 py-2.5 font-mono text-sm outline-none transition-colors focus:border-[var(--color-brand)] focus:ring-2 focus:ring-[var(--color-brand)]/20"
                  value={importText}
                  placeholder={'value,label\nMORNING,Morning\nEVENING,Evening'}
                  onChange={(event) => {
                    setImportError('');
                    setImportText(event.target.value);
                  }}
                />
              </FormField>
              {importText.trim() ? (
                <div className="flex flex-col gap-2 text-sm">
                  <p className="text-[var(--color-ink)]">
                    {importPlan.added} new, {importPlan.updated} updated
                    {importPlan.removed > 0 ? `, ${importPlan.removed} removed` : ''}
                    {importPlan.unchanged > 0 ? `, ${importPlan.unchanged} unchanged` : ''}
                    {importPlan.errors > 0 ? `, ${importPlan.errors} with errors` : ''}.
                  </p>
                  {previewRows.length > 0 ? (
                    <ul className="flex flex-col gap-1 text-[var(--color-muted)]">
                      {previewRows.map((row) => (
                        <li key={`${row.line}-${row.value}`}>
                          Line {row.line}: {row.label || '—'}
                          {row.value ? ` (${row.value})` : ''} — {row.message}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              ) : null}
              {importError ? <p className="text-sm text-[var(--color-danger)]">{importError}</p> : null}
            </div>
          </div>
          <div className="ibilz-modal-form__foot flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setImportOpen(false)}>
              <CancelIcon />
              Cancel
            </Button>
            <Button type="submit" loading={busy} disabled={importChanges === 0}>
              <UploadIcon />
              Import
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={deleteOpen}
        title="Delete dataset"
        onOpenChange={setDeleteOpen}
      >
        <div className="flex flex-col gap-4">
          <p className="text-sm leading-relaxed text-[var(--color-muted)]">
            This removes {dataset?.name ?? 'this dataset'} and every value in it.
          </p>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setDeleteOpen(false)}>
              <CancelIcon />
              Cancel
            </Button>
            <Button type="button" variant="danger" loading={busy} onClick={() => void removeDataset()}>
              <TrashIcon />
              Delete
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
