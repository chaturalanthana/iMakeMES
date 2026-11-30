import type { StudioField } from '@imake/shared';
import type { Edge, Node } from '@xyflow/react';
import { api } from '../../api.js';
import {
  getDefaultStickerDesign,
  parseStickerDesign,
} from './sticker/sticker-design.js';
import type {
  QcGate,
  UomConversionRow,
  WorkstationConfig,
  WorkstationMachine,
} from './workstation-workspace.js';

export const DESIGN_BOARD_STORAGE_KEY = 'imake.studio.design-board';

export function designBoardStorageKey(productGroupId?: string | null) {
  const id = productGroupId?.trim();
  return id ? `${DESIGN_BOARD_STORAGE_KEY}.${id}` : DESIGN_BOARD_STORAGE_KEY;
}

export type ShopfloorEdgeData = {
  qcGateIds: string[];
};

export type WorkstationArtboardData = WorkstationConfig & {
  linkingOut?: boolean;
  canAcceptIn?: boolean;
  onOutClick?: () => void;
  onInClick?: () => void;
};

export type DesignBoard = {
  nodes: Node<WorkstationArtboardData>[];
  edges: Edge<ShopfloorEdgeData>[];
};

function parseStudioFields(value: unknown): StudioField[] {
  if (!Array.isArray(value)) return [];
  return value as StudioField[];
}

function parseWorkstationData(raw: Partial<WorkstationArtboardData> | undefined, fallbackId: string): WorkstationConfig {
  return {
    code: raw?.code ?? fallbackId,
    name: raw?.name ?? fallbackId,
    description: raw?.description ?? '',
    uom: raw?.uom ?? '',
    uomConversions: (raw?.uomConversions ?? []) as UomConversionRow[],
    warehouseIds: raw?.warehouseIds ?? [],
    stickerDesign: parseStickerDesign(raw?.stickerDesign ?? getDefaultStickerDesign()),
    qcGates: ((raw?.qcGates ?? []) as QcGate[]).map((gate) => ({
      id: gate.id,
      code: gate.code,
      name: gate.name,
    })),
    machines: ((raw?.machines ?? []) as WorkstationMachine[]).map((machine) => ({
      id: machine.id,
      code: machine.code,
      name: machine.name,
      description: machine.description ?? '',
    })),
    inForm: parseStudioFields(raw?.inForm),
    outForm: parseStudioFields(raw?.outForm),
    inFormActive: raw?.inFormActive !== false,
    outFormActive: raw?.outFormActive !== false,
  };
}

export function loadDesignBoard(productGroupId?: string | null): DesignBoard {
  try {
    const raw = localStorage.getItem(designBoardStorageKey(productGroupId));
    if (!raw) return { nodes: [], edges: [] };
    const parsed = JSON.parse(raw) as DesignBoard;
    return {
      nodes: (parsed.nodes ?? []).map((node) => ({
        ...node,
        type: 'workstation',
        selected: false,
        dragging: false,
        data: parseWorkstationData(node.data, node.id),
      })),
      edges: (parsed.edges ?? [])
        .filter((edge) => {
          const sourceOk = !edge.sourceHandle || edge.sourceHandle === 'out' || edge.sourceHandle === 'right';
          const targetOk = !edge.targetHandle || edge.targetHandle === 'in' || edge.targetHandle === 'left';
          return sourceOk && targetOk;
        })
        .map((edge) => {
          const data = (edge.data ?? {}) as Partial<ShopfloorEdgeData>;
          return {
            ...edge,
            selected: false,
            sourceHandle: 'out' as const,
            targetHandle: 'in' as const,
            data: {
              qcGateIds: Array.isArray(data.qcGateIds) ? data.qcGateIds.map(String) : [],
            },
          };
        }),
    };
  } catch {
    return { nodes: [], edges: [] };
  }
}

function serializeDesignBoard(
  nodes: Node<WorkstationArtboardData>[],
  edges: Edge<ShopfloorEdgeData>[],
): DesignBoard {
  return {
    nodes: nodes.map(({ id, type, position, data }) => ({
      id,
      type: type ?? 'workstation',
      position,
      data: {
        code: data.code,
        name: data.name,
        description: data.description,
        uom: data.uom,
        uomConversions: data.uomConversions,
        warehouseIds: data.warehouseIds,
        stickerDesign: data.stickerDesign,
        qcGates: data.qcGates,
        machines: data.machines,
        inForm: data.inForm ?? [],
        outForm: data.outForm ?? [],
        inFormActive: data.inFormActive !== false,
        outFormActive: data.outFormActive !== false,
      },
    })),
    edges: edges.map(({ id, source, target, sourceHandle, targetHandle, style, markerEnd, data, label }) => ({
      id,
      source,
      target,
      sourceHandle: sourceHandle ?? null,
      targetHandle: targetHandle ?? null,
      label: label ?? undefined,
      data: {
        qcGateIds: data?.qcGateIds ?? [],
      },
      style,
      markerEnd,
    })),
  };
}

function countMachines(board: DesignBoard) {
  return board.nodes.reduce((total, node) => total + (node.data.machines?.length ?? 0), 0);
}

export async function syncDesignBoardToApi(
  nodes: Node<WorkstationArtboardData>[],
  edges: Edge<ShopfloorEdgeData>[],
  productGroupId?: string | null,
) {
  const payload = serializeDesignBoard(nodes, edges);
  localStorage.setItem(designBoardStorageKey(productGroupId), JSON.stringify(payload));
  const groupId = productGroupId?.trim();
  if (!groupId) return payload;
  await api(`/v1/studio/product-groups/${encodeURIComponent(groupId)}/design-board`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
  return payload;
}

export function saveDesignBoard(
  nodes: Node<WorkstationArtboardData>[],
  edges: Edge<ShopfloorEdgeData>[],
  productGroupId?: string | null,
) {
  const payload = serializeDesignBoard(nodes, edges);
  localStorage.setItem(designBoardStorageKey(productGroupId), JSON.stringify(payload));
  const groupId = productGroupId?.trim();
  if (groupId) {
    void syncDesignBoardToApi(nodes, edges, groupId).catch(() => {
      /* keep local board if API sync fails */
    });
  }
}

export async function publishMachineBinding(
  productGroupId: string,
  workstation: WorkstationConfig,
  machine: WorkstationMachine,
) {
  await api(`/v1/operator/machines/${encodeURIComponent(machine.code)}`, {
    method: 'PUT',
    body: JSON.stringify({
      productGroupId,
      machine,
      workstation: {
        code: workstation.code,
        name: workstation.name,
        description: workstation.description,
        uom: workstation.uom,
        uomConversions: workstation.uomConversions,
        warehouseIds: workstation.warehouseIds,
        qcGates: workstation.qcGates,
        inForm: workstation.inForm,
        outForm: workstation.outForm,
        inFormActive: workstation.inFormActive !== false,
        outFormActive: workstation.outFormActive !== false,
      },
    }),
  });
}

export async function hydrateDesignBoardFromApi(productGroupId?: string | null): Promise<DesignBoard | null> {
  const groupId = productGroupId?.trim();
  if (!groupId) return null;
  try {
    const remote = await api<{ document: DesignBoard }>(
      `/v1/studio/product-groups/${encodeURIComponent(groupId)}/design-board`,
    );
    const document = remote.document ?? { nodes: [], edges: [] };
    const local = loadDesignBoard(groupId);
    const remoteBoard: DesignBoard = {
      nodes: (document.nodes ?? []).map((node) => ({
        ...node,
        type: 'workstation' as const,
        data: parseWorkstationData(node.data, node.id),
      })),
      edges: document.edges ?? [],
    };
    const remoteEmpty = remoteBoard.nodes.length === 0;
    const localRicher =
      local.nodes.length > remoteBoard.nodes.length || countMachines(local) > countMachines(remoteBoard);
    if (local.nodes.length > 0 && (remoteEmpty || localRicher)) {
      await syncDesignBoardToApi(local.nodes, local.edges, groupId).catch(() => undefined);
      return local;
    }
    if (!remoteEmpty) {
      localStorage.setItem(designBoardStorageKey(groupId), JSON.stringify(document));
      return loadDesignBoard(groupId);
    }
    return local;
  } catch {
    return null;
  }
}

export function getWorkstationFromBoard(
  code: string,
  productGroupId?: string | null,
): WorkstationConfig | null {
  const board = loadDesignBoard(productGroupId);
  const node = board.nodes.find((item) => item.id === code || item.data.code === code);
  if (!node) return null;
  return parseWorkstationData(node.data, node.id);
}

export function upsertWorkstationOnBoard(
  next: WorkstationConfig,
  productGroupId?: string | null,
): boolean {
  const board = loadDesignBoard(productGroupId);
  let found = false;
  const nodes = board.nodes.map((node) => {
    if (node.id !== next.code && node.data.code !== next.code) return node;
    found = true;
    return {
      ...node,
      data: {
        ...node.data,
        code: next.code,
        name: next.name,
        description: next.description,
        uom: next.uom,
        uomConversions: next.uomConversions,
        warehouseIds: next.warehouseIds,
        stickerDesign: next.stickerDesign,
        qcGates: next.qcGates,
        machines: next.machines,
        inForm: next.inForm,
        outForm: next.outForm,
        inFormActive: next.inFormActive !== false,
        outFormActive: next.outFormActive !== false,
      },
    };
  });
  if (!found) return false;
  saveDesignBoard(nodes, board.edges, productGroupId);
  return true;
}

/** Prefer stable codes in URLs: /masters/factories/F1/product-groups/PANELS/studio/... */
export function studioPath(factoryCode: string, productGroupCode: string) {
  return `/masters/factories/${encodeURIComponent(factoryCode)}/product-groups/${encodeURIComponent(productGroupCode)}/studio`;
}

export function workstationPath(
  factoryCode: string,
  productGroupCode: string,
  code: string,
  sectionSlug = 'details',
) {
  return `${studioPath(factoryCode, productGroupCode)}/workstations/${encodeURIComponent(code)}/${sectionSlug}`;
}

export function factorySectionPath(factoryCode: string, section = 'product-groups') {
  return `/masters/factories/${encodeURIComponent(factoryCode)}/${section}`;
}

export function matchByIdOrCode<T extends { id: string; code: string }>(
  items: T[] | undefined,
  key: string,
): T | null {
  const needle = key.trim();
  if (!needle || !items?.length) return null;
  return items.find((item) => item.id === needle || item.code === needle) ?? null;
}

export function looksLikeUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value.trim(),
  );
}
