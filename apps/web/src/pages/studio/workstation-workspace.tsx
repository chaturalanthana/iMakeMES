import { useEffect, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { LiveSearchItem, StudioField } from '@imake/shared';
import { Button, DocumentEditorLayout, FormField, LiveSearchCombobox, Modal, Switch, TextInput } from '@imake/ui';
import QRCode from 'qrcode';
import { api } from '../../api.js';
import { CancelIcon, CopyIcon, PhoneIcon, PlusIcon, QrIcon, SaveIcon, TrashIcon } from '../../ui-icons.js';
import { WarehouseAssignTree } from '../warehouse-assign-tree.js';
import type { WarehouseNode } from '../warehouse-hierarchy.js';
import {
  loadDesignBoard,
  publishMachineBinding,
  syncDesignBoardToApi,
  type DesignBoardScope,
} from './design-board.js';
import { FormBuilder } from './form-builder.js';
import {
  clampMachineLayout,
  MachineLayoutArtboard,
  nextFreeMachineLayout,
  resolveMachineLayout,
} from './machine-layout-artboard.js';
import { QrStickerDesigner } from './sticker/qr-sticker-designer.js';
import {
  getDefaultStickerDesign,
  parseStickerDesign,
  type StickerDesign,
} from './sticker/sticker-design.js';
import { searchUoms, uomItem, upsertUom } from './uom-catalog.js';

export type UomConversionRow = {
  id: string;
  fromUom: string;
  toUom: string;
  factor: string;
};

export type QcGate = {
  id: string;
  code: string;
  name: string;
};

/** Position/size of a machine on the floor-layout artboard (virtual 960×600 floor). */
export type MachineLayout = {
  x: number;
  y: number;
  w: number;
  h: number;
  /** Clockwise rotation in degrees (0–359). */
  rotation?: number;
};

export type WorkstationMachine = {
  id: string;
  code: string;
  name: string;
  description: string;
  layout?: MachineLayout;
};

export type WorkstationConfig = {
  code: string;
  name: string;
  description: string;
  uom: string;
  uomConversions: UomConversionRow[];
  warehouseIds: string[];
  stickerDesign: StickerDesign;
  qcGates: QcGate[];
  machines: WorkstationMachine[];
  inForm: StudioField[];
  outForm: StudioField[];
  inFormActive: boolean;
  outFormActive: boolean;
};

export type WorkstationSection =
  | 'details'
  | 'warehouses'
  | 'uom'
  | 'sticker'
  | 'qc'
  | 'machines'
  | 'forms';

export type FormBuilderTab = 'in' | 'out';

export const WORKSTATION_SECTION_SLUG: Record<WorkstationSection, string> = {
  details: 'details',
  machines: 'machines',
  forms: 'form-builder',
  warehouses: 'warehouses',
  uom: 'uom-conversions',
  sticker: 'qr-sticker',
  qc: 'qc-gates',
};

const SLUG_TO_SECTION = Object.fromEntries(
  Object.entries(WORKSTATION_SECTION_SLUG).map(([section, slug]) => [slug, section]),
) as Record<string, WorkstationSection>;

export function workstationSectionFromSlug(slug: string | undefined): WorkstationSection | null {
  if (!slug) return 'details';
  if (slug === 'in-form' || slug === 'out-form') return 'forms';
  return SLUG_TO_SECTION[slug] ?? null;
}

export function formBuilderTabFromSlug(slug: string | undefined, tabParam?: string | null): FormBuilderTab {
  if (slug === 'out-form' || tabParam === 'out') return 'out';
  if (slug === 'in-form' || tabParam === 'in') return 'in';
  return tabParam === 'out' ? 'out' : 'in';
}

const NAV: { id: WorkstationSection; label: string }[] = [
  { id: 'details', label: 'Details' },
  { id: 'machines', label: 'Machines' },
  { id: 'forms', label: 'Form builder' },
  { id: 'warehouses', label: 'Warehouses' },
  { id: 'uom', label: 'UOM conversions' },
  { id: 'sticker', label: 'QR sticker' },
  { id: 'qc', label: 'QC gates' },
];

function qcGateCode(used: Set<string>): string {
  let seq = 1;
  let code = `QC-${String(seq).padStart(2, '0')}`;
  while (used.has(code)) {
    seq += 1;
    code = `QC-${String(seq).padStart(2, '0')}`;
  }
  return code;
}

function machineCode(workstationCode: string, used: Set<string>): string {
  const prefix = workstationCode.trim().toUpperCase() || 'WS';
  let seq = 1;
  let code = `${prefix}-M${String(seq).padStart(2, '0')}`;
  while (used.has(code)) {
    seq += 1;
    code = `${prefix}-M${String(seq).padStart(2, '0')}`;
  }
  return code;
}

function MachineGlyph() {
  return (
    <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
      <rect x="3.5" y="7" width="17" height="11" rx="2" />
      <path d="M7 7V5.5A1.5 1.5 0 0 1 8.5 4h7A1.5 1.5 0 0 1 17 5.5V7" strokeLinecap="round" />
      <circle cx="9" cy="12.5" r="1.4" />
      <circle cx="15" cy="12.5" r="1.4" />
      <path d="M8 18v1.5M16 18v1.5" strokeLinecap="round" />
    </svg>
  );
}

/** Payload scanned by the operator app to bind a device to this machine. */
export function machineQrPayload(code: string): string {
  return `imake://machine/${encodeURIComponent(code.trim())}`;
}

function MachineQrImage({ value }: { value: string }) {
  const [src, setSrc] = useState('');

  useEffect(() => {
    let cancelled = false;
    void QRCode.toDataURL(value, {
      errorCorrectionLevel: 'M',
      margin: 2,
      width: 280,
      color: { dark: '#111111', light: '#ffffff' },
    }).then((url) => {
      if (!cancelled) setSrc(url);
    });
    return () => {
      cancelled = true;
    };
  }, [value]);

  if (!src) {
    return (
      <div className="flex h-[280px] w-[280px] items-center justify-center rounded-[var(--radius-sm)] bg-[var(--color-canvas)] text-sm text-[var(--color-muted)]">
        Generating…
      </div>
    );
  }

  return <img src={src} alt="" width={280} height={280} className="rounded-[var(--radius-sm)]" draggable={false} />;
}

const sheetInputClass =
  '!h-12 !rounded-none !border-0 !bg-transparent !px-3.5 !shadow-none focus:!ring-0 focus:!shadow-[inset_0_0_0_2px_var(--color-brand)]';

function newConversionRow(): UomConversionRow {
  return {
    id: `uom_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    fromUom: '',
    toUom: '',
    factor: '1',
  };
}

function UomCell({
  rowId,
  field,
  value,
  placeholder,
  catalogTick,
  onPick,
  onCreate,
}: {
  rowId: string;
  field: 'fromUom' | 'toUom';
  value: string;
  placeholder: string;
  catalogTick: number;
  onPick: (rowId: string, field: 'fromUom' | 'toUom', code: string) => void;
  onCreate: (rowId: string, field: 'fromUom' | 'toUom', query: string) => void;
}) {
  const selected: LiveSearchItem | null = value ? uomItem(value) : null;
  return (
    <LiveSearchCombobox
      key={`${rowId}-${field}-${catalogTick}-${value}`}
      value={selected}
      onChange={(item) => onPick(rowId, field, item?.id ?? '')}
      search={async (query) => {
        void catalogTick;
        return searchUoms(query);
      }}
      placeholder={placeholder}
      prefetchEmpty
      allowClear
      createLabel="Add UOM"
      onCreate={(query) => onCreate(rowId, field, query)}
      inputClassName={sheetInputClass}
      className="w-full"
    />
  );
}

export function WorkstationWorkspace({
  open,
  workstation,
  boardScope = null,
  section: sectionProp,
  onSectionChange,
  formTab: formTabProp,
  onFormTabChange,
  breadcrumb,
  onClose,
  onSave,
}: {
  open: boolean;
  workstation: WorkstationConfig | null;
  boardScope?: DesignBoardScope | null;
  section?: WorkstationSection;
  onSectionChange?: (section: WorkstationSection) => void;
  formTab?: FormBuilderTab;
  onFormTabChange?: (tab: FormBuilderTab) => void;
  breadcrumb?: ReactNode;
  onClose: () => void;
  onSave: (next: WorkstationConfig) => void;
}) {
  const [sectionState, setSectionState] = useState<WorkstationSection>('details');
  const [formTabState, setFormTabState] = useState<FormBuilderTab>('in');
  const [formPreviewOpen, setFormPreviewOpen] = useState(false);
  const section = sectionProp ?? sectionState;
  const formTab = formTabProp ?? formTabState;
  function setSection(next: WorkstationSection) {
    onSectionChange?.(next);
    if (sectionProp === undefined) setSectionState(next);
  }
  function setFormTab(next: FormBuilderTab) {
    onFormTabChange?.(next);
    if (formTabProp === undefined) setFormTabState(next);
  }
  const [draft, setDraft] = useState<WorkstationConfig | null>(null);
  const [error, setError] = useState('');
  const [uomTick, setUomTick] = useState(0);
  const [createUomOpen, setCreateUomOpen] = useState(false);
  const [createUomTarget, setCreateUomTarget] = useState<
    | { kind: 'details'; query: string }
    | { kind: 'conversion'; rowId: string; field: 'fromUom' | 'toUom'; query: string }
    | null
  >(null);
  const [newUomCode, setNewUomCode] = useState('');
  const [newUomName, setNewUomName] = useState('');
  const [newUomError, setNewUomError] = useState('');
  const [createQcOpen, setCreateQcOpen] = useState(false);
  const [newQcName, setNewQcName] = useState('');
  const [newQcError, setNewQcError] = useState('');
  const [createMachineOpen, setCreateMachineOpen] = useState(false);
  const [newMachineName, setNewMachineName] = useState('');
  const [newMachineDescription, setNewMachineDescription] = useState('');
  const [newMachineError, setNewMachineError] = useState('');
  const [pendingMachineLayout, setPendingMachineLayout] = useState<MachineLayout | null>(null);
  const [editMachine, setEditMachine] = useState<WorkstationMachine | null>(null);
  const [editMachineName, setEditMachineName] = useState('');
  const [editMachineDescription, setEditMachineDescription] = useState('');
  const [editMachineError, setEditMachineError] = useState('');
  const [qrMachine, setQrMachine] = useState<WorkstationMachine | null>(null);
  const [qrSyncError, setQrSyncError] = useState('');
  const [qrSyncing, setQrSyncing] = useState(false);
  const [selectedInFieldId, setSelectedInFieldId] = useState<string | null>(null);
  const [selectedOutFieldId, setSelectedOutFieldId] = useState<string | null>(null);

  const warehouses = useQuery({
    queryKey: ['warehouses'],
    enabled: open,
    queryFn: () => api<{ items: WarehouseNode[] }>('/v1/locations?kind=warehouse'),
  });

  const workstationKey = open && workstation ? workstation.code : null;

  useEffect(() => {
    if (!open || !workstation) return;
    if (sectionProp === undefined) setSectionState('details');
    setDraft({
      ...workstation,
      uom: workstation.uom ?? '',
      uomConversions: workstation.uomConversions.map((row) => ({ ...row })),
      warehouseIds: [...(workstation.warehouseIds ?? [])],
      stickerDesign: parseStickerDesign(workstation.stickerDesign ?? getDefaultStickerDesign()),
      qcGates: (workstation.qcGates ?? []).map((gate) => ({ ...gate })),
      machines: (workstation.machines ?? []).map((machine) => ({ ...machine })),
      inForm: (workstation.inForm ?? []).map((field) => ({ ...field })),
      outForm: (workstation.outForm ?? []).map((field) => ({ ...field })),
      inFormActive: workstation.inFormActive !== false,
      outFormActive: workstation.outFormActive !== false,
    });
    setSelectedInFieldId(workstation.inForm?.[0]?.id ?? null);
    setSelectedOutFieldId(workstation.outForm?.[0]?.id ?? null);
    setError('');
    setCreateQcOpen(false);
    setNewQcName('');
    setNewQcError('');
    setCreateMachineOpen(false);
    setNewMachineName('');
    setNewMachineDescription('');
    setNewMachineError('');
    setPendingMachineLayout(null);
    setEditMachine(null);
    setEditMachineName('');
    setEditMachineDescription('');
    setEditMachineError('');
    setQrMachine(null);
    setQrSyncError('');
    setQrSyncing(false);
    // Re-load only when opening or switching workstation — not after each auto-save / section change.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional: workstation object updates from persist must not remount the form
  }, [open, workstationKey]);

  useEffect(() => {
    if (!qrMachine || !boardScope || !draft) return;
    let cancelled = false;
    setQrSyncing(true);
    setQrSyncError('');
    void (async () => {
      const board = loadDesignBoard(boardScope);
      await syncDesignBoardToApi(board.nodes, board.edges, boardScope);
      await publishMachineBinding(boardScope, draft, qrMachine);
    })()
      .catch((error: Error) => {
        if (!cancelled) setQrSyncError(error.message || 'Could not publish machine for scanning');
      })
      .finally(() => {
        if (!cancelled) setQrSyncing(false);
      });
    return () => {
      cancelled = true;
    };
  }, [qrMachine, boardScope, draft]);

  if (!open || !draft) return null;

  const currentDraft = draft;
  const autoSaveSection = section === 'qc' || section === 'forms' || section === 'machines';

  function persist(next: WorkstationConfig) {
    setDraft(next);
    onSave(next);
    setError('');
  }

  function patchRow(rowId: string, patch: Partial<UomConversionRow>) {
    setDraft((current) => {
      if (!current) return current;
      return {
        ...current,
        uomConversions: current.uomConversions.map((row) =>
          row.id === rowId ? { ...row, ...patch } : row,
        ),
      };
    });
  }

  function openCreateUom(rowId: string, field: 'fromUom' | 'toUom', query: string) {
    setCreateUomTarget({ kind: 'conversion', rowId, field, query });
    setNewUomCode(query.trim().toUpperCase());
    setNewUomName(query.trim());
    setNewUomError('');
    setCreateUomOpen(true);
  }

  function openCreateDetailUom(query: string) {
    setCreateUomTarget({ kind: 'details', query });
    setNewUomCode(query.trim().toUpperCase());
    setNewUomName(query.trim());
    setNewUomError('');
    setCreateUomOpen(true);
  }

  function saveNewUom() {
    const code = newUomCode.trim().toUpperCase();
    const name = newUomName.trim();
    if (!code) {
      setNewUomError('Code is required.');
      return;
    }
    if (!/^[A-Z0-9]{1,16}$/.test(code)) {
      setNewUomError('Use a short code like KG, G, or PCS.');
      return;
    }
    upsertUom({ code, name: name || code });
    setUomTick((tick) => tick + 1);
    if (createUomTarget?.kind === 'conversion') {
      patchRow(createUomTarget.rowId, { [createUomTarget.field]: code });
    } else if (createUomTarget?.kind === 'details') {
      setDraft((current) => (current ? { ...current, uom: code } : current));
    }
    setCreateUomOpen(false);
    setCreateUomTarget(null);
  }

  function saveDetails() {
    const name = currentDraft.name.trim();
    if (!name) {
      setError('Name is required.');
      return;
    }
    if (!currentDraft.uom.trim()) {
      setError('UOM is required.');
      return;
    }
    const next: WorkstationConfig = {
      ...currentDraft,
      name,
      description: currentDraft.description.trim(),
      uom: currentDraft.uom.trim().toUpperCase(),
    };
    setDraft(next);
    onSave(next);
    setError('');
  }

  function saveWarehouses() {
    if (currentDraft.warehouseIds.length < 1) {
      setError('Assign at least one warehouse.');
      return;
    }
    onSave(currentDraft);
    setError('');
  }

  function saveUom() {
    for (const row of currentDraft.uomConversions) {
      if (!row.fromUom.trim() || !row.toUom.trim() || !row.factor.trim()) {
        setError('Each conversion needs from, to, and factor.');
        return;
      }
      if (!/^\d+(\.\d+)?$/.test(row.factor.trim())) {
        setError('Factor must be a decimal number.');
        return;
      }
    }
    const next: WorkstationConfig = {
      ...currentDraft,
      uomConversions: currentDraft.uomConversions.map((row) => ({
        ...row,
        fromUom: row.fromUom.trim().toUpperCase(),
        toUom: row.toUom.trim().toUpperCase(),
        factor: row.factor.trim(),
      })),
    };
    setDraft(next);
    onSave(next);
    setError('');
  }

  function saveSticker() {
    onSave(currentDraft);
    setError('');
  }

  function openCreateQc() {
    setNewQcName('');
    setNewQcError('');
    setCreateQcOpen(true);
  }

  function saveNewQcGate() {
    const name = newQcName.trim();
    if (!name) {
      setNewQcError('Name is required.');
      return;
    }
    const used = new Set(currentDraft.qcGates.map((gate) => gate.code));
    const code = qcGateCode(used);
    const gate: QcGate = {
      id: `qc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      code,
      name,
    };
    persist({ ...currentDraft, qcGates: [...currentDraft.qcGates, gate] });
    setCreateQcOpen(false);
    setNewQcName('');
    setNewQcError('');
  }

  function openCreateMachine(layout?: MachineLayout) {
    setNewMachineName('');
    setNewMachineDescription('');
    setNewMachineError('');
    setPendingMachineLayout(layout ?? null);
    setCreateMachineOpen(true);
  }

  function saveNewMachine() {
    const name = newMachineName.trim();
    if (!name) {
      setNewMachineError('Name is required.');
      return;
    }
    const used = new Set(currentDraft.machines.map((machine) => machine.code));
    const code = machineCode(currentDraft.code, used);
    const machine: WorkstationMachine = {
      id: `mch_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      code,
      name,
      description: newMachineDescription.trim(),
      layout: pendingMachineLayout ?? nextFreeMachineLayout(currentDraft.machines),
    };
    const next = { ...currentDraft, machines: [...currentDraft.machines, machine] };
    persist(next);
    if (boardScope) {
      void publishMachineBinding(boardScope, next, machine).catch(() => undefined);
    }
    setCreateMachineOpen(false);
    setNewMachineName('');
    setNewMachineDescription('');
    setNewMachineError('');
    setPendingMachineLayout(null);
  }

  function openEditMachine(machine: WorkstationMachine) {
    setEditMachine(machine);
    setEditMachineName(machine.name);
    setEditMachineDescription(machine.description);
    setEditMachineError('');
  }

  function saveEditMachine() {
    if (!editMachine) return;
    const name = editMachineName.trim();
    if (!name) {
      setEditMachineError('Name is required.');
      return;
    }
    const updated: WorkstationMachine = {
      ...editMachine,
      name,
      description: editMachineDescription.trim(),
    };
    const next = {
      ...currentDraft,
      machines: currentDraft.machines.map((machine) =>
        machine.id === updated.id ? updated : machine,
      ),
    };
    persist(next);
    if (boardScope) {
      void publishMachineBinding(boardScope, next, updated).catch(() => undefined);
    }
    setEditMachine(null);
    setEditMachineError('');
  }

  function duplicateMachine(
    machine: WorkstationMachine,
    layout: MachineLayout,
  ): WorkstationMachine | null {
    const used = new Set(currentDraft.machines.map((item) => item.code));
    const copy: WorkstationMachine = {
      id: `mch_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      code: machineCode(currentDraft.code, used),
      name: `${machine.name} copy`,
      description: machine.description,
      layout: clampMachineLayout({ ...layout, x: layout.x + 28, y: layout.y + 28 }),
    };
    const next = { ...currentDraft, machines: [...currentDraft.machines, copy] };
    persist(next);
    if (boardScope) {
      void publishMachineBinding(boardScope, next, copy).catch(() => undefined);
    }
    return copy;
  }

  function removeMachine(machine: WorkstationMachine) {
    persist({
      ...currentDraft,
      machines: currentDraft.machines.filter((item) => item.id !== machine.id),
    });
  }

  return (
    <>
      <DocumentEditorLayout
        open={open}
        title={draft.name || draft.code}
        back={breadcrumb}
        onClose={onClose}
        actions={
          autoSaveSection ? null : (
            <Button
              onClick={() => {
                if (section === 'details') saveDetails();
                else if (section === 'warehouses') saveWarehouses();
                else if (section === 'sticker') saveSticker();
                else saveUom();
              }}
            >
              Save
            </Button>
          )
        }
      >
        <div className="ibilz-master-workspace">
          <nav className="ibilz-master-workspace__nav" aria-label="Workstation settings">
            <p className="ibilz-master-workspace__nav-label">Workstation</p>
            <div className="ibilz-master-workspace__nav-list">
              {NAV.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`ibilz-master-workspace__nav-item${section === item.id ? ' is-active' : ''}`}
                  onClick={() => {
                    setSection(item.id);
                    setError('');
                  }}
                >
                  <span className="ibilz-master-workspace__nav-title">{item.label}</span>
                </button>
              ))}
            </div>
          </nav>

          <div className="ibilz-master-workspace__main">
            {section === 'details' ? (
              <div className="ibilz-master-form">
                <div className="ibilz-master-form__fields flex flex-col gap-4">
                  <FormField label="Code" htmlFor="ws-detail-code">
                    <TextInput id="ws-detail-code" value={draft.code} readOnly />
                  </FormField>
                  <FormField label="Name" htmlFor="ws-detail-name" required>
                    <TextInput
                      id="ws-detail-name"
                      value={draft.name}
                      onChange={(event) => setDraft({ ...draft, name: event.target.value })}
                    />
                  </FormField>
                  <FormField label="UOM" htmlFor="ws-detail-uom" required>
                    <LiveSearchCombobox
                      key={`ws-detail-uom-${uomTick}-${draft.uom}`}
                      value={draft.uom ? uomItem(draft.uom) : null}
                      onChange={(item) => {
                        setError('');
                        setDraft({ ...draft, uom: item?.id ?? '' });
                      }}
                      search={async (query) => {
                        void uomTick;
                        return searchUoms(query);
                      }}
                      placeholder="Select UOM"
                      prefetchEmpty
                      allowClear
                      createLabel="Add UOM"
                      onCreate={(query) => openCreateDetailUom(query)}
                      id="ws-detail-uom"
                    />
                  </FormField>
                  <FormField label="Description" htmlFor="ws-detail-description">
                    <textarea
                      id="ws-detail-description"
                      className="min-h-28 w-full rounded-[var(--radius-sm)] border border-[var(--color-line)] bg-[var(--color-surface)] px-3.5 py-2.5 text-[15px] outline-none transition-colors focus:border-[var(--color-brand)] focus:ring-2 focus:ring-[var(--color-brand)]/20"
                      value={draft.description}
                      onChange={(event) => setDraft({ ...draft, description: event.target.value })}
                    />
                  </FormField>
                  {error ? <p className="text-sm text-[var(--color-danger)]">{error}</p> : null}
                </div>
              </div>
            ) : section === 'forms' ? (
              <div className="flex h-full min-h-0 flex-col gap-4">
                <div className="ibilz-status-tabs w-full shrink-0">
                  {(
                    [
                      { id: 'in' as const, label: 'IN' },
                      { id: 'out' as const, label: 'OUT' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      className={`ibilz-status-tab${formTab === tab.id ? ' is-active' : ''}`}
                      onClick={() => setFormTab(tab.id)}
                    >
                      {tab.label}
                    </button>
                  ))}
                  <span className="ml-auto flex items-center gap-3 self-center pb-2">
                    <Button type="button" variant="secondary" onClick={() => setFormPreviewOpen(true)}>
                      <PhoneIcon />
                      Preview
                    </Button>
                    <Switch
                      id={`ws-form-${formTab}-active`}
                      checked={formTab === 'in' ? currentDraft.inFormActive : currentDraft.outFormActive}
                      onLabel="Active"
                      offLabel="Inactive"
                      onCheckedChange={(checked) =>
                        persist(
                          formTab === 'in'
                            ? { ...currentDraft, inFormActive: checked }
                            : { ...currentDraft, outFormActive: checked },
                        )
                      }
                    />
                  </span>
                </div>
                <div className="flex min-h-0 flex-1 flex-col">
                  {formTab === 'in' ? (
                    <FormBuilder
                      fields={currentDraft.inForm}
                      selectedFieldId={selectedInFieldId}
                      onSelectField={setSelectedInFieldId}
                      onChange={(inForm) => persist({ ...currentDraft, inForm })}
                      previewLabel="IN form"
                      previewOpen={formPreviewOpen}
                      onPreviewOpenChange={setFormPreviewOpen}
                    />
                  ) : (
                    <FormBuilder
                      fields={currentDraft.outForm}
                      selectedFieldId={selectedOutFieldId}
                      onSelectField={setSelectedOutFieldId}
                      onChange={(outForm) => persist({ ...currentDraft, outForm })}
                      previewLabel="OUT form"
                      previewOpen={formPreviewOpen}
                      onPreviewOpenChange={setFormPreviewOpen}
                    />
                  )}
                </div>
              </div>
            ) : section === 'machines' ? (
              <div className="ibilz-machine-board flex min-h-0 w-full flex-1 flex-col">
                <MachineLayoutArtboard
                  machines={currentDraft.machines}
                  onChange={(machines) => persist({ ...currentDraft, machines })}
                  onNewMachine={(layout) => openCreateMachine(layout)}
                  onEditMachine={openEditMachine}
                  onDuplicateMachine={duplicateMachine}
                  onRemoveMachine={removeMachine}
                  onQrMachine={setQrMachine}
                />
                {error ? <p className="mt-3 text-sm text-[var(--color-danger)]">{error}</p> : null}
              </div>
            ) : section === 'warehouses' ? (
              <div className="max-w-3xl">
                <h2 className="mb-4 text-base font-semibold">Warehouses</h2>
                <WarehouseAssignTree
                  items={warehouses.data?.items ?? []}
                  selectedIds={currentDraft.warehouseIds}
                  onSelectedChange={(warehouseIds) => {
                    setDraft({ ...currentDraft, warehouseIds });
                    setError('');
                  }}
                />
                {error ? <p className="mt-3 text-sm text-[var(--color-danger)]">{error}</p> : null}
              </div>
            ) : section === 'sticker' ? (
              <div className="ibilz-master-form" style={{ height: '100%', minHeight: 0 }}>
                <QrStickerDesigner
                  design={currentDraft.stickerDesign}
                  onChange={(stickerDesign) => {
                    setDraft({ ...currentDraft, stickerDesign });
                    setError('');
                  }}
                  preview={{
                    code: currentDraft.code,
                    name: currentDraft.name,
                    description: currentDraft.description,
                  }}
                />
              </div>
            ) : section === 'qc' ? (
              <div className="max-w-4xl">
                <div className="mb-4 flex items-center justify-between gap-3">
                  <h2 className="text-base font-semibold">QC gates</h2>
                  <Button variant="secondary" onClick={openCreateQc}>
                    <PlusIcon />
                    New QC gate
                  </Button>
                </div>
                {currentDraft.qcGates.length === 0 ? (
                  <p className="text-[15px] text-[var(--color-muted)]">No QC gates yet.</p>
                ) : (
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {currentDraft.qcGates.map((gate) => (
                      <article
                        key={gate.id}
                        className="rounded-[var(--radius-sm)] border border-[var(--color-line)] bg-[var(--color-surface)] p-4"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-base font-semibold text-[var(--color-ink)]">{gate.name}</p>
                            <p className="mt-1 text-sm font-medium text-[var(--color-muted)]">{gate.code}</p>
                          </div>
                          <button
                            type="button"
                            className="inline-flex shrink-0 items-center gap-1.5 text-sm text-[var(--color-muted)] hover:text-[var(--color-danger)]"
                            onClick={() =>
                              persist({
                                ...currentDraft,
                                qcGates: currentDraft.qcGates.filter((item) => item.id !== gate.id),
                              })
                            }
                          >
                            <TrashIcon />
                            Remove
                          </button>
                        </div>
                      </article>
                    ))}
                  </div>
                )}
                {error ? <p className="mt-3 text-sm text-[var(--color-danger)]">{error}</p> : null}
              </div>
            ) : (
              <div className="max-w-3xl">
                <div className="mb-4 flex items-center justify-between gap-3">
                  <h2 className="text-base font-semibold">UOM conversions</h2>
                  <Button
                    variant="secondary"
                    onClick={() =>
                      setDraft({
                        ...draft,
                        uomConversions: [...draft.uomConversions, newConversionRow()],
                      })
                    }
                  >
                    <PlusIcon />
                    Add row
                  </Button>
                </div>

                <div className="ibilz-parameter-table">
                  <table>
                    <colgroup>
                      <col style={{ width: '28%' }} />
                      <col style={{ width: '28%' }} />
                      <col style={{ width: '28%' }} />
                      <col style={{ width: '16%' }} />
                    </colgroup>
                    <thead>
                      <tr>
                        <th>From</th>
                        <th>To</th>
                        <th>Factor</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {draft.uomConversions.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="is-name">
                            <span className="text-[var(--color-muted)]">No conversions yet.</span>
                          </td>
                        </tr>
                      ) : (
                        draft.uomConversions.map((row) => (
                          <tr key={row.id}>
                            <td className="is-value">
                              <UomCell
                                rowId={row.id}
                                field="fromUom"
                                value={row.fromUom}
                                placeholder="KG"
                                catalogTick={uomTick}
                                onPick={(id, cell, code) => patchRow(id, { [cell]: code })}
                                onCreate={openCreateUom}
                              />
                            </td>
                            <td className="is-value">
                              <UomCell
                                rowId={row.id}
                                field="toUom"
                                value={row.toUom}
                                placeholder="G"
                                catalogTick={uomTick}
                                onPick={(id, cell, code) => patchRow(id, { [cell]: code })}
                                onCreate={openCreateUom}
                              />
                            </td>
                            <td className="is-value">
                              <TextInput
                                value={row.factor}
                                onChange={(event) => patchRow(row.id, { factor: event.target.value })}
                                placeholder="1000"
                                className={sheetInputClass}
                              />
                            </td>
                            <td className="is-value">
                              <button
                                type="button"
                                aria-label="Remove row"
                                title="Remove"
                                className="inline-flex h-9 w-9 items-center justify-center rounded-[var(--radius-sm)] text-[var(--color-danger)] transition-colors hover:bg-[rgb(220_38_38_/_0.1)]"
                                onClick={() =>
                                  setDraft({
                                    ...draft,
                                    uomConversions: draft.uomConversions.filter((item) => item.id !== row.id),
                                  })
                                }
                              >
                                <CancelIcon className="h-5 w-5 shrink-0" />
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
                {error ? <p className="mt-3 text-sm text-[var(--color-danger)]">{error}</p> : null}
              </div>
            )}
          </div>
        </div>
      </DocumentEditorLayout>

      <Modal
        open={createUomOpen}
        title="New UOM"
        scrollForm
        onOpenChange={(next) => {
          setCreateUomOpen(next);
          if (!next) setCreateUomTarget(null);
        }}
      >
        <form
          className="ibilz-modal-form"
          onSubmit={(event) => {
            event.preventDefault();
            saveNewUom();
          }}
        >
          <div className="ibilz-modal-form__scroll">
            <div className="flex flex-col gap-4">
              <FormField label="Code" htmlFor="new-uom-code" required error={newUomError || undefined}>
                <TextInput
                  id="new-uom-code"
                  value={newUomCode}
                  onChange={(event) => {
                    setNewUomError('');
                    setNewUomCode(event.target.value.toUpperCase());
                  }}
                  placeholder="KG"
                  autoFocus
                />
              </FormField>
              <FormField label="Name" htmlFor="new-uom-name" required>
                <TextInput
                  id="new-uom-name"
                  value={newUomName}
                  onChange={(event) => setNewUomName(event.target.value)}
                  placeholder="Kilogram"
                />
              </FormField>
            </div>
          </div>
          <div className="ibilz-modal-form__foot flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setCreateUomOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Save</Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={createQcOpen}
        title="New QC gate"
        scrollForm
        onOpenChange={(next) => {
          setCreateQcOpen(next);
          if (!next) {
            setNewQcName('');
            setNewQcError('');
          }
        }}
      >
        <form
          className="ibilz-modal-form"
          onSubmit={(event) => {
            event.preventDefault();
            saveNewQcGate();
          }}
        >
          <div className="ibilz-modal-form__scroll">
            <div className="flex flex-col gap-4">
              <FormField label="Name" htmlFor="new-qc-name" required error={newQcError || undefined}>
                <TextInput
                  id="new-qc-name"
                  value={newQcName}
                  onChange={(event) => {
                    setNewQcError('');
                    setNewQcName(event.target.value);
                  }}
                  placeholder="Incoming inspection"
                  autoFocus
                />
              </FormField>
            </div>
          </div>
          <div className="ibilz-modal-form__foot flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setCreateQcOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Save</Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={createMachineOpen}
        title="New machine"
        scrollForm
        onOpenChange={(next) => {
          setCreateMachineOpen(next);
          if (!next) {
            setNewMachineName('');
            setNewMachineDescription('');
            setNewMachineError('');
            setPendingMachineLayout(null);
          }
        }}
      >
        <form
          className="ibilz-modal-form"
          onSubmit={(event) => {
            event.preventDefault();
            saveNewMachine();
          }}
        >
          <div className="ibilz-modal-form__scroll">
            <div className="flex flex-col gap-4">
              <FormField label="Name" htmlFor="new-machine-name" required error={newMachineError || undefined}>
                <TextInput
                  id="new-machine-name"
                  value={newMachineName}
                  onChange={(event) => {
                    setNewMachineError('');
                    setNewMachineName(event.target.value);
                  }}
                  placeholder="Mixer line 1"
                  autoFocus
                />
              </FormField>
              <FormField label="Description" htmlFor="new-machine-description">
                <textarea
                  id="new-machine-description"
                  className="min-h-24 w-full rounded-[var(--radius-sm)] border border-[var(--color-line)] bg-[var(--color-surface)] px-3.5 py-2.5 text-[15px] outline-none transition-colors focus:border-[var(--color-brand)] focus:ring-2 focus:ring-[var(--color-brand)]/20"
                  value={newMachineDescription}
                  onChange={(event) => setNewMachineDescription(event.target.value)}
                />
              </FormField>
            </div>
          </div>
          <div className="ibilz-modal-form__foot flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setCreateMachineOpen(false)}>
              <CancelIcon />
              Cancel
            </Button>
            <Button type="submit">
              <SaveIcon />
              Save
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(editMachine)}
        title={editMachine ? `Machine · ${editMachine.code}` : 'Machine'}
        scrollForm
        onOpenChange={(next) => {
          if (!next) {
            setEditMachine(null);
            setEditMachineError('');
          }
        }}
      >
        {editMachine ? (
          <form
            className="ibilz-modal-form"
            onSubmit={(event) => {
              event.preventDefault();
              saveEditMachine();
            }}
          >
            <div className="ibilz-modal-form__scroll">
              <div className="flex flex-col gap-4">
                <div className="flex items-center gap-3">
                  <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[rgb(118_184_82_/_0.12)] text-[var(--color-brand-strong)]">
                    <MachineGlyph />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-[var(--color-ink)]">{editMachine.name}</p>
                    <p className="text-xs font-medium text-[var(--color-muted)]">
                      {editMachine.code} · drag it on the floor plan to reposition
                    </p>
                  </div>
                </div>
                <FormField label="Code" htmlFor="edit-machine-code">
                  <TextInput id="edit-machine-code" value={editMachine.code} readOnly />
                </FormField>
                <FormField label="Name" htmlFor="edit-machine-name" required error={editMachineError || undefined}>
                  <TextInput
                    id="edit-machine-name"
                    value={editMachineName}
                    onChange={(event) => {
                      setEditMachineError('');
                      setEditMachineName(event.target.value);
                    }}
                    placeholder="Mixer line 1"
                    autoFocus
                  />
                </FormField>
                <FormField label="Description" htmlFor="edit-machine-description">
                  <textarea
                    id="edit-machine-description"
                    className="min-h-24 w-full rounded-[var(--radius-sm)] border border-[var(--color-line)] bg-[var(--color-surface)] px-3.5 py-2.5 text-[15px] outline-none transition-colors focus:border-[var(--color-brand)] focus:ring-2 focus:ring-[var(--color-brand)]/20"
                    value={editMachineDescription}
                    onChange={(event) => setEditMachineDescription(event.target.value)}
                  />
                </FormField>
              </div>
            </div>
            <div className="ibilz-modal-form__foot flex items-center gap-2">
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  const source = editMachine;
                  const index = currentDraft.machines.findIndex(
                    (machine) => machine.id === source.id,
                  );
                  const layoutMachine =
                    currentDraft.machines.find((machine) => machine.id === source.id) ?? source;
                  setEditMachine(null);
                  duplicateMachine(
                    layoutMachine,
                    resolveMachineLayout(layoutMachine, Math.max(0, index)),
                  );
                }}
              >
                <CopyIcon />
                Duplicate
              </Button>
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  const source = editMachine;
                  setEditMachine(null);
                  setQrMachine(source);
                }}
              >
                <QrIcon />
                QR code
              </Button>
              <span className="flex-1" />
              <Button type="button" variant="secondary" onClick={() => setEditMachine(null)}>
                <CancelIcon />
                Cancel
              </Button>
              <Button type="submit">
                <SaveIcon />
                Save
              </Button>
            </div>
          </form>
        ) : null}
      </Modal>

      <Modal
        open={Boolean(qrMachine)}
        title={qrMachine ? `Machine QR · ${qrMachine.code}` : 'Machine QR'}
        onOpenChange={(next) => {
          if (!next) setQrMachine(null);
        }}
        className="w-[min(420px,92vw)]"
      >
        {qrMachine ? (
          <div className="flex flex-col items-center gap-4 text-center">
            <div className="rounded-[var(--radius-md)] border border-[var(--color-line)] bg-white p-4">
              <MachineQrImage value={machineQrPayload(qrMachine.code)} />
            </div>
            <div className="min-w-0">
              <p className="text-lg font-semibold text-[var(--color-ink)]">{qrMachine.name}</p>
              <p className="mt-1 text-sm font-medium tracking-wide text-[var(--color-muted)]">{qrMachine.code}</p>
              <p className="mt-1 text-sm text-[var(--color-muted)]">Workstation · {currentDraft.name}</p>
            </div>
            {qrSyncing ? (
              <p className="text-sm text-[var(--color-muted)]">Publishing machine link…</p>
            ) : qrSyncError ? (
              <p className="text-sm text-[var(--color-danger)]">{qrSyncError}</p>
            ) : (
              <p className="text-sm text-[var(--color-brand-strong)]">Linked for operator scanning</p>
            )}
            <Button type="button" variant="secondary" onClick={() => setQrMachine(null)}>
              <CancelIcon />
              Close
            </Button>
          </div>
        ) : null}
      </Modal>
    </>
  );
}
