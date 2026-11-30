import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, ChoiceSelect, FilterBar, FormField, Modal, PageHeader, TextInput } from '@imake/ui';
import { api } from '../api.js';
import { WarehouseHierarchyTable, type WarehouseNode } from './warehouse-hierarchy.js';

type Factory = { id: string; code: string; name: string };
type List<T> = { items: T[] };

type FormState = {
  id?: string;
  code: string;
  name: string;
  factoryId: string;
  parentId: string | null;
};

const emptyForm = (): FormState => ({ code: '', name: '', factoryId: '', parentId: null });

export function WarehousesPage() {
  const client = useQueryClient();
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const factories = useQuery({
    queryKey: ['factories'],
    queryFn: () => api<List<Factory>>('/v1/factories'),
  });
  const warehouses = useQuery({
    queryKey: ['warehouses'],
    queryFn: () => api<List<WarehouseNode>>('/v1/locations?kind=warehouse'),
  });

  const filtered = useMemo(() => {
    const items = warehouses.data?.items ?? [];
    const needle = search.trim().toLowerCase();
    if (!needle) return items;
    const matched = new Set(
      items
        .filter((row) => `${row.code} ${row.name} ${row.path} ${row.factoryCode}`.toLowerCase().includes(needle))
        .map((row) => row.id),
    );
    // Keep ancestors of matches so hierarchy stays readable.
    for (const row of items) {
      if (!matched.has(row.id)) continue;
      let parentId = row.parentId;
      while (parentId) {
        matched.add(parentId);
        parentId = items.find((item) => item.id === parentId)?.parentId ?? null;
      }
    }
    return items.filter((row) => matched.has(row.id));
  }, [search, warehouses.data?.items]);

  const parentOptions = useMemo(() => {
    const items = (warehouses.data?.items ?? []).filter((row) => row.factoryId === form.factoryId);
    return [
      { value: '', label: 'No parent (root)' },
      ...items
        .filter((row) => row.id !== form.id)
        .map((row) => ({
          value: row.id,
          label: `${'— '.repeat(row.depth)}${row.code} — ${row.name}`,
        })),
    ];
  }, [form.factoryId, form.id, warehouses.data?.items]);

  function openCreate(parent?: WarehouseNode) {
    setForm({
      ...emptyForm(),
      factoryId: parent?.factoryId ?? factories.data?.items[0]?.id ?? '',
      parentId: parent?.id ?? null,
    });
    setError('');
    setOpen(true);
  }

  function openEdit(row: WarehouseNode) {
    setForm({
      id: row.id,
      code: row.code,
      name: row.name,
      factoryId: row.factoryId,
      parentId: row.parentId,
    });
    setError('');
    setOpen(true);
  }

  async function save() {
    const code = form.code.trim().toUpperCase();
    const name = form.name.trim();
    if (!code || !name || !form.factoryId) {
      setError('Code, name, and factory are required.');
      return;
    }
    setBusy(true);
    try {
      const body = {
        code,
        name,
        kind: 'warehouse',
        factoryId: form.factoryId,
        parentId: form.parentId,
      };
      if (form.id) {
        await api(`/v1/locations/${form.id}`, { method: 'PUT', body: JSON.stringify(body) });
      } else {
        await api('/v1/locations', { method: 'POST', body: JSON.stringify(body) });
      }
      setOpen(false);
      setForm(emptyForm());
      await client.invalidateQueries({ queryKey: ['warehouses'] });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setBusy(false);
    }
  }

  async function remove(row: WarehouseNode) {
    if (!window.confirm(`Delete warehouse ${row.code}?`)) return;
    try {
      await api(`/v1/locations/${row.id}`, { method: 'DELETE' });
      setSelectedIds((current) => current.filter((id) => id !== row.id));
      await client.invalidateQueries({ queryKey: ['warehouses'] });
    } catch (err) {
      window.alert(err instanceof Error ? err.message : 'Delete failed');
    }
  }

  async function removeSelected() {
    if (selectedIds.length === 0) return;
    if (!window.confirm(`Delete ${selectedIds.length} selected warehouse(s)?`)) return;
    for (const id of selectedIds) {
      try {
        await api(`/v1/locations/${id}`, { method: 'DELETE' });
      } catch (err) {
        window.alert(err instanceof Error ? err.message : 'Delete failed');
        break;
      }
    }
    setSelectedIds([]);
    await client.invalidateQueries({ queryKey: ['warehouses'] });
  }

  return (
    <div className="ibilz-page">
      <PageHeader
        title="Warehouses"
        actions={
          <>
            {selectedIds.length > 0 ? (
              <Button variant="danger" onClick={() => void removeSelected()}>
                Delete selected
              </Button>
            ) : null}
            <Button onClick={() => openCreate()}>Add warehouse</Button>
          </>
        }
      />
      <FilterBar search={search} onSearchChange={setSearch} onSubmit={() => undefined} />
      <WarehouseHierarchyTable
        items={filtered}
        selectedIds={selectedIds}
        onSelectedChange={setSelectedIds}
        mode="manage"
        onEdit={openEdit}
        onDelete={(row) => void remove(row)}
        onAddChild={(row) => openCreate(row)}
      />

      <Modal open={open} title={form.id ? 'Edit warehouse' : 'New warehouse'} scrollForm onOpenChange={setOpen}>
        <form
          className="ibilz-modal-form"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <div className="ibilz-modal-form__scroll">
            <div className="flex flex-col gap-4">
              <FormField label="Code" htmlFor="wh-code" required>
                <TextInput
                  id="wh-code"
                  value={form.code}
                  onChange={(event) => setForm((current) => ({ ...current, code: event.target.value.toUpperCase() }))}
                  placeholder="FG-STORE"
                  autoFocus
                />
              </FormField>
              <FormField label="Name" htmlFor="wh-name" required>
                <TextInput
                  id="wh-name"
                  value={form.name}
                  onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
                  placeholder="Finished goods"
                />
              </FormField>
              <FormField label="Factory" htmlFor="wh-factory" required>
                <ChoiceSelect
                  id="wh-factory"
                  value={form.factoryId}
                  options={(factories.data?.items ?? []).map((factory) => ({
                    value: factory.id,
                    label: `${factory.code} — ${factory.name}`,
                  }))}
                  onChange={(factoryId) => setForm((current) => ({ ...current, factoryId, parentId: null }))}
                  placeholder="Select factory"
                />
              </FormField>
              <FormField label="Parent warehouse" htmlFor="wh-parent">
                <ChoiceSelect
                  id="wh-parent"
                  value={form.parentId ?? ''}
                  options={parentOptions}
                  onChange={(parentId) => setForm((current) => ({ ...current, parentId: parentId || null }))}
                  placeholder="No parent (root)"
                />
              </FormField>
              {error ? <p className="text-sm text-[var(--color-danger)]">{error}</p> : null}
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
