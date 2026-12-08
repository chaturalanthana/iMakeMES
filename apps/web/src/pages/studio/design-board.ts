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

export type DesignBoardScope = {
  factoryId: string;
  productGroupId: string;
};

export function designBoardStorageKey(scope?: DesignBoardScope | null) {
  const factoryId = scope?.factoryId?.trim();
  const groupId = scope?.productGroupId?.trim();
  if (factoryId && groupId) return `${DESIGN_BOARD_STORAGE_KEY}.${factoryId}.${groupId}`;
  return DESIGN_BOARD_STORAGE_KEY;
}

function designBoardApiPath(scope: DesignBoardScope) {
  return `/v1/factories/${encodeURIComponent(scope.factoryId)}/product-groups/${encodeURIComponent(scope.productGroupId)}/design-board`;
}

function normalizeScope(scope?: DesignBoardScope | null): DesignBoardScope | null {
  const factoryId = scope?.factoryId?.trim() ?? '';
  const productGroupId = scope?.productGroupId?.trim() ?? '';
  if (!factoryId || !productGroupId) return null;
  return { factoryId, productGroupId };
}

export type ShopfloorRoutePoint = { x: number; y: number };
/** @deprecated Legacy bend payload. */
export type ShopfloorRouteBend = ShopfloorRoutePoint;

export type ShopfloorEdgeData = {
  qcGateIds: string[];
  /** 0–1 position of the QC label along the connection path. */
  labelOffset?: number;
  /** Interior waypoints of a freeform curve between the ports. Empty array = direct curve. */
  routePoints?: ShopfloorRoutePoint[];
  /** @deprecated Migrated into routePoints. */
  routeOffset?: number;
  /** @deprecated Ignored. */
  routeBends?: ShopfloorRouteBend[];
  /** @deprecated Ignored. */
  routePoint?: ShopfloorRouteBend;
};

function isRouteBend(value: unknown): value is ShopfloorRouteBend {
  if (!value || typeof value !== 'object') return false;
  const point = value as { x?: unknown; y?: unknown };
  return (
    typeof point.x === 'number' &&
    typeof point.y === 'number' &&
    Number.isFinite(point.x) &&
    Number.isFinite(point.y)
  );
}

const MAX_ROUTE_POINTS = 8;

export function normalizeRoutePoints(value: unknown): ShopfloorRoutePoint[] | undefined {
  if (!Array.isArray(value)) return undefined;
  return value
    .filter(isRouteBend)
    .slice(0, MAX_ROUTE_POINTS)
    .map((point) => ({ x: point.x, y: point.y }));
}

/** Turn a legacy elbow offset into one midpoint when node positions are known. */
export function migrateRouteOffsetPoint(
  routeOffset: unknown,
  source: { x: number; y: number } | undefined,
  target: { x: number; y: number } | undefined,
): ShopfloorRoutePoint[] | undefined {
  if (typeof routeOffset !== 'number' || !Number.isFinite(routeOffset) || !source || !target) {
    return undefined;
  }
  const offset = Math.max(20, Math.min(320, routeOffset));
  const sourceX = source.x + 168;
  const sourceY = source.y + 28;
  const targetY = target.y + 28;
  return [{ x: sourceX + offset, y: (sourceY + targetY) / 2 }];
}

export const ARTBOARD_START_ID = 'artboard_start';
export const ARTBOARD_END_ID_PREFIX = 'artboard_end_';

export type WorkstationArtboardData = WorkstationConfig & {
  linkingOut?: boolean;
  canAcceptIn?: boolean;
  showQcCreate?: boolean;
  qcCreateError?: string;
  onOutClick?: () => void;
  onInClick?: () => void;
  onRemove?: () => void;
  onQcCreateSave?: (name: string) => void;
  onQcCreateCancel?: () => void;
};

export type DesignBoard = {
  nodes: Node<WorkstationArtboardData>[];
  edges: Edge<ShopfloorEdgeData>[];
};

export function isArtboardStartNode(node: { id?: string; type?: string | null }) {
  return node.type === 'start' || node.id === ARTBOARD_START_ID;
}

export function isArtboardEndNode(node: { id?: string; type?: string | null }) {
  return (
    node.type === 'end' ||
    Boolean(node.id && node.id.startsWith(ARTBOARD_END_ID_PREFIX))
  );
}

export function isArtboardFlowNode(node: { id?: string; type?: string | null }) {
  return isArtboardStartNode(node) || isArtboardEndNode(node);
}

export function isArtboardWorkstationNode(node: { id?: string; type?: string | null }) {
  return !isArtboardFlowNode(node);
}

function emptyFlowNodeData(name: string, code = ''): WorkstationArtboardData {
  return {
    code,
    name,
    description: '',
    uom: '',
    uomConversions: [],
    warehouseIds: [],
    stickerDesign: getDefaultStickerDesign(),
    qcGates: [],
    machines: [],
    inForm: [],
    outForm: [],
    inFormActive: false,
    outFormActive: false,
  };
}

export function createArtboardStartNode(position?: { x: number; y: number }): Node<WorkstationArtboardData> {
  return {
    id: ARTBOARD_START_ID,
    type: 'start',
    position: position ?? { x: 40, y: 120 },
    deletable: false,
    selectable: true,
    data: emptyFlowNodeData('Start'),
  };
}

export function nextArtboardEndCode(used: Set<string>) {
  let seq = 1;
  let code = `END-${String(seq).padStart(2, '0')}`;
  while (used.has(code)) {
    seq += 1;
    code = `END-${String(seq).padStart(2, '0')}`;
  }
  return code;
}

export function createArtboardEndNode(options?: {
  code?: string;
  name?: string;
  position?: { x: number; y: number };
}): Node<WorkstationArtboardData> {
  const code = (options?.code ?? 'END-01').trim() || 'END-01';
  return {
    id: `${ARTBOARD_END_ID_PREFIX}${code}`,
    type: 'end',
    position: options?.position ?? { x: 520, y: 120 },
    deletable: true,
    selectable: true,
    data: emptyFlowNodeData(options?.name?.trim() || 'End', code),
  };
}

function startEdgeTo(targetId: string): Edge<ShopfloorEdgeData> {
  return {
    id: `link_${ARTBOARD_START_ID}_${targetId}`,
    source: ARTBOARD_START_ID,
    target: targetId,
    sourceHandle: 'out',
    targetHandle: 'in',
    data: { qcGateIds: [] },
    selectable: true,
    deletable: true,
    interactionWidth: 28,
  };
}

/** Keep a Start element on every artboard and link it to the first root workstation. */
export function ensureArtboardStart(
  nodes: Node<WorkstationArtboardData>[],
  edges: Edge<ShopfloorEdgeData>[],
): DesignBoard {
  const workstations = nodes.filter(isArtboardWorkstationNode);
  const ends = nodes
    .filter(isArtboardEndNode)
    .map((node) => {
      const code =
        String(node.data?.code ?? '').trim() ||
        String(node.id ?? '').replace(ARTBOARD_END_ID_PREFIX, '') ||
        'END-01';
      return {
        ...node,
        id: node.id?.startsWith(ARTBOARD_END_ID_PREFIX)
          ? node.id
          : `${ARTBOARD_END_ID_PREFIX}${code}`,
        type: 'end' as const,
        deletable: true,
        data: {
          ...emptyFlowNodeData(String(node.data?.name ?? 'End').trim() || 'End', code),
        },
      };
    });
  const existingStart = nodes.find(isArtboardStartNode);
  let start: Node<WorkstationArtboardData>;
  if (existingStart) {
    start = {
      ...existingStart,
      id: ARTBOARD_START_ID,
      type: 'start',
      deletable: false,
      data: {
        ...emptyFlowNodeData('Start'),
        ...existingStart.data,
        code: '',
        name: 'Start',
      },
    };
  } else {
    const anchors = [...workstations, ...ends];
    const minX = anchors.length
      ? Math.min(...anchors.map((node) => node.position.x))
      : 280;
    const avgY = anchors.length
      ? anchors.reduce((sum, node) => sum + node.position.y, 0) / anchors.length
      : 120;
    start = createArtboardStartNode({
      x: Math.min(40, minX - 220),
      y: avgY,
    });
  }

  const linkableTargets = [...workstations, ...ends];
  const nextNodes = [start, ...workstations, ...ends];
  let nextEdges = edges.filter(
    (edge) =>
      (edge.source === ARTBOARD_START_ID ||
        workstations.some((node) => node.id === edge.source)) &&
      linkableTargets.some((node) => node.id === edge.target),
  );

  const hasStartOut = nextEdges.some((edge) => edge.source === ARTBOARD_START_ID);
  if (!hasStartOut && workstations.length > 0) {
    const incoming = new Set(
      nextEdges
        .filter((edge) => edge.source !== ARTBOARD_START_ID)
        .map((edge) => edge.target),
    );
    const roots = workstations
      .filter((node) => !incoming.has(node.id))
      .sort(
        (a, b) =>
          a.position.x - b.position.x ||
          a.position.y - b.position.y ||
          a.id.localeCompare(b.id),
      );
    const first = roots[0] ?? workstations[0];
    if (first) nextEdges = [...nextEdges, startEdgeTo(first.id)];
  }

  return { nodes: nextNodes, edges: nextEdges };
}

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
      ...(machine.layout &&
      Number.isFinite(machine.layout.x) &&
      Number.isFinite(machine.layout.y) &&
      Number.isFinite(machine.layout.w) &&
      Number.isFinite(machine.layout.h)
        ? {
            layout: {
              x: machine.layout.x,
              y: machine.layout.y,
              w: Math.max(24, machine.layout.w),
              h: Math.max(24, machine.layout.h),
              ...(typeof machine.layout.rotation === 'number' &&
              Number.isFinite(machine.layout.rotation)
                ? {
                    rotation:
                      ((machine.layout.rotation % 360) + 360) % 360,
                  }
                : {}),
            },
          }
        : {}),
    })),
    inForm: parseStudioFields(raw?.inForm),
    outForm: parseStudioFields(raw?.outForm),
    inFormActive: raw?.inFormActive !== false,
    outFormActive: raw?.outFormActive !== false,
  };
}

export function loadDesignBoard(scope?: DesignBoardScope | null): DesignBoard {
  try {
    const raw = localStorage.getItem(designBoardStorageKey(normalizeScope(scope)));
    if (!raw) return ensureArtboardStart([], []);
    const parsed = JSON.parse(raw) as DesignBoard;
    const nodes = (parsed.nodes ?? []).map((node) => {
      if (isArtboardStartNode(node)) {
        return {
          ...createArtboardStartNode(node.position),
          selected: false,
          dragging: false,
        };
      }
      if (isArtboardEndNode(node)) {
        const code =
          String(node.data?.code ?? '').trim() ||
          String(node.id ?? '').replace(ARTBOARD_END_ID_PREFIX, '') ||
          'END-01';
        return {
          ...createArtboardEndNode({
            code,
            name: String(node.data?.name ?? 'End'),
            position: node.position,
          }),
          selected: false,
          dragging: false,
        };
      }
      return {
        ...node,
        type: 'workstation' as const,
        selected: false,
        dragging: false,
        data: parseWorkstationData(node.data, node.id),
      };
    });
    const edges = (parsed.edges ?? [])
      .filter((edge) => {
        const sourceOk = !edge.sourceHandle || edge.sourceHandle === 'out' || edge.sourceHandle === 'right';
        const targetOk = !edge.targetHandle || edge.targetHandle === 'in' || edge.targetHandle === 'left';
        return sourceOk && targetOk;
      })
      .map((edge) => {
        const data = (edge.data ?? {}) as Partial<ShopfloorEdgeData>;
        const labelOffset =
          typeof data.labelOffset === 'number' && Number.isFinite(data.labelOffset)
            ? Math.min(0.92, Math.max(0.08, data.labelOffset))
            : undefined;
        const routePoints =
          normalizeRoutePoints(data.routePoints) ??
          migrateRouteOffsetPoint(
            data.routeOffset,
            nodes.find((node) => node.id === edge.source)?.position,
            nodes.find((node) => node.id === edge.target)?.position,
          );
        return {
          ...edge,
          selected: false,
          sourceHandle: 'out' as const,
          targetHandle: 'in' as const,
          data: {
            qcGateIds: Array.isArray(data.qcGateIds) ? data.qcGateIds.map(String) : [],
            ...(labelOffset == null ? {} : { labelOffset }),
            ...(routePoints == null ? {} : { routePoints }),
          },
        };
      });
    return ensureArtboardStart(nodes, edges);
  } catch {
    return ensureArtboardStart([], []);
  }
}

function serializeDesignBoard(
  nodes: Node<WorkstationArtboardData>[],
  edges: Edge<ShopfloorEdgeData>[],
): DesignBoard {
  const serializedNodes = nodes.map(({ id, type, position, data }) => {
    if (isArtboardStartNode({ id, type })) {
      return createArtboardStartNode(position);
    }
    if (isArtboardEndNode({ id, type })) {
      return createArtboardEndNode({
        code: data.code || 'END-01',
        name: data.name || 'End',
        position,
      });
    }
    return {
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
    };
  }) as Node<WorkstationArtboardData>[];

  return {
    nodes: serializedNodes,
    edges: edges.map(({ id, source, target, sourceHandle, targetHandle, style, markerEnd, data, label }) => ({
      id,
      source,
      target,
      sourceHandle: sourceHandle ?? null,
      targetHandle: targetHandle ?? null,
      label: label ?? undefined,
      data: {
        qcGateIds: data?.qcGateIds ?? [],
        ...(typeof data?.labelOffset === 'number' && Number.isFinite(data.labelOffset)
          ? { labelOffset: Math.min(0.92, Math.max(0.08, data.labelOffset)) }
          : {}),
        ...(() => {
          const routePoints = normalizeRoutePoints(data?.routePoints);
          return routePoints == null ? {} : { routePoints };
        })(),
      },
      style,
      markerEnd,
    })),
  };
}

function countMachines(board: DesignBoard) {
  return board.nodes.reduce((total, node) => {
    if (!isArtboardWorkstationNode(node)) return total;
    return total + (node.data.machines?.length ?? 0);
  }, 0);
}

export async function syncDesignBoardToApi(
  nodes: Node<WorkstationArtboardData>[],
  edges: Edge<ShopfloorEdgeData>[],
  scope?: DesignBoardScope | null,
) {
  const payload = serializeDesignBoard(nodes, edges);
  const normalized = normalizeScope(scope);
  localStorage.setItem(designBoardStorageKey(normalized), JSON.stringify(payload));
  if (!normalized) return payload;
  await api(designBoardApiPath(normalized), {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
  return payload;
}

export function saveDesignBoard(
  nodes: Node<WorkstationArtboardData>[],
  edges: Edge<ShopfloorEdgeData>[],
  scope?: DesignBoardScope | null,
) {
  const payload = serializeDesignBoard(nodes, edges);
  const normalized = normalizeScope(scope);
  localStorage.setItem(designBoardStorageKey(normalized), JSON.stringify(payload));
  if (normalized) {
    void syncDesignBoardToApi(nodes, edges, normalized).catch(() => {
      /* keep local board if API sync fails */
    });
  }
}

export async function upsertFactoryWorkstationConfig(
  factoryId: string,
  workstation: WorkstationConfig,
) {
  await api(`/v1/factories/${encodeURIComponent(factoryId)}/workstations/${encodeURIComponent(workstation.code)}`, {
    method: 'PUT',
    body: JSON.stringify(workstation),
  });
}

export async function listFactoryWorkstationConfigs(factoryId: string) {
  return api<{
    items: Array<{ code: string; name: string; config: WorkstationConfig; updatedAt: string }>;
  }>(`/v1/factories/${encodeURIComponent(factoryId)}/workstations`);
}

export async function publishMachineBinding(
  scope: DesignBoardScope,
  workstation: WorkstationConfig,
  machine: WorkstationMachine,
) {
  await api(`/v1/operator/machines/${encodeURIComponent(machine.code)}`, {
    method: 'PUT',
    body: JSON.stringify({
      factoryId: scope.factoryId,
      productGroupId: scope.productGroupId,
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

export async function hydrateDesignBoardFromApi(
  scope?: DesignBoardScope | null,
): Promise<DesignBoard | null> {
  const normalized = normalizeScope(scope);
  if (!normalized) return null;
  try {
    const remote = await api<{ document: DesignBoard }>(designBoardApiPath(normalized));
    const document = remote.document ?? { nodes: [], edges: [] };
    const local = loadDesignBoard(normalized);
    const remoteBoard = ensureArtboardStart(
      (document.nodes ?? []).map((node) => {
        if (isArtboardStartNode(node)) {
          return createArtboardStartNode(node.position);
        }
        if (isArtboardEndNode(node)) {
          const code =
            String(node.data?.code ?? '').trim() ||
            String(node.id ?? '').replace(ARTBOARD_END_ID_PREFIX, '') ||
            'END-01';
          return createArtboardEndNode({
            code,
            name: String(node.data?.name ?? 'End'),
            position: node.position,
          });
        }
        return {
          ...node,
          type: 'workstation' as const,
          data: parseWorkstationData(node.data, node.id),
        };
      }),
      (document.edges ?? []) as Edge<ShopfloorEdgeData>[],
    );
    const remoteWorkstations = remoteBoard.nodes.filter(isArtboardWorkstationNode);
    const localWorkstations = local.nodes.filter(isArtboardWorkstationNode);
    const remoteEmpty = remoteWorkstations.length === 0;
    const localRicher =
      localWorkstations.length > remoteWorkstations.length ||
      countMachines(local) > countMachines(remoteBoard);
    if (localWorkstations.length > 0 && (remoteEmpty || localRicher)) {
      await syncDesignBoardToApi(local.nodes, local.edges, normalized).catch(() => undefined);
      return local;
    }
    if (!remoteEmpty || remoteBoard.nodes.some(isArtboardFlowNode)) {
      localStorage.setItem(
        designBoardStorageKey(normalized),
        JSON.stringify(serializeDesignBoard(remoteBoard.nodes, remoteBoard.edges)),
      );
      return loadDesignBoard(normalized);
    }
    return local;
  } catch {
    return null;
  }
}

export function getWorkstationFromBoard(
  code: string,
  scope?: DesignBoardScope | null,
): WorkstationConfig | null {
  const board = loadDesignBoard(scope);
  const node = board.nodes.find(
    (item) =>
      isArtboardWorkstationNode(item) && (item.id === code || item.data.code === code),
  );
  if (!node) return null;
  return parseWorkstationData(node.data, node.id);
}

export function upsertWorkstationOnBoard(
  next: WorkstationConfig,
  scope?: DesignBoardScope | null,
): boolean {
  const board = loadDesignBoard(scope);
  let found = false;
  const nodes = board.nodes.map((node) => {
    if (!isArtboardWorkstationNode(node)) return node;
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
  saveDesignBoard(nodes, board.edges, scope);
  const factoryId = normalizeScope(scope)?.factoryId;
  if (factoryId) {
    void upsertFactoryWorkstationConfig(factoryId, next).catch(() => undefined);
  }
  return true;
}

/** Prefer stable codes: /masters/factories/F1/product-families/PANELS/studio/... */
export function studioPath(factoryCode: string, productFamilyCode: string) {
  return `/masters/factories/${encodeURIComponent(factoryCode)}/product-families/${encodeURIComponent(productFamilyCode)}/studio`;
}

export function workstationPath(
  factoryCode: string,
  productFamilyCode: string,
  code: string,
  sectionSlug = 'details',
) {
  return `${studioPath(factoryCode, productFamilyCode)}/workstations/${encodeURIComponent(code)}/${sectionSlug}`;
}

export function productFamiliesPath() {
  return '/masters/product-families';
}

export function factorySectionPath(factoryCode: string, section = 'product-families') {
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
