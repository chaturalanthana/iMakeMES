import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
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
import { Button, FormField, Modal, Switch, TextInput } from '@imake/ui';
import { api } from '../../api.js';
import {
  CancelIcon,
  ChoiceFieldIcon,
  DatasetFieldIcon,
  DateFieldIcon,
  DecimalFieldIcon,
  NoteFieldIcon,
  NumberFieldIcon,
  PhoneIcon,
  PhotoFieldIcon,
  PlusIcon,
  SaveIcon,
  ScanFieldIcon,
  SignatureFieldIcon,
  TextFieldIcon,
  TrashIcon,
} from '../../ui-icons.js';
import type { Dataset } from '../datasets.js';
import { newField, slugify } from './document.js';
import { PhoneFormPreview } from './phone-form-preview.js';

const FIELD_KIND_LABEL: Record<StudioField['type'] | 'dataset', string> = {
  text: 'Text',
  numeric: 'Number',
  decimal: 'Decimal',
  choice: 'Choices',
  dataset: 'Dataset',
  datetime: 'Date',
  scan: 'Scan',
  photo: 'Photo',
  signature: 'Signature',
  calculated: 'Calculated',
  caption: 'Note',
  image: 'Picture',
  line: 'Divider',
};

const EASY_ELEMENTS: Array<{
  id: StudioField['type'] | 'dataset';
  label: string;
  Icon: typeof TextFieldIcon;
}> = [
  { id: 'text', label: 'Text', Icon: TextFieldIcon },
  { id: 'numeric', label: 'Number', Icon: NumberFieldIcon },
  { id: 'decimal', label: 'Decimal', Icon: DecimalFieldIcon },
  { id: 'datetime', label: 'Date', Icon: DateFieldIcon },
  { id: 'choice', label: 'Choices', Icon: ChoiceFieldIcon },
  { id: 'dataset', label: 'Dataset', Icon: DatasetFieldIcon },
  { id: 'scan', label: 'Scan', Icon: ScanFieldIcon },
  { id: 'photo', label: 'Photo', Icon: PhotoFieldIcon },
  { id: 'signature', label: 'Signature', Icon: SignatureFieldIcon },
  { id: 'caption', label: 'Note', Icon: NoteFieldIcon },
];

type FieldDraft = {
  label: string;
  key: string;
  type: StudioField['type'];
  required: boolean;
  record: boolean;
  options: NonNullable<StudioField['options']>;
  /** Choices typed here, or selections taken from a dataset. */
  selectionSource: 'options' | 'dataset';
  datasetCode: string;
  content: string;
};

function emptyDraft(): FieldDraft {
  return {
    label: '',
    key: '',
    type: 'text',
    required: false,
    record: true,
    options: [
      { value: 'yes', label: 'Yes' },
      { value: 'no', label: 'No' },
    ],
    selectionSource: 'options',
    datasetCode: '',
    content: '',
  };
}

function fieldSummary(field: StudioField) {
  if (field.datasetCode) return `Dataset · ${field.datasetCode}`;
  return FIELD_KIND_LABEL[field.type] ?? field.type;
}

function nextLabel(name: string, fields: StudioField[]) {
  const labels = new Set(fields.map((field) => field.label.trim().toLowerCase()));
  if (!labels.has(name.toLowerCase())) return name;
  let index = 2;
  while (labels.has(`${name} ${index}`.toLowerCase())) index += 1;
  return `${name} ${index}`;
}

function uniqueKey(base: string, fields: StudioField[], ignoreId?: string | null) {
  const used = new Set(fields.filter((field) => field.id !== ignoreId).map((field) => field.key));
  let key = base;
  let seq = 2;
  while (used.has(key)) {
    key = `${base}_${seq}`;
    seq += 1;
  }
  return key;
}

function draftFromField(field: StudioField): FieldDraft {
  return {
    label: field.label,
    key: field.key,
    type: field.type === 'calculated' ? 'text' : field.type,
    required: Boolean(field.required),
    record: field.record !== false,
    options: field.options?.length
      ? field.options
      : [
          { value: 'yes', label: 'Yes' },
          { value: 'no', label: 'No' },
        ],
    selectionSource: field.datasetCode ? 'dataset' : 'options',
    datasetCode: field.datasetCode ?? '',
    content: field.content ?? '',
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
  onDelete,
}: {
  field: StudioField;
  active: boolean;
  onSelect: () => void;
  onDelete: () => void;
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
      className={`flex items-center gap-1 rounded-[var(--radius-md)] border bg-[var(--color-surface)] px-2 py-2.5 shadow-sm ${
        active
          ? 'border-[var(--color-brand)] bg-[rgb(118_184_82_/_0.08)]'
          : 'border-[var(--color-line)]'
      }`}
    >
      <button
        type="button"
        className="flex h-8 w-8 shrink-0 cursor-grab items-center justify-center text-[var(--color-muted)] hover:text-[var(--color-ink)] active:cursor-grabbing"
        aria-label={`Drag ${field.label}`}
        {...sortable.attributes}
        {...sortable.listeners}
      >
        <DragHandleIcon />
      </button>
      <button type="button" className="min-w-0 flex-1 px-1 text-left" onClick={onSelect}>
        <span className="block truncate text-sm font-semibold text-[var(--color-ink)]">{field.label}</span>
        <span className="block truncate text-xs text-[var(--color-muted)]">{fieldSummary(field)}</span>
      </button>
      <button
        type="button"
        data-row-action
        className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-sm)] text-[var(--color-danger)] transition-colors hover:bg-[rgb(220_38_38_/_0.12)]"
        aria-label={`Delete ${field.label}`}
        title="Delete"
        onClick={(event) => {
          event.stopPropagation();
          onDelete();
        }}
      >
        <TrashIcon className="h-6 w-6" strokeWidth={1.75} />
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
  datasets,
}: {
  draft: FieldDraft;
  error?: string;
  onChange: (next: FieldDraft) => void;
  autoKeyFromLabel: boolean;
  onKeyEdited: () => void;
  datasets: Dataset[];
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

      {draft.type === 'caption' || draft.type === 'image' ? (
        <FormField
          label={draft.type === 'image' ? 'Image address' : 'Text'}
          htmlFor="field-content"
        >
          <textarea
            id="field-content"
            className="min-h-24 w-full rounded-[var(--radius-sm)] border border-[var(--color-line)] bg-[var(--color-surface)] px-3.5 py-2.5 text-[15px] outline-none transition-colors focus:border-[var(--color-brand)] focus:ring-2 focus:ring-[var(--color-brand)]/20"
            value={draft.content}
            placeholder={draft.type === 'image' ? 'https://…' : 'Shown on the form'}
            onChange={(event) => onChange({ ...draft, content: event.target.value })}
          />
        </FormField>
      ) : null}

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

      {draft.type === 'choice' && draft.selectionSource === 'dataset' ? (
        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium text-[var(--color-ink)]">
            Dataset <span className="text-[var(--color-danger)]">*</span>
          </p>
          {datasets.length === 0 ? (
            <p className="text-sm text-[var(--color-muted)]">
              No datasets yet. Create them under Configuration → Datasets.
            </p>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2">
              {datasets.map((dataset) => {
                const selected = dataset.code === draft.datasetCode;
                const values = dataset.items.filter((item) => item.active !== false);
                return (
                  <button
                    key={dataset.id}
                    type="button"
                    onClick={() => {
                      const keepLabel = !/^dataset( \d+)?$/i.test(draft.label.trim());
                      const label = keepLabel ? draft.label : dataset.name;
                      onChange({
                        ...draft,
                        datasetCode: dataset.code,
                        label,
                        key: autoKeyFromLabel ? slugify(label, draft.key || 'field_1') : draft.key,
                      });
                    }}
                    className={`flex flex-col gap-1 rounded-[var(--radius-md)] border p-3 text-left transition-colors ${
                      selected
                        ? 'border-[var(--color-brand)] bg-[rgb(118_184_82_/_0.1)]'
                        : 'border-[var(--color-line)] bg-[var(--color-surface)] hover:border-[var(--color-brand)]'
                    }`}
                  >
                    <span className="flex items-start justify-between gap-2">
                      <span className="truncate text-sm font-semibold text-[var(--color-ink)]">{dataset.name}</span>
                      <span className="shrink-0 rounded-full bg-[rgb(118_184_82_/_0.16)] px-2 py-0.5 text-xs font-semibold text-[var(--color-brand-strong)]">
                        {values.length}
                      </span>
                    </span>
                    <span className="truncate text-xs font-medium tracking-wide text-[var(--color-muted)]">
                      {dataset.code}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      ) : null}

      {draft.type === 'choice' && draft.selectionSource === 'options' ? (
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
  previewLabel = 'Form',
  previewOpen: previewOpenProp,
  onPreviewOpenChange,
}: {
  fields: StudioField[];
  selectedFieldId: string | null;
  onSelectField: (id: string) => void;
  onChange: (fields: StudioField[]) => void;
  previewLabel?: string;
  /** When set, the parent renders the Preview button and controls the modal. */
  previewOpen?: boolean;
  onPreviewOpenChange?: (open: boolean) => void;
}) {
  const [modalOpen, setModalOpen] = useState(false);
  const [previewOpenState, setPreviewOpenState] = useState(false);
  const previewOpen = previewOpenProp ?? previewOpenState;
  function setPreviewOpen(open: boolean) {
    onPreviewOpenChange?.(open);
    if (previewOpenProp === undefined) setPreviewOpenState(open);
  }
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<FieldDraft>(emptyDraft);
  const [formError, setFormError] = useState('');
  const [autoKeyFromLabel, setAutoKeyFromLabel] = useState(true);
  const datasetsQuery = useQuery({
    queryKey: ['datasets'],
    queryFn: () => api<{ items: Dataset[] }>('/v1/datasets'),
  });
  const datasets = datasetsQuery.data?.items ?? [];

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
    const key = uniqueKey(slugify(draft.key || label, `field_${fields.length + 1}`), fields, editingId);
    const useDataset = draft.type === 'choice' && draft.selectionSource === 'dataset';
    const dataset = useDataset ? datasets.find((item) => item.code === draft.datasetCode) : undefined;
    if (useDataset && !dataset) {
      setFormError('Select a dataset for these selections.');
      return;
    }
    const datasetOptions = (dataset?.items ?? [])
      .filter((item) => item.active !== false && item.value && item.label)
      .map((item) => ({ value: item.value, label: item.label }));
    if (useDataset && datasetOptions.length === 0) {
      setFormError('That dataset has no selections yet.');
      return;
    }

    const nextValues: Pick<
      StudioField,
      | 'key'
      | 'label'
      | 'type'
      | 'required'
      | 'record'
      | 'uom'
      | 'min'
      | 'max'
      | 'options'
      | 'formula'
      | 'visibleWhen'
      | 'datasetCode'
      | 'content'
    > = {
      key,
      label,
      type: draft.type,
      required: draft.required,
      record: draft.record,
      uom: undefined,
      min: undefined,
      max: undefined,
      options: draft.type === 'choice' ? (dataset ? datasetOptions : draft.options) : undefined,
      datasetCode: dataset ? dataset.code : undefined,
      content: draft.type === 'caption' || draft.type === 'image' ? draft.content.trim() || undefined : undefined,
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

  function addElement(id: (typeof EASY_ELEMENTS)[number]['id']) {
    const element = EASY_ELEMENTS.find((item) => item.id === id);
    const base = newField(fields.length + 1);
    const isDataset = id === 'dataset';
    const only = datasets.length === 1 ? datasets[0] : undefined;
    const suggested =
      isDataset && only ? only.name : element?.label ?? 'Field';
    const label = nextLabel(suggested, fields);
    const activeItems = (only?.items ?? []).filter((item) => item.active !== false && item.value && item.label);
    setEditingId(null);
    setDraft({
      ...emptyDraft(),
      label,
      key: slugify(label, base.key),
      type: isDataset ? 'choice' : id,
      record: id === 'caption' || id === 'image' || id === 'line' ? false : true,
      selectionSource: isDataset ? 'dataset' : 'options',
      datasetCode: isDataset ? only?.code ?? datasets[0]?.code ?? '' : '',
    });
    setAutoKeyFromLabel(true);
    setFormError(
      isDataset && datasets.length === 0
        ? 'No datasets yet. Create them under Configuration → Datasets.'
        : isDataset && only && activeItems.length === 0
          ? 'That dataset has no selections yet.'
          : '',
    );
    setModalOpen(true);
  }

  function deleteEditingField() {
    if (!editingId) return;
    onChange(fields.filter((field) => field.id !== editingId));
    onSelectField('');
    closeModal();
  }

  return (
    <>
      <div className="flex h-full min-h-[32rem] flex-col gap-4 md:flex-row">
        <section className="order-2 flex min-h-0 w-full min-w-0 flex-1 flex-col md:max-w-[50%]">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h2 className="border-l-4 border-[var(--color-brand)] pl-2 text-xl font-bold tracking-tight text-[var(--color-ink)]">
              Form
            </h2>
            {onPreviewOpenChange ? null : (
              <Button type="button" variant="secondary" onClick={() => setPreviewOpen(true)}>
                <PhoneIcon />
                Preview
              </Button>
            )}
          </div>
          <div className="min-h-0 flex-1 overflow-auto">
            {fields.length === 0 ? (
              <p className="px-1 py-2 text-sm text-[var(--color-muted)]">No fields yet. Add an element from the left.</p>
            ) : (
              <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
                <SortableContext items={fields.map((field) => field.id)} strategy={verticalListSortingStrategy}>
                  <div className="flex flex-col gap-3">
                    {fields.map((field) => (
                      <FieldRow
                        key={field.id}
                        field={field}
                        active={field.id === selectedFieldId}
                        onSelect={() => openEditField(field)}
                        onDelete={() => {
                          onChange(fields.filter((item) => item.id !== field.id));
                          if (selectedFieldId === field.id) onSelectField('');
                        }}
                      />
                    ))}
                  </div>
                </SortableContext>
              </DndContext>
            )}
          </div>
        </section>
        <section className="order-1 flex w-full shrink-0 flex-col md:w-44">
          <h2 className="mb-3 border-l-4 border-[var(--color-brand)] pl-2 text-xl font-bold tracking-tight text-[var(--color-ink)]">
            Elements
          </h2>
          <div className="flex flex-col gap-0.5">
            {EASY_ELEMENTS.map((element) => (
              <button
                key={element.id}
                type="button"
                className="flex h-9 w-full items-center gap-2.5 rounded-md px-2 text-left text-sm text-[var(--color-ink)] transition-colors hover:bg-[var(--color-bg)]"
                onClick={() => addElement(element.id)}
              >
                <element.Icon />
                <span className="truncate">{element.label}</span>
              </button>
            ))}
          </div>
        </section>
      </div>

      <Modal
        open={previewOpen}
        title="Phone preview"
        onOpenChange={setPreviewOpen}
        style={{ width: 'min(420px, 92vw)' }}
      >
        <PhoneFormPreview heading={previewLabel} fields={fields} />
      </Modal>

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
              datasets={datasets}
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
