import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
} from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import {
  Background,
  Controls,
  Handle,
  MarkerType,
  NodeToolbar,
  Position,
  ReactFlow,
  applyEdgeChanges,
  applyNodeChanges,
  type Edge,
  type Node,
  type NodeProps,
  type OnEdgesChange,
  type OnNodesChange,
  type XYPosition,
} from '@xyflow/react';
import { Button, DocumentActionButton, FormField, Modal, PageHeader, TextInput, cn } from '@imake/ui';
import { api } from '../../api.js';
import { CancelIcon, PlusIcon, SaveIcon, TrashIcon } from '../../ui-icons.js';
import {
  ARTBOARD_START_ID,
  createArtboardEndNode,
  createArtboardStartNode,
  ensureArtboardStart,
  factorySectionPath,
  hydrateDesignBoardFromApi,
  isArtboardEndNode,
  isArtboardFlowNode,
  isArtboardStartNode,
  isArtboardWorkstationNode,
  listFactoryWorkstationConfigs,
  loadDesignBoard,
  looksLikeUuid,
  matchByIdOrCode,
  nextArtboardEndCode,
  normalizeRoutePoints,
  saveDesignBoard,
  studioPath,
  upsertFactoryWorkstationConfig,
  workstationPath,
  type DesignBoardScope,
  type ShopfloorEdgeData,
  type ShopfloorRoutePoint,
  type WorkstationArtboardData,
} from './design-board.js';
import {
  FLOW_EDGE_SELECTED_STYLE,
  FLOW_EDGE_STYLE,
  FLOW_EDGE_TYPE,
  ShopfloorFlowEdge,
  clampLabelOffset,
  type ShopfloorEdgeRouteData,
} from './shopfloor-flow-edge.js';
import { getDefaultStickerDesign, parseStickerDesign } from './sticker/sticker-design.js';
import type { QcGate, WorkstationConfig } from './workstation-workspace.js';

const FACTORY_WS_DRAG_MIME = 'application/x-imake-factory-workstation';
const ARTBOARD_END_DRAG_MIME = 'application/x-imake-artboard-end';
const ARTBOARD_END_DRAG_VALUE = 'end';

type Factory = { id: string; code: string; name: string };
type ProductFamily = { id: string; code: string; name: string };

type WorkstationForm = {
  name: string;
  description: string;
};

const emptyWorkstationForm = (): WorkstationForm => ({
  name: '',
  description: '',
});

const FLOW_EDGE_MARKER = {
  type: MarkerType.ArrowClosed,
  width: 14,
  height: 14,
  color: 'var(--color-brand)',
};

const FLOW_EDGE_MARKER_SELECTED = {
  type: MarkerType.ArrowClosed,
  width: 14,
  height: 14,
  color: 'var(--color-brand-strong)',
};

function edgeLabelProps(label: string | undefined): Pick<Edge, 'label'> {
  if (!label) return {};
  return { label };
}

function qcGateLabel(gates: QcGate[]): string | undefined {
  if (gates.length === 0) return undefined;
  return gates.map((gate) => gate.name.trim() || gate.code).filter(Boolean).join(', ');
}

/** Short structured codes: BAN-01, QC-01, CUT-01 */
function workstationCodeFromName(name: string, used: Set<string>): string {
  const words = name
    .trim()
    .toUpperCase()
    .split(/[^A-Z0-9]+/)
    .filter(Boolean);
  let prefix: string;
  if (words.length === 0) prefix = 'WS';
  else if (words.length === 1) prefix = (words[0] ?? 'WS').slice(0, 3);
  else prefix = words.map((word) => word[0] ?? '').join('').slice(0, 3);
  if (prefix.length < 2) prefix = `${prefix}X`.slice(0, 2);

  let seq = 1;
  let code = `${prefix}-${String(seq).padStart(2, '0')}`;
  while (used.has(code)) {
    seq += 1;
    code = `${prefix}-${String(seq).padStart(2, '0')}`;
  }
  return code;
}

function nextQcGateCode(used: Set<string>) {
  let seq = 1;
  let code = `QC-${String(seq).padStart(2, '0')}`;
  while (used.has(code)) {
    seq += 1;
    code = `QC-${String(seq).padStart(2, '0')}`;
  }
  return code;
}

function ArtboardRemoveButton({
  label,
  onRemove,
  visible = false,
}: {
  label: string;
  onRemove: () => void;
  visible?: boolean;
}) {
  return (
    <button
      type="button"
      className={cn(
        'nodrag nopan absolute -right-2.5 -top-2.5 z-30 inline-flex h-7 w-7 items-center justify-center rounded-full',
        'border border-[var(--color-line)] bg-white text-[var(--color-muted)] shadow-[0_1px_3px_rgb(15_23_42_/_0.14)]',
        'transition-all duration-150',
        'hover:border-[var(--color-danger)] hover:bg-[var(--color-danger)] hover:text-white hover:shadow-[0_2px_6px_rgb(220_38_38_/_0.35)]',
        'focus-visible:pointer-events-auto focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-danger)]/30',
        'group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100',
        visible ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0',
      )}
      aria-label={`Remove ${label} from artboard`}
      title="Remove from artboard"
      onClick={(event) => {
        event.stopPropagation();
        onRemove();
      }}
    >
      <TrashIcon />
    </button>
  );
}

function StartArtboardNode({
  data,
  selected,
}: NodeProps<Node<WorkstationArtboardData>>) {
  return (
    <div
      className={cn(
        'group relative min-w-[132px] rounded-[10px] border-2 border-[#8eb8dc] bg-[#e8f3fc] px-3.5 py-2.5 shadow-sm',
        selected
          ? 'border-[#5d94c4] ring-2 ring-[#8eb8dc]/40'
          : 'border-[#8eb8dc]',
        data.linkingOut && 'ring-2 ring-[#8eb8dc]/50',
      )}
    >
      <Handle
        id="out"
        type="source"
        position={Position.Right}
        className="!pointer-events-none !h-2.5 !w-2.5 !border-2 !border-[#8eb8dc] !bg-white"
      />
      <button
        type="button"
        title="OUT"
        aria-label="OUT connector from Start"
        className={cn(
          'nodrag nopan absolute right-0 top-1/2 z-20 h-4 w-4 translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#8eb8dc] bg-white',
          data.linkingOut &&
            'border-[#5d94c4] bg-[#e8f3fc] ring-2 ring-[#8eb8dc]/50',
        )}
        onClick={(event) => {
          event.stopPropagation();
          data.onOutClick?.();
        }}
      />
      <div className="min-w-0 pr-1">
        <p className="text-sm font-bold tracking-wide text-[var(--color-ink)]">Start</p>
        <p className="mt-0.5 text-[11px] font-medium text-[var(--color-muted)]">Flow entry</p>
      </div>
    </div>
  );
}

function EndArtboardNode({
  data,
  selected,
}: NodeProps<Node<WorkstationArtboardData>>) {
  const label = data.name || data.code || 'End';
  return (
    <div
      className={cn(
        'group relative min-w-[132px] rounded-[10px] border-2 border-[#e7b396] bg-[#fff1e8] px-3.5 py-2.5 shadow-sm',
        selected
          ? 'border-[#d49274] ring-2 ring-[#e7b396]/45'
          : 'border-[#e7b396]',
        data.canAcceptIn && 'ring-2 ring-[#e7b396]/50',
      )}
    >
      <Handle
        id="in"
        type="target"
        position={Position.Left}
        className="!pointer-events-none !h-2.5 !w-2.5 !border-2 !border-[#e7b396] !bg-white"
      />
      <button
        type="button"
        title="IN"
        aria-label="IN connector to End"
        className={cn(
          'nodrag nopan absolute left-0 top-1/2 z-20 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#e7b396] bg-white',
          data.canAcceptIn && 'border-[#d49274] bg-[#fff1e8] ring-2 ring-[#e7b396]/50',
        )}
        onClick={(event) => {
          event.stopPropagation();
          data.onInClick?.();
        }}
      />
      {data.onRemove ? (
        <ArtboardRemoveButton label={label} onRemove={data.onRemove} visible={selected} />
      ) : null}
      <div className="min-w-0 pr-1">
        <p className="text-sm font-bold tracking-wide text-[var(--color-ink)]">{label}</p>
        <p className="mt-0.5 text-[11px] font-medium text-[var(--color-muted)]">
          {data.code || 'Output'}
        </p>
      </div>
    </div>
  );
}

function WorkstationArtboardNode({ data, selected }: NodeProps<Node<WorkstationArtboardData>>) {
  const [qcName, setQcName] = useState('');

  useEffect(() => {
    if (!data.showQcCreate) setQcName('');
  }, [data.showQcCreate]);

  return (
    <div
      className={cn(
        'group relative min-w-[168px] rounded-[10px] border-2 bg-white px-3.5 py-2.5 text-left text-[13px] shadow-sm',
        selected
          ? 'border-[var(--color-brand)] ring-2 ring-[var(--color-brand)]/20'
          : data.linkingOut
            ? 'border-[var(--color-brand-strong)] ring-2 ring-[var(--color-brand)]/30'
            : data.canAcceptIn
              ? 'border-[var(--color-brand)] ring-2 ring-[rgb(37_99_235_/_0.25)]'
              : 'border-[var(--color-brand)]',
      )}
    >
      <Handle
        type="target"
        position={Position.Left}
        id="in"
        isConnectable={false}
        className="!pointer-events-none !h-2.5 !w-2.5 !border-2 !border-[var(--color-brand)] !bg-white"
      />
      <button
        type="button"
        title="IN"
        aria-label="IN connector"
        className={cn(
          'nodrag nopan absolute left-0 top-1/2 z-20 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[var(--color-brand)] bg-white',
          data.canAcceptIn && 'border-blue-600 bg-blue-50 ring-2 ring-blue-500/30',
        )}
        onClick={(event) => {
          event.stopPropagation();
          data.onInClick?.();
        }}
      />
      <Handle
        type="source"
        position={Position.Right}
        id="out"
        isConnectable={false}
        className="!pointer-events-none !h-2.5 !w-2.5 !border-2 !border-[var(--color-brand)] !bg-white"
      />
      <button
        type="button"
        title="OUT"
        aria-label="OUT connector"
        className={cn(
          'nodrag nopan absolute right-0 top-1/2 z-20 h-4 w-4 translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[var(--color-brand)] bg-white',
          data.linkingOut && 'border-[var(--color-brand-strong)] bg-[rgb(118_184_82_/_0.2)] ring-2 ring-[var(--color-brand)]/40',
        )}
        onClick={(event) => {
          event.stopPropagation();
          data.onOutClick?.();
        }}
      />
      {data.onRemove ? (
        <ArtboardRemoveButton
          label={data.name || data.code}
          onRemove={data.onRemove}
          visible={selected}
        />
      ) : null}
      <div className="min-w-0 pr-1">
        <p className="font-semibold text-[var(--color-ink)]">{data.name || data.code}</p>
        <p className="mt-0.5 text-[11px] font-medium text-[var(--color-muted)]">{data.code}</p>
      </div>

      <NodeToolbar
        isVisible={Boolean(data.showQcCreate)}
        position={Position.Bottom}
        offset={12}
        className="nodrag nopan"
      >
        <form
          className="w-[240px] rounded-[var(--radius-sm)] border border-[var(--color-line)] bg-[var(--color-surface)] p-3 shadow-md"
          onClick={(event) => event.stopPropagation()}
          onSubmit={(event) => {
            event.preventDefault();
            event.stopPropagation();
            data.onQcCreateSave?.(qcName);
          }}
        >
          <p className="text-xs font-semibold text-[var(--color-ink)]">New QC gate</p>
          <p className="mt-1 text-[11px] text-[var(--color-muted)]">
            No output QC yet. Add one to link from OUT.
          </p>
          <label className="mt-2 block text-[11px] font-semibold text-[var(--color-muted)]" htmlFor={`qc-inline-${data.code}`}>
            Name
          </label>
          <input
            id={`qc-inline-${data.code}`}
            className="mt-1 w-full rounded-[var(--radius-sm)] border border-[var(--color-line)] bg-white px-2.5 py-1.5 text-sm text-[var(--color-ink)] outline-none focus:border-[var(--color-brand)] focus:ring-2 focus:ring-[var(--color-brand)]/20"
            value={qcName}
            onChange={(event) => setQcName(event.target.value)}
            placeholder="Incoming inspection"
            autoFocus
          />
          {data.qcCreateError ? (
            <p className="mt-1.5 text-[11px] text-[var(--color-danger)]">{data.qcCreateError}</p>
          ) : null}
          <div className="mt-2.5 flex justify-end gap-1.5">
            <button
              type="button"
              className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--color-line)] px-2 py-1 text-xs font-semibold text-[var(--color-ink)]"
              onClick={(event) => {
                event.stopPropagation();
                data.onQcCreateCancel?.();
              }}
            >
              <CancelIcon />
              Cancel
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] bg-[var(--color-brand)] px-2 py-1 text-xs font-semibold text-[var(--color-brand-fg)]"
            >
              <SaveIcon />
              Save
            </button>
          </div>
        </form>
      </NodeToolbar>
    </div>
  );
}

const shopfloorNodeTypes = {
  start: StartArtboardNode,
  end: EndArtboardNode,
  workstation: WorkstationArtboardNode,
};

const shopfloorEdgeTypes = {
  shopfloor: ShopfloorFlowEdge,
};

function makeStartLinkEdge(targetId: string): Edge<ShopfloorEdgeData> {
  return {
    id: `link_${ARTBOARD_START_ID}_${targetId}`,
    type: FLOW_EDGE_TYPE,
    source: ARTBOARD_START_ID,
    target: targetId,
    sourceHandle: 'out',
    targetHandle: 'in',
    data: { qcGateIds: [] },
    style: FLOW_EDGE_STYLE,
    markerEnd: FLOW_EDGE_MARKER,
    selectable: true,
    deletable: true,
    interactionWidth: 28,
  };
}

function withFlowEdgeStyle(edge: Edge<ShopfloorEdgeData>): Edge<ShopfloorEdgeData> {
  return {
    ...edge,
    type: FLOW_EDGE_TYPE,
    style: edge.style ?? FLOW_EDGE_STYLE,
    markerEnd: edge.markerEnd ?? FLOW_EDGE_MARKER,
    selectable: true,
    deletable: true,
    interactionWidth: edge.interactionWidth ?? 28,
  };
}

function withEdgeLanes(
  edges: Edge<ShopfloorEdgeData>[],
  handlers?: {
    onLabelOffsetChange?: (edgeId: string, offset: number) => void;
    onRoutePointsChange?: (edgeId: string, points: ShopfloorRoutePoint[]) => void;
  },
): Edge<ShopfloorEdgeRouteData>[] {
  const lanesBySource = new Map<string, number>();
  return edges.map((edge) => {
    const lane = lanesBySource.get(edge.source) ?? 0;
    lanesBySource.set(edge.source, lane + 1);
    const routePoints = normalizeRoutePoints(edge.data?.routePoints);
    return {
      ...edge,
      type: FLOW_EDGE_TYPE,
      data: {
        qcGateIds: edge.data?.qcGateIds ?? [],
        ...(typeof edge.data?.labelOffset === 'number'
          ? { labelOffset: edge.data.labelOffset }
          : {}),
        ...(routePoints == null ? {} : { routePoints }),
        lane,
        onLabelOffsetChange: handlers?.onLabelOffsetChange
          ? (offset) => handlers.onLabelOffsetChange?.(edge.id, offset)
          : undefined,
        onRoutePointsChange: handlers?.onRoutePointsChange
          ? (points) => handlers.onRoutePointsChange?.(edge.id, points)
          : undefined,
      },
    };
  });
}

function patchEdgeData(
  edge: Edge<ShopfloorEdgeData>,
  patch: Partial<ShopfloorEdgeData>,
): Edge<ShopfloorEdgeData> {
  const labelOffset = patch.labelOffset ?? edge.data?.labelOffset;
  const routePoints = Object.prototype.hasOwnProperty.call(patch, 'routePoints')
    ? normalizeRoutePoints(patch.routePoints) ?? []
    : normalizeRoutePoints(edge.data?.routePoints);
  return {
    ...edge,
    data: {
      qcGateIds: patch.qcGateIds ?? edge.data?.qcGateIds ?? [],
      ...(typeof labelOffset === 'number' ? { labelOffset } : {}),
      ...(routePoints == null ? {} : { routePoints }),
    },
  };
}

export function StudioPage() {
  const navigate = useNavigate();
  const client = useQueryClient();
  const {
    factoryId: rawFactoryKey = '',
    familyId: rawFamilyKey = '',
  } = useParams<{
    factoryId: string;
    familyId: string;
  }>();
  const factoryKey = decodeURIComponent(rawFactoryKey);
  const familyKey = decodeURIComponent(rawFamilyKey);

  const factories = useQuery({
    queryKey: ['factories'],
    enabled: Boolean(factoryKey),
    queryFn: () => api<{ items: Factory[] }>('/v1/factories'),
  });
  const factory = matchByIdOrCode(factories.data?.items, factoryKey);
  const factoryId = factory?.id ?? '';
  const factoryCode = factory?.code ?? factoryKey;

  const assignedFamilies = useQuery({
    queryKey: ['factory-product-groups', factoryId],
    enabled: Boolean(factoryId),
    queryFn: () =>
      api<{ items: ProductFamily[] }>(`/v1/factories/${encodeURIComponent(factoryId)}/product-groups`),
  });

  const productFamily = matchByIdOrCode(assignedFamilies.data?.items, familyKey);
  const familyCode = productFamily?.code ?? familyKey;
  const boardScope: DesignBoardScope | null =
    factoryId && productFamily?.id
      ? { factoryId, productGroupId: productFamily.id }
      : null;

  const [boardReady, setBoardReady] = useState(false);
  const [shopfloorNodes, setShopfloorNodes] = useState<Node<WorkstationArtboardData>[]>([]);
  const [shopfloorEdges, setShopfloorEdges] = useState<Edge<ShopfloorEdgeData>[]>([]);

  useEffect(() => {
    if (!boardScope) {
      setBoardReady(false);
      setShopfloorNodes([]);
      setShopfloorEdges([]);
      return;
    }
    let cancelled = false;
    setBoardReady(false);
    void (async () => {
      const remote = await hydrateDesignBoardFromApi(boardScope);
      if (cancelled) return;
      const loaded = remote ?? loadDesignBoard(boardScope);
      const board = ensureArtboardStart(loaded.nodes, loaded.edges);
      setShopfloorNodes(board.nodes);
      setShopfloorEdges(
        board.edges.map((edge) => ({
          ...edge,
          style: edge.style ?? FLOW_EDGE_STYLE,
          markerEnd: edge.markerEnd ?? FLOW_EDGE_MARKER,
        })),
      );
      setBoardReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [boardScope?.factoryId, boardScope?.productGroupId]);
  const [message, setMessage] = useState('');
  const [screenToFlow, setScreenToFlow] = useState<((point: XYPosition) => XYPosition) | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [pendingPosition, setPendingPosition] = useState<XYPosition | null>(null);
  const [form, setForm] = useState<WorkstationForm>(emptyWorkstationForm);
  const [formError, setFormError] = useState('');

  const factoryWorkstations = useQuery({
    queryKey: ['factory-workstations', factoryId],
    enabled: Boolean(factoryId),
    queryFn: () => listFactoryWorkstationConfigs(factoryId),
  });
  const [qcLinkModal, setQcLinkModal] = useState<{
    sourceNodeId: string;
    edgeId?: string;
    selectedIds: string[];
    error: string;
  } | null>(null);
  const [qcModalNewName, setQcModalNewName] = useState('');
  const [qcModalNewError, setQcModalNewError] = useState('');
  const [qcCreateForNodeId, setQcCreateForNodeId] = useState<string | null>(null);
  const [qcCreateError, setQcCreateError] = useState('');
  const [pendingLink, setPendingLink] = useState<{
    sourceNodeId: string;
    qcGateIds: string[];
  } | null>(null);

  const qcLinkSource = qcLinkModal
    ? shopfloorNodes.find((node) => node.id === qcLinkModal.sourceNodeId) ?? null
    : null;

  const usedQcGateIdsForSource = useMemo(() => {
    if (!qcLinkModal) return new Set<string>();
    const used = new Set<string>();
    for (const edge of shopfloorEdges) {
      if (edge.source !== qcLinkModal.sourceNodeId) continue;
      if (edge.id === qcLinkModal.edgeId) continue;
      for (const gateId of edge.data?.qcGateIds ?? []) used.add(gateId);
    }
    return used;
  }, [qcLinkModal, shopfloorEdges]);

  const availableQcGates = useMemo(() => {
    if (!qcLinkSource) return [];
    return (qcLinkSource.data.qcGates ?? []).filter((gate) => !usedQcGateIdsForSource.has(gate.id));
  }, [qcLinkSource, usedQcGateIdsForSource]);

  const workstationNodes = useMemo(
    () => shopfloorNodes.filter(isArtboardWorkstationNode),
    [shopfloorNodes],
  );

  const endNodes = useMemo(
    () => shopfloorNodes.filter(isArtboardEndNode),
    [shopfloorNodes],
  );

  const boardCodes = useMemo(
    () => new Set(workstationNodes.map((node) => node.data.code || node.id)),
    [workstationNodes],
  );

  const paletteWorkstations = useMemo(
    () => factoryWorkstations.data?.items ?? [],
    [factoryWorkstations.data?.items],
  );

  function openCreateAt(position: XYPosition, options?: { forPendingLink?: boolean }) {
    setPendingPosition(position);
    setForm(emptyWorkstationForm());
    setFormError('');
    setQcCreateForNodeId(null);
    setQcCreateError('');
    setCreateOpen(true);
    if (options?.forPendingLink && pendingLink) {
      setMessage('Name the next workstation — it will connect automatically from the selected output.');
    }
  }

  function configFromFactoryItem(item: {
    code: string;
    name: string;
    config: WorkstationConfig;
  }): WorkstationConfig {
    return {
      code: item.code,
      name: item.name,
      description: String(item.config.description ?? ''),
      uom: String(item.config.uom ?? ''),
      uomConversions: item.config.uomConversions ?? [],
      warehouseIds: item.config.warehouseIds ?? [],
      stickerDesign: parseStickerDesign(item.config.stickerDesign ?? getDefaultStickerDesign()),
      qcGates: item.config.qcGates ?? [],
      machines: item.config.machines ?? [],
      inForm: item.config.inForm ?? [],
      outForm: item.config.outForm ?? [],
      inFormActive: item.config.inFormActive !== false,
      outFormActive: item.config.outFormActive !== false,
    };
  }

  function placeWorkstationOnBoard(
    config: WorkstationConfig,
    dropPosition?: XYPosition | null,
  ): { code: string; linked: boolean } | null {
    const code = config.code.trim();
    if (!code) {
      setFormError('Workstation code is required.');
      return null;
    }
    if (boardCodes.has(code)) {
      setMessage(`${code} is already on this board.`);
      return null;
    }
    const startNode =
      shopfloorNodes.find(isArtboardStartNode) ?? createArtboardStartNode({ x: 40, y: 120 });
    const position = dropPosition ?? pendingPosition ?? {
      x: (startNode.position.x ?? 40) + 220 + workstationNodes.length * 180,
      y: startNode.position.y ?? 80,
    };
    const node: Node<WorkstationArtboardData> = {
      id: code,
      type: 'workstation',
      position,
      data: {
        code,
        name: config.name || code,
        description: config.description ?? '',
        uom: config.uom ?? '',
        uomConversions: config.uomConversions ?? [],
        warehouseIds: config.warehouseIds ?? [],
        stickerDesign: parseStickerDesign(config.stickerDesign ?? getDefaultStickerDesign()),
        qcGates: config.qcGates ?? [],
        machines: config.machines ?? [],
        inForm: config.inForm ?? [],
        outForm: config.outForm ?? [],
        inFormActive: config.inFormActive !== false,
        outFormActive: config.outFormActive !== false,
      },
    };
    let nextNodes = [...shopfloorNodes.filter((item) => !isArtboardStartNode(item)), node];
    nextNodes = [startNode, ...nextNodes];
    let nextEdges = shopfloorEdges;
    let linkedFromPending = false;

    if (pendingLink && pendingLink.sourceNodeId !== code) {
      const fromStart = pendingLink.sourceNodeId === ARTBOARD_START_ID;
      const sourceNode = shopfloorNodes.find((item) => item.id === pendingLink.sourceNodeId);
      const linked = new Set<string>();
      for (const edge of shopfloorEdges) {
        if (edge.source !== pendingLink.sourceNodeId) continue;
        for (const gateId of edge.data?.qcGateIds ?? []) linked.add(gateId);
      }
      const freeGateIds = fromStart
        ? []
        : pendingLink.qcGateIds.filter((id) => !linked.has(id));
      if (fromStart || freeGateIds.length > 0) {
        const gates = fromStart
          ? []
          : (sourceNode?.data.qcGates ?? []).filter((gate) => freeGateIds.includes(gate.id));
        const label = qcGateLabel(gates);
        nextEdges = [
          ...shopfloorEdges,
          {
            id: `link_${pendingLink.sourceNodeId}_${code}_${Date.now().toString(36)}`,
            type: FLOW_EDGE_TYPE,
            source: pendingLink.sourceNodeId,
            target: code,
            sourceHandle: 'out',
            targetHandle: 'in',
            ...edgeLabelProps(label),
            data: { qcGateIds: freeGateIds },
            style: FLOW_EDGE_STYLE,
            markerEnd: FLOW_EDGE_MARKER,
            selectable: true,
            deletable: true,
            interactionWidth: 28,
          },
        ];
        linkedFromPending = true;
        setPendingLink(null);
      }
    }

    if (
      !linkedFromPending &&
      workstationNodes.length === 0 &&
      !nextEdges.some((edge) => edge.source === ARTBOARD_START_ID)
    ) {
      nextEdges = [...nextEdges, makeStartLinkEdge(code)];
    }

    setShopfloorNodes(nextNodes);
    setShopfloorEdges(nextEdges);
    if (boardScope) saveDesignBoard(nextNodes, nextEdges, boardScope);
    if (factoryId) {
      void upsertFactoryWorkstationConfig(factoryId, node.data)
        .then(() => client.invalidateQueries({ queryKey: ['factory-workstations', factoryId] }))
        .catch(() => undefined);
    }
    setCreateOpen(false);
    setPendingPosition(null);
    setForm(emptyWorkstationForm());
    setFormError('');
    return { code, linked: nextEdges.length > shopfloorEdges.length };
  }

  function onPaletteDragStart(event: DragEvent<HTMLButtonElement>, code: string) {
    if (boardCodes.has(code)) {
      event.preventDefault();
      return;
    }
    event.dataTransfer.setData(FACTORY_WS_DRAG_MIME, code);
    event.dataTransfer.setData('text/plain', code);
    event.dataTransfer.effectAllowed = 'copy';
  }

  function onEndPaletteDragStart(event: DragEvent<HTMLButtonElement>) {
    event.dataTransfer.setData(ARTBOARD_END_DRAG_MIME, ARTBOARD_END_DRAG_VALUE);
    event.dataTransfer.setData('text/plain', ARTBOARD_END_DRAG_VALUE);
    event.dataTransfer.effectAllowed = 'copy';
  }

  function placeEndOnBoard(dropPosition?: XYPosition | null): { id: string; linked: boolean } | null {
    const usedCodes = new Set([
      ...workstationNodes.map((node) => node.data.code),
      ...endNodes.map((node) => node.data.code),
    ]);
    const code = nextArtboardEndCode(usedCodes);
    const position = dropPosition ?? {
      x: 520 + endNodes.length * 40,
      y: 80 + endNodes.length * 70,
    };
    const node = createArtboardEndNode({ code, name: 'End', position });
    let nextNodes = [...shopfloorNodes, node];
    let nextEdges = shopfloorEdges;
    let linked = false;

    if (pendingLink && pendingLink.sourceNodeId !== node.id) {
      const fromStart = pendingLink.sourceNodeId === ARTBOARD_START_ID;
      if (!fromStart) {
        const sourceNode = shopfloorNodes.find((item) => item.id === pendingLink.sourceNodeId);
        const linkedGates = new Set<string>();
        for (const edge of shopfloorEdges) {
          if (edge.source !== pendingLink.sourceNodeId) continue;
          for (const gateId of edge.data?.qcGateIds ?? []) linkedGates.add(gateId);
        }
        const freeGateIds = pendingLink.qcGateIds.filter((id) => !linkedGates.has(id));
        if (freeGateIds.length > 0) {
          const gates = (sourceNode?.data.qcGates ?? []).filter((gate) =>
            freeGateIds.includes(gate.id),
          );
          const label = qcGateLabel(gates);
          nextEdges = [
            ...shopfloorEdges,
            {
              id: `link_${pendingLink.sourceNodeId}_${node.id}_${Date.now().toString(36)}`,
              type: FLOW_EDGE_TYPE,
              source: pendingLink.sourceNodeId,
              target: node.id,
              sourceHandle: 'out',
              targetHandle: 'in',
              ...edgeLabelProps(label),
              data: { qcGateIds: freeGateIds },
              style: FLOW_EDGE_STYLE,
              markerEnd: FLOW_EDGE_MARKER,
              selectable: true,
              deletable: true,
              interactionWidth: 28,
            },
          ];
          linked = true;
          setPendingLink(null);
        }
      }
    }

    const ensured = ensureArtboardStart(nextNodes, nextEdges);
    setShopfloorNodes(ensured.nodes);
    setShopfloorEdges(ensured.edges.map(withFlowEdgeStyle));
    return { id: node.id, linked };
  }

  function onArtboardDragOver(event: DragEvent) {
    const types = Array.from(event.dataTransfer.types);
    if (
      !types.includes(FACTORY_WS_DRAG_MIME) &&
      !types.includes(ARTBOARD_END_DRAG_MIME) &&
      !types.includes('text/plain')
    ) {
      return;
    }
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
  }

  function onArtboardDrop(event: DragEvent) {
    event.preventDefault();
    const endPayload = (
      event.dataTransfer.getData(ARTBOARD_END_DRAG_MIME) ||
      event.dataTransfer.getData('text/plain')
    ).trim();
    const position = screenToFlow?.({ x: event.clientX, y: event.clientY }) ?? {
      x: 40 + shopfloorNodes.length * 180,
      y: 80,
    };
    if (endPayload === ARTBOARD_END_DRAG_VALUE) {
      const placed = placeEndOnBoard(position);
      if (placed) {
        setMessage(
          placed.linked
            ? 'Placed End and linked from the selected QC output.'
            : 'Placed End on the design board.',
        );
      }
      return;
    }
    const code = (
      event.dataTransfer.getData(FACTORY_WS_DRAG_MIME) ||
      event.dataTransfer.getData('text/plain')
    ).trim();
    if (!code || code === ARTBOARD_END_DRAG_VALUE) return;
    const item = paletteWorkstations.find((row) => row.code === code);
    if (!item) {
      setMessage('Workstation was not found in this factory.');
      return;
    }
    const placed = placeWorkstationOnBoard(configFromFactoryItem(item), position);
    if (placed) {
      setMessage(
        placed.linked
          ? `Assigned ${placed.code} and linked from the previous workstation.`
          : `Assigned ${placed.code} on the design board.`,
      );
    }
  }

  const openOutQcModal = useCallback(
    (nodeId: string) => {
      setPendingLink(null);
      setQcCreateError('');
      const used = new Set<string>();
      for (const edge of shopfloorEdges) {
        if (edge.source !== nodeId) continue;
        for (const gateId of edge.data?.qcGateIds ?? []) used.add(gateId);
      }
      const source = shopfloorNodes.find((node) => node.id === nodeId);
      const available = (source?.data.qcGates ?? []).filter((gate) => !used.has(gate.id));
      if ((source?.data.qcGates ?? []).length === 0 || available.length === 0) {
        setQcLinkModal(null);
        setQcCreateForNodeId(nodeId);
        setMessage('');
        return;
      }
      setQcCreateForNodeId(null);
      setQcModalNewName('');
      setQcModalNewError('');
      setQcLinkModal({ sourceNodeId: nodeId, selectedIds: [], error: '' });
    },
    [shopfloorEdges, shopfloorNodes],
  );

  function addQcGateToNode(nodeId: string, name: string): QcGate | null {
    const source = shopfloorNodes.find((node) => node.id === nodeId);
    if (!source) return null;
    const used = new Set((source.data.qcGates ?? []).map((gate) => gate.code));
    const gate: QcGate = {
      id: `qc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      code: nextQcGateCode(used),
      name,
    };
    const nextNodes = shopfloorNodes.map((node) =>
      node.id === nodeId
        ? {
            ...node,
            data: {
              ...node.data,
              qcGates: [...(node.data.qcGates ?? []), gate],
            },
          }
        : node,
    );
    setShopfloorNodes(nextNodes);
    if (boardScope) saveDesignBoard(nextNodes, shopfloorEdges, boardScope);
    if (factoryId) {
      const updated = nextNodes.find((node) => node.id === nodeId);
      if (updated) {
        void upsertFactoryWorkstationConfig(factoryId, updated.data).catch(() => undefined);
      }
    }
    return gate;
  }

  const saveInlineQcGate = useCallback(
    (nodeId: string, rawName: string) => {
      const name = rawName.trim();
      if (!name) {
        setQcCreateError('Name is required.');
        return;
      }
      const source = shopfloorNodes.find((node) => node.id === nodeId);
      if (!source) return;
      const gate = addQcGateToNode(nodeId, name);
      if (!gate) return;
      setQcCreateForNodeId(null);
      setQcCreateError('');
      setQcLinkModal(null);
      setPendingLink({ sourceNodeId: nodeId, qcGateIds: [gate.id] });

      const targets = shopfloorNodes.filter(
        (node) => node.id !== nodeId && !isArtboardStartNode(node),
      );
      if (targets.length === 0) {
        const position = {
          x: (source.position.x ?? 40) + 280,
          y: source.position.y ?? 80,
        };
        openCreateAt(position);
        setMessage('QC gate saved — click the artboard to create the next workstation, or drop an End.');
        return;
      }
      setMessage(
        'QC gate saved — click the artboard to create & link, or click IN on a workstation/End.',
      );
    },
    [shopfloorNodes],
  );

  function saveQcGateFromLinkModal() {
    if (!qcLinkModal) return;
    const name = qcModalNewName.trim();
    if (!name) {
      setQcModalNewError('Name is required.');
      return;
    }
    const gate = addQcGateToNode(qcLinkModal.sourceNodeId, name);
    if (!gate) return;
    setQcModalNewName('');
    setQcModalNewError('');
    setQcLinkModal({
      ...qcLinkModal,
      selectedIds: [...qcLinkModal.selectedIds, gate.id],
      error: '',
    });
  }

  const openEdgeQcEditor = useCallback(
    (edgeId: string) => {
      const edge = shopfloorEdges.find((item) => item.id === edgeId);
      if (!edge || isArtboardFlowNode({ id: edge.source })) return;
      setPendingLink(null);
      setQcModalNewName('');
      setQcModalNewError('');
      setQcLinkModal({
        sourceNodeId: edge.source,
        edgeId,
        selectedIds: [...(edge.data?.qcGateIds ?? [])],
        error: '',
      });
    },
    [shopfloorEdges],
  );

  const confirmQcLink = useCallback(() => {
    if (!qcLinkModal) return;
    if (!qcLinkModal.edgeId && qcLinkModal.selectedIds.length === 0) {
      setQcLinkModal({ ...qcLinkModal, error: 'Select at least one QC gate.' });
      return;
    }
    const used = new Set<string>();
    for (const edge of shopfloorEdges) {
      if (edge.source !== qcLinkModal.sourceNodeId) continue;
      if (edge.id === qcLinkModal.edgeId) continue;
      for (const gateId of edge.data?.qcGateIds ?? []) used.add(gateId);
    }
    const stillFree = qcLinkModal.selectedIds.filter((id) => !used.has(id));
    if (stillFree.length !== qcLinkModal.selectedIds.length) {
      setQcLinkModal({
        ...qcLinkModal,
        selectedIds: stillFree,
        error: 'Some selected QC gates are already linked on another connection.',
      });
      return;
    }

    if (qcLinkModal.edgeId) {
      const edgeId = qcLinkModal.edgeId;
      setShopfloorEdges((current) =>
        current.map((edge) =>
          edge.id === edgeId ? patchEdgeData(edge, { qcGateIds: stillFree }) : edge,
        ),
      );
      setQcLinkModal(null);
      setQcModalNewName('');
      setQcModalNewError('');
      setMessage(stillFree.length ? 'Updated QC gates on this connection.' : 'Removed QC gates from this connection.');
      return;
    }

    const sourceId = qcLinkModal.sourceNodeId;
    const targets = shopfloorNodes.filter(
      (node) => node.id !== sourceId && !isArtboardStartNode(node),
    );
    setPendingLink({
      sourceNodeId: sourceId,
      qcGateIds: stillFree,
    });
    setQcLinkModal(null);

    if (targets.length === 0) {
      const source = shopfloorNodes.find((node) => node.id === sourceId);
      const position = {
        x: (source?.position.x ?? 40) + 280,
        y: source?.position.y ?? 80,
      };
      openCreateAt(position, { forPendingLink: true });
      setMessage('No next target yet — save the workstation to connect, or drop an End.');
      return;
    }

    setMessage(
      'Click the artboard to create & link the next workstation, or click IN on a workstation/End.',
    );
  }, [qcLinkModal, shopfloorEdges, shopfloorNodes]);

  const completeLinkTo = useCallback(
    (targetNodeId: string) => {
      if (!pendingLink || pendingLink.sourceNodeId === targetNodeId) return;
      if (isArtboardStartNode({ id: targetNodeId })) return;
      const fromStart = pendingLink.sourceNodeId === ARTBOARD_START_ID;
      const targetIsEnd = isArtboardEndNode({ id: targetNodeId });
      if (fromStart && targetIsEnd) {
        setPendingLink(null);
        setMessage('Start connects to a workstation, not an End.');
        return;
      }
      const sourceNode = shopfloorNodes.find((node) => node.id === pendingLink.sourceNodeId);
      const used = new Set<string>();
      for (const edge of shopfloorEdges) {
        if (edge.source !== pendingLink.sourceNodeId) continue;
        for (const gateId of edge.data?.qcGateIds ?? []) used.add(gateId);
      }
      const freeGateIds = fromStart
        ? []
        : pendingLink.qcGateIds.filter((id) => !used.has(id));
      if (!fromStart && freeGateIds.length === 0) {
        setPendingLink(null);
        setMessage('Selected QC gates are already linked to another target.');
        return;
      }
      if (fromStart && shopfloorEdges.some((edge) => edge.source === ARTBOARD_START_ID)) {
        setPendingLink(null);
        setMessage('Start is already linked to a workstation.');
        return;
      }
      const gates = fromStart
        ? []
        : (sourceNode?.data.qcGates ?? []).filter((gate) => freeGateIds.includes(gate.id));
      const label = qcGateLabel(gates);
      const edgeId = fromStart
        ? `link_${ARTBOARD_START_ID}_${targetNodeId}`
        : `link_${pendingLink.sourceNodeId}_${targetNodeId}_${Date.now().toString(36)}`;
      setShopfloorEdges((current) => [
        ...current,
        {
          id: edgeId,
          type: FLOW_EDGE_TYPE,
          source: pendingLink.sourceNodeId,
          target: targetNodeId,
          sourceHandle: 'out',
          targetHandle: 'in',
          ...edgeLabelProps(label),
          data: { qcGateIds: freeGateIds },
          style: FLOW_EDGE_STYLE,
          markerEnd: FLOW_EDGE_MARKER,
          selectable: true,
          deletable: true,
          interactionWidth: 28,
        },
      ]);
      setPendingLink(null);
      setMessage(
        fromStart
          ? 'Linked first workstation from Start.'
          : gates.length
            ? `Linked via ${qcGateLabel(gates)}${targetIsEnd ? ' to End' : ''}.`
            : targetIsEnd
              ? 'Linked to End.'
              : 'Linked workstations.',
      );
    },
    [pendingLink, shopfloorEdges, shopfloorNodes],
  );

  const clearUiStateForRemovedNodes = useCallback((removedIds: Set<string>) => {
    if (removedIds.size === 0) return;
    setPendingLink((current) =>
      current && removedIds.has(current.sourceNodeId) ? null : current,
    );
    setQcCreateForNodeId((current) => (current && removedIds.has(current) ? null : current));
    setQcCreateError('');
    setQcLinkModal((current) =>
      current && removedIds.has(current.sourceNodeId) ? null : current,
    );
  }, []);

  const removeNodeFromBoard = useCallback(
    (nodeId: string) => {
      if (isArtboardStartNode({ id: nodeId })) return;
      const target = shopfloorNodes.find((node) => node.id === nodeId);
      if (!target || isArtboardStartNode(target)) return;
      const nextNodes = shopfloorNodes.filter((node) => node.id !== nodeId);
      const nextEdges = shopfloorEdges.filter(
        (edge) => edge.source !== nodeId && edge.target !== nodeId,
      );
      const ensured = ensureArtboardStart(nextNodes, nextEdges);
      setShopfloorNodes(ensured.nodes);
      setShopfloorEdges(ensured.edges.map(withFlowEdgeStyle));
      clearUiStateForRemovedNodes(new Set([nodeId]));
      const kind = isArtboardEndNode(target) ? 'End' : 'workstation';
      setMessage(
        `Removed ${target.data.name || target.data.code || kind} from this artboard.`,
      );
    },
    [clearUiStateForRemovedNodes, shopfloorEdges, shopfloorNodes],
  );

  const shopfloorDisplayNodes = useMemo(
    () =>
      shopfloorNodes.map((node) => {
        if (isArtboardStartNode(node)) {
          return {
            ...node,
            id: ARTBOARD_START_ID,
            type: 'start' as const,
            deletable: false,
            data: {
              ...node.data,
              linkingOut: pendingLink?.sourceNodeId === ARTBOARD_START_ID,
              canAcceptIn: false,
              showQcCreate: false,
              qcCreateError: '',
              onOutClick: () => {
                setQcCreateForNodeId(null);
                setQcCreateError('');
                setQcLinkModal(null);
                if (pendingLink?.sourceNodeId === ARTBOARD_START_ID) {
                  setPendingLink(null);
                  setMessage('Link cancelled.');
                  return;
                }
                if (shopfloorEdges.some((edge) => edge.source === ARTBOARD_START_ID)) {
                  setMessage('Start is already linked. Delete that link to reconnect.');
                  return;
                }
                setPendingLink({ sourceNodeId: ARTBOARD_START_ID, qcGateIds: [] });
                setMessage(
                  'Click the artboard to create & link the first workstation, or click IN on an existing one.',
                );
              },
              onInClick: undefined,
              onRemove: undefined,
              onQcCreateSave: undefined,
              onQcCreateCancel: undefined,
            },
          };
        }
        if (isArtboardEndNode(node)) {
          return {
            ...node,
            type: 'end' as const,
            deletable: true,
            data: {
              ...node.data,
              linkingOut: false,
              canAcceptIn: Boolean(
                pendingLink &&
                  pendingLink.sourceNodeId !== node.id &&
                  pendingLink.sourceNodeId !== ARTBOARD_START_ID,
              ),
              showQcCreate: false,
              qcCreateError: '',
              onOutClick: undefined,
              onInClick: () => {
                if (
                  pendingLink &&
                  pendingLink.sourceNodeId !== node.id &&
                  pendingLink.sourceNodeId !== ARTBOARD_START_ID
                ) {
                  completeLinkTo(node.id);
                }
              },
              onRemove: () => removeNodeFromBoard(node.id),
              onQcCreateSave: undefined,
              onQcCreateCancel: undefined,
            },
          };
        }
        return {
          ...node,
          type: 'workstation' as const,
          deletable: true,
          data: {
            ...node.data,
            linkingOut: pendingLink?.sourceNodeId === node.id,
            canAcceptIn: Boolean(pendingLink && pendingLink.sourceNodeId !== node.id),
            showQcCreate: qcCreateForNodeId === node.id,
            qcCreateError: qcCreateForNodeId === node.id ? qcCreateError : '',
            onOutClick: () => openOutQcModal(node.id),
            onInClick: () => {
              if (pendingLink && pendingLink.sourceNodeId !== node.id) {
                completeLinkTo(node.id);
              }
            },
            onRemove: () => removeNodeFromBoard(node.id),
            onQcCreateSave: (name: string) => saveInlineQcGate(node.id, name),
            onQcCreateCancel: () => {
              setQcCreateForNodeId(null);
              setQcCreateError('');
            },
          },
        };
      }),
    [
      completeLinkTo,
      openOutQcModal,
      pendingLink,
      qcCreateError,
      qcCreateForNodeId,
      removeNodeFromBoard,
      saveInlineQcGate,
      shopfloorEdges,
      shopfloorNodes,
    ],
  );

  useEffect(() => {
    if (!boardReady || !boardScope) return;
    saveDesignBoard(shopfloorNodes, shopfloorEdges, boardScope);
  }, [boardReady, boardScope, shopfloorNodes, shopfloorEdges]);

  const onShopfloorNodesChange: OnNodesChange = useCallback(
    (changes) => {
      const safeChanges = changes.filter(
        (change) => !(change.type === 'remove' && change.id === ARTBOARD_START_ID),
      );
      const removedIds = new Set(
        safeChanges.filter((change) => change.type === 'remove').map((change) => change.id),
      );
      if (removedIds.size === 0) {
        setShopfloorNodes(
          (current) => applyNodeChanges(safeChanges, current) as Node<WorkstationArtboardData>[],
        );
        return;
      }
      const nextNodes = applyNodeChanges(safeChanges, shopfloorNodes) as Node<WorkstationArtboardData>[];
      const nextEdges = shopfloorEdges.filter(
        (edge) => !removedIds.has(edge.source) && !removedIds.has(edge.target),
      );
      const ensured = ensureArtboardStart(nextNodes, nextEdges);
      setShopfloorNodes(ensured.nodes);
      setShopfloorEdges(ensured.edges.map(withFlowEdgeStyle));
      clearUiStateForRemovedNodes(removedIds);
      setMessage(
        removedIds.size === 1
          ? 'Removed workstation from this artboard.'
          : `Removed ${removedIds.size} workstations from this artboard.`,
      );
    },
    [clearUiStateForRemovedNodes, shopfloorEdges, shopfloorNodes],
  );
  const onShopfloorEdgesChange: OnEdgesChange = useCallback(
    (changes) =>
      setShopfloorEdges((current) => applyEdgeChanges(changes, current) as Edge<ShopfloorEdgeData>[]),
    [],
  );

  const setEdgeLabelOffset = useCallback((edgeId: string, offset: number) => {
    const clamped = clampLabelOffset(offset);
    setShopfloorEdges((current) =>
      current.map((edge) =>
        edge.id === edgeId ? patchEdgeData(edge, { labelOffset: clamped }) : edge,
      ),
    );
  }, []);

  const setEdgeRoutePoints = useCallback((edgeId: string, points: ShopfloorRoutePoint[]) => {
    setShopfloorEdges((current) =>
      current.map((edge) =>
        edge.id === edgeId ? patchEdgeData(edge, { routePoints: points }) : edge,
      ),
    );
  }, []);

  useEffect(() => {
    if (!pendingLink) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setPendingLink(null);
        setMessage('Link cancelled.');
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pendingLink]);

  function createWorkstation() {
    const name = form.name.trim();
    const description = form.description.trim();
    if (!name) {
      setFormError('Name is required.');
      return;
    }
    const used = new Set(workstationNodes.map((node) => node.data.code));
    const code = workstationCodeFromName(name, used);
    const placed = placeWorkstationOnBoard({
      code,
      name,
      description,
      uom: '',
      uomConversions: [],
      warehouseIds: [],
      stickerDesign: getDefaultStickerDesign(),
      qcGates: [],
      machines: [],
      inForm: [],
      outForm: [],
      inFormActive: true,
      outFormActive: true,
    });
    if (placed) {
      setMessage(
        placed.linked
          ? `Saved ${placed.code} and linked from the previous workstation.`
          : `Saved ${placed.code} on the design board.`,
      );
    }
  }

  if (!factoryKey || !familyKey) {
    return <Navigate to="/masters" replace />;
  }
  if (
    factory &&
    productFamily &&
    (looksLikeUuid(factoryKey) || looksLikeUuid(familyKey)) &&
    (factoryKey !== factory.code || familyKey !== productFamily.code)
  ) {
    return <Navigate to={studioPath(factory.code, productFamily.code)} replace />;
  }
  if (!factories.isLoading && factoryKey && !factory) {
    return <Navigate to="/masters" replace />;
  }
  if (!assignedFamilies.isLoading && factoryId && familyKey && !productFamily) {
    return (
      <Navigate to={factorySectionPath(factoryCode, 'product-families')} replace />
    );
  }

  const backToFamilies = factorySectionPath(factoryCode, 'product-families');
  const crumbLinkClass =
    'truncate text-[var(--color-muted)] transition-colors hover:text-[var(--color-brand)]';

  return (
    <div className="ibilz-page">
      <PageHeader
        title={productFamily?.name || 'Design studio'}
        back={
          <nav
            aria-label="Breadcrumb"
            className="mb-2 flex min-w-0 flex-wrap items-center gap-2 text-sm font-semibold"
          >
            <button type="button" className={crumbLinkClass} onClick={() => navigate(backToFamilies)}>
              {factory?.name || factoryCode}
            </button>
            <span className="text-[var(--color-line)]" aria-hidden>
              /
            </span>
            <span className="truncate text-[var(--color-ink)]">
              {productFamily?.name || 'Studio'}
            </span>
          </nav>
        }
        actions={
          <DocumentActionButton action="back" onClick={() => navigate(backToFamilies)}>
            Back
          </DocumentActionButton>
        }
      />
      <div className="flex min-h-[640px] gap-3">
        <aside className="flex w-[240px] shrink-0 flex-col overflow-hidden rounded-[var(--radius-sm)] border border-[var(--color-line)] bg-[var(--color-surface)]">
          <div className="border-b border-[var(--color-line)] px-3 py-3">
            <p className="text-sm font-semibold text-[var(--color-ink)]">Artboard elements</p>
            <p className="mt-1 text-xs text-[var(--color-muted)]">
              Drag Ends and workstations onto the artboard. Workstation attributes stay shared in this factory.
            </p>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-2">
            <div className="mb-3">
              <p className="px-1 pb-1.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--color-muted)]">
                Flow
              </p>
              <ul className="flex flex-col gap-1.5">
                <li>
                  <button
                    type="button"
                    draggable
                    onDragStart={onEndPaletteDragStart}
                    className="flex w-full flex-col items-start gap-0.5 rounded-[var(--radius-sm)] border border-[#e7b396] bg-[#fff1e8] px-2.5 py-2 text-left transition-colors hover:border-[#d49274] active:cursor-grabbing cursor-grab"
                    title="Drag End onto the artboard. Multiple Ends are allowed for scrap and other outputs."
                  >
                    <span className="text-sm font-semibold text-[var(--color-ink)]">End</span>
                    <span className="text-[11px] font-medium text-[var(--color-muted)]">
                      Output / scrap terminal
                    </span>
                    {endNodes.length > 0 ? (
                      <span className="mt-1 text-[10px] font-semibold uppercase tracking-wide text-[#c47b58]">
                        {endNodes.length} on board
                      </span>
                    ) : null}
                  </button>
                </li>
              </ul>
            </div>

            <div>
              <p className="px-1 pb-1.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--color-muted)]">
                Factory workstations
              </p>
              {factoryWorkstations.isLoading ? (
                <p className="px-2 py-3 text-xs text-[var(--color-muted)]">Loading…</p>
              ) : paletteWorkstations.length === 0 ? (
                <p className="px-2 py-3 text-xs text-[var(--color-muted)]">
                  No factory workstations yet. Click the artboard to create one.
                </p>
              ) : (
                <ul className="flex flex-col gap-1.5">
                  {paletteWorkstations.map((item) => {
                    const onBoard = boardCodes.has(item.code);
                    return (
                      <li key={item.code}>
                        <button
                          type="button"
                          draggable={!onBoard}
                          onDragStart={(event) => onPaletteDragStart(event, item.code)}
                          disabled={onBoard}
                          className={cn(
                            'flex w-full flex-col items-start gap-0.5 rounded-[var(--radius-sm)] border px-2.5 py-2 text-left transition-colors',
                            onBoard
                              ? 'cursor-not-allowed border-[var(--color-line)] bg-[var(--color-bg)] opacity-60'
                              : 'cursor-grab border-[var(--color-line)] bg-[var(--color-surface)] hover:border-[var(--color-brand)] hover:bg-[rgb(118_184_82_/_0.08)] active:cursor-grabbing',
                          )}
                          title={onBoard ? 'Already on this artboard' : `Drag ${item.code} onto the artboard`}
                        >
                          <span className="text-sm font-semibold text-[var(--color-ink)]">{item.name}</span>
                          <span className="text-[11px] font-medium text-[var(--color-muted)]">{item.code}</span>
                          {onBoard ? (
                            <span className="mt-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--color-brand-strong)]">
                              On board
                            </span>
                          ) : null}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        </aside>

        <div
          className="relative min-w-0 flex-1 overflow-hidden rounded-[var(--radius-sm)] bg-[var(--color-surface)]"
          onDragOver={onArtboardDragOver}
          onDrop={onArtboardDrop}
        >
          <ReactFlow
            nodes={shopfloorDisplayNodes}
            edges={withEdgeLanes(shopfloorEdges, {
              onLabelOffsetChange: setEdgeLabelOffset,
              onRoutePointsChange: setEdgeRoutePoints,
            }).map((edge) => {
              const sourceNode = shopfloorNodes.find((node) => node.id === edge.source);
              const gates = isArtboardFlowNode(sourceNode ?? { id: edge.source })
                ? []
                : (sourceNode?.data.qcGates ?? []).filter((gate) =>
                    (edge.data?.qcGateIds ?? []).includes(gate.id),
                  );
              const label =
                qcGateLabel(gates) ?? (typeof edge.label === 'string' ? edge.label : undefined);
              return {
                ...edge,
                type: FLOW_EDGE_TYPE,
                ...edgeLabelProps(label),
                data: {
                  ...edge.data,
                  onLabelClick:
                    label && !isArtboardFlowNode(sourceNode ?? { id: edge.source })
                      ? () => openEdgeQcEditor(edge.id)
                      : undefined,
                },
                selectable: true,
                deletable: true,
                interactionWidth: edge.interactionWidth ?? 28,
                style: edge.selected ? FLOW_EDGE_SELECTED_STYLE : (edge.style ?? FLOW_EDGE_STYLE),
                markerEnd: edge.selected
                  ? FLOW_EDGE_MARKER_SELECTED
                  : (edge.markerEnd ?? FLOW_EDGE_MARKER),
              };
            })}
            nodeTypes={shopfloorNodeTypes}
            edgeTypes={shopfloorEdgeTypes}
            onNodesChange={onShopfloorNodesChange}
            onEdgesChange={onShopfloorEdgesChange}
            nodesConnectable={false}
            deleteKeyCode={['Backspace', 'Delete']}
            edgesFocusable
            elementsSelectable
            elevateEdgesOnSelect
            defaultEdgeOptions={{
              type: FLOW_EDGE_TYPE,
              style: FLOW_EDGE_STYLE,
              markerEnd: FLOW_EDGE_MARKER,
              selectable: true,
              deletable: true,
              interactionWidth: 28,
            }}
            onInit={(instance) => setScreenToFlow(() => instance.screenToFlowPosition.bind(instance))}
            onNodeClick={(_, node) => {
              if (pendingLink) return;
              if (isArtboardFlowNode(node)) return;
              navigate(workstationPath(factoryCode, familyCode, node.data.code || node.id));
            }}
            onEdgeClick={(event) => {
              event.stopPropagation();
            }}
            onPaneClick={(event) => {
              const position = screenToFlow?.({ x: event.clientX, y: event.clientY }) ?? {
                x: 80 + shopfloorNodes.length * 40,
                y: 80,
              };
              if (pendingLink) {
                openCreateAt(position, { forPendingLink: true });
                return;
              }
              openCreateAt(position);
            }}
            onDragOver={onArtboardDragOver}
            onDrop={onArtboardDrop}
            fitView={shopfloorNodes.length > 0}
            onlyRenderVisibleElements
            proOptions={{ hideAttribution: true }}
          >
            <Background gap={20} />
            <Controls />
          </ReactFlow>
        </div>
      </div>

      {message ? <p className="mt-3 text-sm">{message}</p> : null}

      <Modal
        open={Boolean(qcLinkModal)}
        title={qcLinkModal?.edgeId ? 'Edit QC gates' : 'Select QC gates'}
        scrollForm
        onOpenChange={(next) => {
          if (!next) {
            setQcLinkModal(null);
            setQcModalNewName('');
            setQcModalNewError('');
          }
        }}
      >
        {qcLinkModal && qcLinkSource ? (
          <form
            className="ibilz-modal-form"
            onSubmit={(event) => {
              event.preventDefault();
              confirmQcLink();
            }}
          >
            <div className="ibilz-modal-form__scroll">
              <div className="flex flex-col gap-4">
                <p className="text-sm text-[var(--color-muted)]">
                  From <span className="font-semibold text-[var(--color-ink)]">{qcLinkSource.data.name}</span>
                  {' · '}
                  {qcLinkSource.data.code}
                </p>
                {availableQcGates.length === 0 ? (
                  <p className="text-sm text-[var(--color-muted)]">
                    {(qcLinkSource.data.qcGates ?? []).length === 0
                      ? 'No QC gates yet. Create one below.'
                      : 'All existing QC gates are already linked. Create another below.'}
                  </p>
                ) : (
                  <div className="flex flex-col gap-2">
                    {availableQcGates.map((gate) => {
                      const active = qcLinkModal.selectedIds.includes(gate.id);
                      return (
                        <button
                          key={gate.id}
                          type="button"
                          className={cn(
                            'flex items-start gap-3 rounded-[var(--radius-sm)] border px-3.5 py-3 text-left transition-colors',
                            active
                              ? 'border-[var(--color-brand)] bg-[rgb(118_184_82_/_0.1)]'
                              : 'border-[var(--color-line)] bg-[var(--color-canvas)] hover:border-[var(--color-brand)]/50',
                          )}
                          onClick={() =>
                            setQcLinkModal({
                              ...qcLinkModal,
                              error: '',
                              selectedIds: active
                                ? qcLinkModal.selectedIds.filter((id) => id !== gate.id)
                                : [...qcLinkModal.selectedIds, gate.id],
                            })
                          }
                        >
                          <span
                            className={cn(
                              'mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border',
                              active
                                ? 'border-[var(--color-brand)] bg-[var(--color-brand)] text-white'
                                : 'border-[var(--color-line)] bg-white',
                            )}
                            aria-hidden
                          >
                            {active ? (
                              <svg viewBox="0 0 12 12" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="2">
                                <path d="M2.5 6.5 5 9l4.5-6" strokeLinecap="round" strokeLinejoin="round" />
                              </svg>
                            ) : null}
                          </span>
                          <span className="min-w-0">
                            <span className="block text-sm font-semibold text-[var(--color-ink)]">{gate.name}</span>
                            <span className="mt-0.5 block text-xs font-medium text-[var(--color-muted)]">{gate.code}</span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                <div className="rounded-[var(--radius-sm)] border border-dashed border-[var(--color-line)] bg-[var(--color-bg)] p-3">
                  <p className="text-xs font-semibold text-[var(--color-ink)]">New QC gate</p>
                  <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-end">
                    <div className="min-w-0 flex-1">
                      <FormField label="Name" htmlFor="qc-modal-new-name">
                        <TextInput
                          id="qc-modal-new-name"
                          value={qcModalNewName}
                          onChange={(event) => {
                            setQcModalNewError('');
                            setQcModalNewName(event.target.value);
                          }}
                          placeholder="Incoming inspection"
                          onKeyDown={(event) => {
                            if (event.key === 'Enter') {
                              event.preventDefault();
                              saveQcGateFromLinkModal();
                            }
                          }}
                        />
                      </FormField>
                    </div>
                    <Button type="button" onClick={() => saveQcGateFromLinkModal()}>
                      <PlusIcon />
                      Add
                    </Button>
                  </div>
                  {qcModalNewError ? (
                    <p className="mt-1.5 text-sm text-[var(--color-danger)]">{qcModalNewError}</p>
                  ) : null}
                </div>

                {qcLinkModal.error ? <p className="text-sm text-[var(--color-danger)]">{qcLinkModal.error}</p> : null}
              </div>
            </div>
            <div className="ibilz-modal-form__foot flex justify-end gap-2">
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  setQcLinkModal(null);
                  setQcModalNewName('');
                  setQcModalNewError('');
                }}
              >
                <CancelIcon />
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={!qcLinkModal.edgeId && qcLinkModal.selectedIds.length === 0}
              >
                {qcLinkModal.edgeId ? <SaveIcon /> : <PlusIcon />}
                {qcLinkModal.edgeId ? 'Save' : 'Continue'}
              </Button>
            </div>
          </form>
        ) : null}
      </Modal>

      <Modal
        open={createOpen}
        title={pendingLink ? 'New linked workstation' : 'New workstation'}
        scrollForm
        onOpenChange={(next) => {
          setCreateOpen(next);
          if (!next) {
            setPendingPosition(null);
            setFormError('');
          }
        }}
      >
        <form
          className="ibilz-modal-form"
          onSubmit={(event) => {
            event.preventDefault();
            createWorkstation();
          }}
        >
          <div className="ibilz-modal-form__scroll">
            <div className="flex flex-col gap-4">
              {pendingLink ? (
                <p className="text-sm text-[var(--color-muted)]">
                  This workstation will connect automatically from the selected QC output.
                </p>
              ) : null}
              <FormField
                label="Name"
                htmlFor="ws-name"
                required
                error={formError && !form.name.trim() ? formError : undefined}
              >
                <TextInput
                  id="ws-name"
                  value={form.name}
                  onChange={(event) => {
                    setFormError('');
                    setForm((current) => ({ ...current, name: event.target.value }));
                  }}
                  placeholder="Banburying"
                  autoFocus
                />
              </FormField>
              <FormField label="Description" htmlFor="ws-description">
                <textarea
                  id="ws-description"
                  className="min-h-24 w-full rounded-[var(--radius-sm)] border border-[var(--color-line)] bg-[var(--color-surface)] px-3.5 py-2.5 text-[15px] outline-none transition-colors focus:border-[var(--color-brand)] focus:ring-2 focus:ring-[var(--color-brand)]/20"
                  value={form.description}
                  onChange={(event) =>
                    setForm((current) => ({ ...current, description: event.target.value }))
                  }
                  placeholder="What this workstation does"
                />
              </FormField>
              {formError ? <p className="text-sm text-[var(--color-danger)]">{formError}</p> : null}
            </div>
          </div>
          <div className="ibilz-modal-form__foot flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setCreateOpen(false)}>
              <CancelIcon />
              Cancel
            </Button>
            <Button type="submit">
              {pendingLink ? <PlusIcon /> : <SaveIcon />}
              {pendingLink ? 'Create & link' : 'Save'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
