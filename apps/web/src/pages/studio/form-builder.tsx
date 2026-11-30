import { useState } from 'react';
import {
  DndContext,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import { SortableContext, arrayMove, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import type { StudioField } from '@imake/shared';
import { Button, ChoiceSelect, FormField, Modal, Switch, TextInput } from '@imake/ui';
import { CancelIcon, PlusIcon, SaveIcon, TrashIcon } from '../../ui-icons.js';
import { FIELD_TYPES, newField, slugify } from './document.js';

const FORM_FIELD_TYPES = FIELD_TYPES.filter((type) => type !== 'calculated');

type FieldDraft = {
  label: string;
  key: string;
  type: StudioField['type'];
  required: boolean;
  record: boolean;
  options: NonNullable<StudioField['options']>;
};

function emptyDraft(): FieldDraft {
  return {
    label: '',
    key: '',
    type: 'text',
    required: false,
    record: true,
    options: [{ value: 'a', label: 'A' }],
  };
}

function draftFromField(field: StudioField): FieldDraft {
  return {
    label: field.label,
    key: field.key,
    type: field.type === 'calculated' ? 'text' : field.type,
    required: Boolean(field.required),
    record: field.record !== false,
    options: field.options?.length ? field.options : [{ value: 'a', label: 'A' }],
  };
}

function DragHandleIcon() {
  return (
    <svg viewBox="0 0 16 16" className="h-4 w-4" fill="currentColor" aria-hidden>
      <circle cx="5.5" cy="4" r="1.1" />
      <circle cx="10.5" cy="4" r="1.1" />
      <circle cx="5.5" cy="8" r="1.1" />
      <circle cx="10.5" cy="8" r="1.1" />
      <circle cx="5.5" cy="12" r="1.1" />
      <circle cx="10.5" cy="12" r="1.1" />
    </svg>
  );
}

function FieldRow({
  field,
  active,
  onSelect,
}: {
  field: StudioField;
  active: boolean;
  onSelect: () => void;
}) {
  const sortable = useSortable({ id: field.id });
  const style = {
    transform: CSS.Transform.toString(sortable.transform),
    transition: sortable.transition,
    opacity: sortable.isDragging ? 0.85 : 1,
    zIndex: sortable.isDragging ? 2 : undefined,
  };

  return (
    <div
      ref={sortable.setNodeRef}
      style={style}
      className={`flex items-stretch overflow-hidden rounded-[var(--radius-sm)] border border-[var(--color-line)] ${
        active ? 'border-[var(--color-brand)] bg-[var(--color-brand)]/10' : 'bg-[var(--color-surface)]'
      }`}
    >
      <button
        type="button"
        className="flex shrink-0 cursor-grab items-center px-2.5 text-[var(--color-muted)] hover:bg-[var(--color-canvas)] hover:text-[var(--color-ink)] active:cursor-grabbing"
        aria-label={`Drag ${field.label}`}
        {...sortable.attributes}
        {...sortable.listeners}
      >
        <DragHandleIcon />
      </button>
      <button
        type="button"
        className="min-w-0 flex-1 border-l border-[var(--color-line)] px-3 py-2.5 text-left text-sm"
        onClick={onSelect}
      >
        <span className="block truncate font-semibold text-[var(--color-ink)]">{field.label}</span>
        <span className="mt-0.5 block truncate text-xs text-[var(--color-muted)]">
          {field.type} · {field.key}
        </span>
      </button>
    </div>
  );
}

function FieldEditorFields({
  draft,
  error,
  onChange,
  autoKeyFromLabel,
  onKeyEdited,
}: {
  draft: FieldDraft;
  error?: string;
  onChange: (next: FieldDraft) => void;
  autoKeyFromLabel: boolean;
  onKeyEdited: () => void;
}) {
  return (
    <div className="flex flex-col gap-5">
      <FormField label="Label" htmlFor="field-label" required error={error}>
        <TextInput
          id="field-label"
          value={draft.label}
          onChange={(event) => {
            const label = event.target.value;
            onChange({
              ...draft,
              label,
              key: autoKeyFromLabel ? slugify(label, draft.key || 'field_1') : draft.key,
            });
          }}
          autoFocus
        />
      </FormField>

      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Ledger key" htmlFor="field-key" required>
          <TextInput
            id="field-key"
            value={draft.key}
            onChange={(event) => {
              onKeyEdited();
              onChange({ ...draft, key: slugify(event.target.value, draft.key || 'field_1') });
            }}
          />
        </FormField>
        <FormField label="Type" htmlFor="field-type" required>
          <ChoiceSelect
            id="field-type"
            value={draft.type}
            options={FORM_FIELD_TYPES.map((type) => ({ value: type, label: type }))}
            onChange={(type) => onChange({ ...draft, type: type as StudioField['type'] })}
          />
        </FormField>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex items-center justify-between gap-3 rounded-[var(--radius-sm)] border border-[var(--color-line)] bg-[var(--color-canvas)] px-3.5 py-3">
          <span className="text-sm font-medium text-[var(--color-ink)]">Required</span>
          <Switch
            checked={draft.required}
            onLabel="Yes"
            offLabel="No"
            onCheckedChange={(checked) => onChange({ ...draft, required: checked })}
          />
        </div>
        <div className="flex items-center justify-between gap-3 rounded-[var(--radius-sm)] border border-[var(--color-line)] bg-[var(--color-canvas)] px-3.5 py-3">
          <span className="text-sm font-medium text-[var(--color-ink)]">Record on ledger</span>
          <Switch
            checked={draft.record}
            onLabel="Yes"
            offLabel="No"
            onCheckedChange={(checked) => onChange({ ...draft, record: checked })}
          />
        </div>
      </div>

      {draft.type === 'choice' ? (
        <div className="rounded-[var(--radius-sm)] border border-[var(--color-line)] p-3.5">
          <div className="mb-3 flex items-center justify-between gap-3">
            <p className="text-sm font-semibold text-[var(--color-ink)]">Options</p>
            <Button
              type="button"
              variant="secondary"
              onClick={() =>
                onChange({
                  ...draft,
                  options: [
                    ...draft.options,
                    { value: `opt_${draft.options.length + 1}`, label: 'Option' },
                  ],
                })
              }
            >
              <PlusIcon />
              Add option
            </Button>
          </div>
          <div className="space-y-2">
            {draft.options.map((option, index) => (
              <div key={`${option.value}-${index}`} className="grid grid-cols-[1fr_1fr_auto] gap-2">
                <TextInput
                  value={option.value}
                  placeholder="Value"
                  onChange={(event) => {
                    const options = [...draft.options];
                    options[index] = { ...option, value: event.target.value };
                    onChange({ ...draft, options });
                  }}
                />
                <TextInput
                  value={option.label}
                  placeholder="Label"
                  onChange={(event) => {
                    const options = [...draft.options];
                    options[index] = { ...option, label: event.target.value };
                    onChange({ ...draft, options });
                  }}
                />
                <button
                  type="button"
                  aria-label="Remove option"
                  title="Remove"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-[var(--radius-sm)] text-[var(--color-danger)] transition-colors hover:bg-[rgb(220_38_38_/_0.1)]"
                  onClick={() =>
                    onChange({
                      ...draft,
                      options: draft.options.filter((_, i) => i !== index),
                    })
                  }
                >
                  <CancelIcon className="h-5 w-5 shrink-0" />
                </button>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function FormBuilder({
  fields,
  selectedFieldId,
  onSelectField,
  onChange,
}: {
  fields: StudioField[];
  selectedFieldId: string | null;
  onSelectField: (id: string) => void;
  onChange: (fields: StudioField[]) => void;
}) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<FieldDraft>(emptyDraft);
  const [formError, setFormError] = useState('');
  const [autoKeyFromLabel, setAutoKeyFromLabel] = useState(true);
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    }),
  );

  function closeModal() {
    setModalOpen(false);
    setEditingId(null);
    setDraft(emptyDraft());
    setFormError('');
    setAutoKeyFromLabel(true);
  }

  function onDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const from = fields.findIndex((field) => field.id === active.id);
    const to = fields.findIndex((field) => field.id === over.id);
    if (from < 0 || to < 0) return;
    onChange(arrayMove(fields, from, to));
  }

  function openCreateField() {
    const base = newField(fields.length + 1);
    setEditingId(null);
    setDraft({
      ...emptyDraft(),
      key: base.key,
    });
    setAutoKeyFromLabel(true);
    setFormError('');
    onSelectField('');
    setModalOpen(true);
  }

  function openEditField(field: StudioField) {
    onSelectField(field.id);
    setEditingId(field.id);
    setDraft(draftFromField(field));
    setAutoKeyFromLabel(field.key === slugify(field.label, field.key));
    setFormError('');
    setModalOpen(true);
  }

  function saveField() {
    const label = draft.label.trim();
    if (!label) {
      setFormError('Label is required.');
      return;
    }
    const keyBase = slugify(draft.key || label, `field_${fields.length + 1}`);
    const usedKeys = new Set(
      fields.filter((field) => field.id !== editingId).map((field) => field.key),
    );
    let uniqueKey = keyBase;
    let seq = 2;
    while (usedKeys.has(uniqueKey)) {
      uniqueKey = `${keyBase}_${seq}`;
      seq += 1;
    }

    const nextValues: Pick<
      StudioField,
      'key' | 'label' | 'type' | 'required' | 'record' | 'uom' | 'min' | 'max' | 'options' | 'formula' | 'visibleWhen'
    > = {
      key: uniqueKey,
      label,
      type: draft.type,
      required: draft.required,
      record: draft.record,
      uom: undefined,
      min: undefined,
      max: undefined,
      options: draft.type === 'choice' ? draft.options : undefined,
      formula: undefined,
      visibleWhen: undefined,
    };

    if (editingId) {
      onChange(fields.map((field) => (field.id === editingId ? { ...field, ...nextValues } : field)));
      onSelectField(editingId);
    } else {
      const field: StudioField = {
        id: `field_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        ...nextValues,
      };
      onChange([...fields, field]);
      onSelectField(field.id);
    }
    closeModal();
  }

  function deleteEditingField() {
    if (!editingId) return;
    onChange(fields.filter((field) => field.id !== editingId));
    onSelectField('');
    closeModal();
  }

  return (
    <>
      <div className="max-w-xl">
        {fields.length === 0 ? (
          <p className="rounded-[var(--radius-sm)] border border-[var(--color-line)] px-3 py-2.5 text-sm text-[var(--color-muted)]">
            No fields yet.
          </p>
        ) : (
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
            <SortableContext items={fields.map((field) => field.id)} strategy={verticalListSortingStrategy}>
              <div className="flex flex-col gap-2">
                {fields.map((field) => (
                  <FieldRow
                    key={field.id}
                    field={field}
                    active={field.id === selectedFieldId}
                    onSelect={() => openEditField(field)}
                  />
                ))}
              </div>
            </SortableContext>
          </DndContext>
        )}
        <button
          type="button"
          className="mt-2 flex min-h-[52px] w-full items-center justify-between gap-3 rounded-[var(--radius-sm)] border border-[var(--color-line)] bg-[var(--color-surface)] px-3.5 text-left text-[var(--color-ink)] transition-colors hover:border-[var(--color-brand)] hover:bg-[rgb(118_184_82_/_0.08)] hover:text-[var(--color-brand-strong)]"
          aria-label="Add new Field"
          onClick={openCreateField}
        >
          <span className="text-sm font-semibold">Add new Field</span>
          <svg viewBox="0 0 20 20" className="h-5 w-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.6" aria-hidden>
            <path d="M10 4v12M4 10h12" strokeLinecap="round" />
          </svg>
        </button>
      </div>

      <Modal
        open={modalOpen}
        title={editingId ? 'Edit field' : 'New field'}
        scrollForm
        onOpenChange={(next) => {
          if (!next) closeModal();
        }}
      >
        <form
          className="ibilz-modal-form"
          onSubmit={(event) => {
            event.preventDefault();
            saveField();
          }}
        >
          <div className="ibilz-modal-form__scroll">
            <FieldEditorFields
              draft={draft}
              error={formError || undefined}
              autoKeyFromLabel={autoKeyFromLabel}
              onKeyEdited={() => setAutoKeyFromLabel(false)}
              onChange={(next) => {
                setFormError('');
                setDraft(next);
              }}
            />
          </div>
          <div className="ibilz-modal-form__foot flex items-center justify-between gap-2">
            {editingId ? (
              <Button type="button" variant="danger" onClick={deleteEditingField}>
                <TrashIcon />
                Delete field
              </Button>
            ) : (
              <span />
            )}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={closeModal}>
                <CancelIcon />
                Cancel
              </Button>
              <Button type="submit">
                <SaveIcon />
                Save
              </Button>
            </div>
          </div>
        </form>
      </Modal>
    </>
  );
}
