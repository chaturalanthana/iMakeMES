import { useCallback, useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import {
  Background,
  Controls,
  Handle,
  MarkerType,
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
import { CancelIcon, PlusIcon, SaveIcon } from '../../ui-icons.js';
import {
  factorySectionPath,
  hydrateDesignBoardFromApi,
  loadDesignBoard,
  looksLikeUuid,
  matchByIdOrCode,
  saveDesignBoard,
  studioPath,
  workstationPath,
  type ShopfloorEdgeData,
  type WorkstationArtboardData,
} from './design-board.js';
import { getDefaultStickerDesign } from './sticker/sticker-design.js';
import type { QcGate } from './workstation-workspace.js';

type Factory = { id: string; code: string; name: string };
type ProductGroup = { id: string; code: string; name: string };

type WorkstationForm = {
  name: string;
  description: string;
};

const emptyWorkstationForm = (): WorkstationForm => ({
  name: '',
  description: '',
});

const FLOW_EDGE_STYLE: Edge['style'] = {
  stroke: 'var(--color-brand)',
  strokeWidth: 2,
};

const FLOW_EDGE_SELECTED_STYLE: Edge['style'] = {
  stroke: 'var(--color-brand-strong)',
  strokeWidth: 3,
};

const FLOW_EDGE_MARKER = {
  type: MarkerType.ArrowClosed,
  width: 16,
  height: 16,
  color: 'var(--color-brand)',
};

const FLOW_EDGE_LABEL_STYLE: NonNullable<Edge['labelStyle']> = {
  fill: '#ffffff',
  fontSize: 11,
  fontWeight: 700,
};

const FLOW_EDGE_LABEL_BG: NonNullable<Edge['labelBgStyle']> = {
  fill: 'var(--color-brand)',
};

function edgeLabelProps(label: string | undefined): Pick<
  Edge,
  'label' | 'labelStyle' | 'labelShowBg' | 'labelBgStyle' | 'labelBgPadding' | 'labelBgBorderRadius'
> {
  if (!label) return {};
  return {
    label,
    labelStyle: FLOW_EDGE_LABEL_STYLE,
    labelShowBg: true,
    labelBgStyle: FLOW_EDGE_LABEL_BG,
    labelBgPadding: [8, 6],
    labelBgBorderRadius: 6,
  };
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

function WorkstationArtboardNode({ data, selected }: NodeProps<Node<WorkstationArtboardData>>) {
  return (
    <div
      className={`relative min-w-[168px] rounded-[10px] border-2 bg-white px-3.5 py-2.5 text-left text-[13px] shadow-sm ${
        selected
          ? 'border-[var(--color-brand)] ring-2 ring-[var(--color-brand)]/20'
          : data.linkingOut
            ? 'border-[var(--color-brand-strong)] ring-2 ring-[var(--color-brand)]/30'
            : data.canAcceptIn
              ? 'border-[var(--color-brand)] ring-2 ring-[rgb(37_99_235_/_0.25)]'
              : 'border-[var(--color-brand)]'
      }`}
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
      <p className="font-semibold text-[var(--color-ink)]">{data.name || data.code}</p>
      <p className="mt-0.5 text-[11px] font-medium text-[var(--color-muted)]">{data.code}</p>
    </div>
  );
}

const shopfloorNodeTypes = { workstation: WorkstationArtboardNode };

export function StudioPage() {
  const navigate = useNavigate();
  const { factoryId: rawFactoryKey = '', groupId: rawGroupKey = '' } = useParams<{
    factoryId: string;
    groupId: string;
  }>();
  const factoryKey = decodeURIComponent(rawFactoryKey);
  const groupKey = decodeURIComponent(rawGroupKey);

  const factories = useQuery({
    queryKey: ['factories'],
    enabled: Boolean(factoryKey),
    queryFn: () => api<{ items: Factory[] }>('/v1/factories'),
  });
  const productGroups = useQuery({
    queryKey: ['product-groups'],
    enabled: Boolean(groupKey),
    queryFn: () => api<{ items: ProductGroup[] }>('/v1/product-groups'),
  });

  const factory = matchByIdOrCode(factories.data?.items, factoryKey);
  const productGroup = matchByIdOrCode(productGroups.data?.items, groupKey);
  const factoryCode = factory?.code ?? factoryKey;
  const groupCode = productGroup?.code ?? groupKey;
  const boardGroupId = productGroup?.id ?? null;

  const [boardReady, setBoardReady] = useState(false);
  const [shopfloorNodes, setShopfloorNodes] = useState<Node<WorkstationArtboardData>[]>([]);
  const [shopfloorEdges, setShopfloorEdges] = useState<Edge<ShopfloorEdgeData>[]>([]);

  useEffect(() => {
    if (!boardGroupId) {
      setBoardReady(false);
      setShopfloorNodes([]);
      setShopfloorEdges([]);
      return;
    }
    let cancelled = false;
    setBoardReady(false);
    void (async () => {
      const remote = await hydrateDesignBoardFromApi(boardGroupId);
      if (cancelled) return;
      const board = remote ?? loadDesignBoard(boardGroupId);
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
  }, [boardGroupId]);
  const [message, setMessage] = useState('');
  const [screenToFlow, setScreenToFlow] = useState<((point: XYPosition) => XYPosition) | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [pendingPosition, setPendingPosition] = useState<XYPosition | null>(null);
  const [form, setForm] = useState<WorkstationForm>(emptyWorkstationForm);
  const [formError, setFormError] = useState('');
  const [qcLinkModal, setQcLinkModal] = useState<{
    sourceNodeId: string;
    selectedIds: string[];
    error: string;
  } | null>(null);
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
      for (const gateId of edge.data?.qcGateIds ?? []) used.add(gateId);
    }
    return used;
  }, [qcLinkModal, shopfloorEdges]);

  const availableQcGates = useMemo(() => {
    if (!qcLinkSource) return [];
    return (qcLinkSource.data.qcGates ?? []).filter((gate) => !usedQcGateIdsForSource.has(gate.id));
  }, [qcLinkSource, usedQcGateIdsForSource]);

  function openCreateAt(position: XYPosition) {
    setPendingPosition(position);
    setForm(emptyWorkstationForm());
    setFormError('');
    setCreateOpen(true);
  }

  const openOutQcModal = useCallback(
    (nodeId: string) => {
      setPendingLink(null);
      const used = new Set<string>();
      for (const edge of shopfloorEdges) {
        if (edge.source !== nodeId) continue;
        for (const gateId of edge.data?.qcGateIds ?? []) used.add(gateId);
      }
      const source = shopfloorNodes.find((node) => node.id === nodeId);
      const available = (source?.data.qcGates ?? []).filter((gate) => !used.has(gate.id));
      if ((source?.data.qcGates ?? []).length === 0) {
        setMessage('Add QC gates on this workstation before linking OUT.');
        return;
      }
      if (available.length === 0) {
        setMessage('All QC gates from this workstation are already linked.');
        return;
      }
      setQcLinkModal({ sourceNodeId: nodeId, selectedIds: [], error: '' });
    },
    [shopfloorEdges, shopfloorNodes],
  );

  const confirmQcLink = useCallback(() => {
    if (!qcLinkModal) return;
    if (qcLinkModal.selectedIds.length === 0) {
      setQcLinkModal({ ...qcLinkModal, error: 'Select at least one QC gate.' });
      return;
    }
    const used = new Set<string>();
    for (const edge of shopfloorEdges) {
      if (edge.source !== qcLinkModal.sourceNodeId) continue;
      for (const gateId of edge.data?.qcGateIds ?? []) used.add(gateId);
    }
    const stillFree = qcLinkModal.selectedIds.filter((id) => !used.has(id));
    if (stillFree.length === 0) {
      setQcLinkModal({
        ...qcLinkModal,
        selectedIds: [],
        error: 'Selected QC gates are already linked to another workstation.',
      });
      return;
    }
    if (stillFree.length !== qcLinkModal.selectedIds.length) {
      setQcLinkModal({
        ...qcLinkModal,
        selectedIds: stillFree,
        error: 'Some selected QC gates are already linked. Review the selection.',
      });
      return;
    }

    const sourceId = qcLinkModal.sourceNodeId;
    const targets = shopfloorNodes.filter((node) => node.id !== sourceId);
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
      openCreateAt(position);
      setMessage('No next workstation yet — create one to continue the link.');
      return;
    }

    setMessage('Click IN on the next workstation to connect.');
  }, [qcLinkModal, shopfloorEdges, shopfloorNodes]);

  const completeLinkTo = useCallback(
    (targetNodeId: string) => {
      if (!pendingLink || pendingLink.sourceNodeId === targetNodeId) return;
      const sourceNode = shopfloorNodes.find((node) => node.id === pendingLink.sourceNodeId);
      const used = new Set<string>();
      for (const edge of shopfloorEdges) {
        if (edge.source !== pendingLink.sourceNodeId) continue;
        for (const gateId of edge.data?.qcGateIds ?? []) used.add(gateId);
      }
      const freeGateIds = pendingLink.qcGateIds.filter((id) => !used.has(id));
      if (freeGateIds.length === 0) {
        setPendingLink(null);
        setMessage('Selected QC gates are already linked to another workstation.');
        return;
      }
      const gates = (sourceNode?.data.qcGates ?? []).filter((gate) => freeGateIds.includes(gate.id));
      const label = qcGateLabel(gates);
      const edgeId = `link_${pendingLink.sourceNodeId}_${targetNodeId}_${Date.now().toString(36)}`;
      setShopfloorEdges((current) => [
        ...current,
        {
          id: edgeId,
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
      setMessage(gates.length ? `Linked via ${qcGateLabel(gates)}.` : 'Linked workstations.');
    },
    [pendingLink, shopfloorEdges, shopfloorNodes],
  );

  const shopfloorDisplayNodes = useMemo(
    () =>
      shopfloorNodes.map((node) => ({
        ...node,
        data: {
          ...node.data,
          linkingOut: pendingLink?.sourceNodeId === node.id,
          canAcceptIn: Boolean(pendingLink && pendingLink.sourceNodeId !== node.id),
          onOutClick: () => openOutQcModal(node.id),
          onInClick: () => {
            if (pendingLink && pendingLink.sourceNodeId !== node.id) {
              completeLinkTo(node.id);
              return;
            }
          },
        },
      })),
    [completeLinkTo, openOutQcModal, pendingLink, shopfloorNodes],
  );

  useEffect(() => {
    if (!boardReady || !boardGroupId) return;
    saveDesignBoard(shopfloorNodes, shopfloorEdges, boardGroupId);
  }, [boardReady, boardGroupId, shopfloorNodes, shopfloorEdges]);

  const onShopfloorNodesChange: OnNodesChange = useCallback((changes) => {
    const removedIds = new Set(
      changes.filter((change) => change.type === 'remove').map((change) => change.id),
    );
    if (removedIds.size > 0) {
      setShopfloorEdges((current) =>
        current.filter((edge) => !removedIds.has(edge.source) && !removedIds.has(edge.target)),
      );
    }
    setShopfloorNodes((current) => applyNodeChanges(changes, current) as Node<WorkstationArtboardData>[]);
  }, []);
  const onShopfloorEdgesChange: OnEdgesChange = useCallback(
    (changes) =>
      setShopfloorEdges((current) => applyEdgeChanges(changes, current) as Edge<ShopfloorEdgeData>[]),
    [],
  );

  const removeShopfloorEdge = useCallback((edgeId: string) => {
    setShopfloorEdges((current) => current.filter((edge) => edge.id !== edgeId));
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
    const used = new Set(shopfloorNodes.map((node) => node.data.code));
    const code = workstationCodeFromName(name, used);
    const position = pendingPosition ?? {
      x: 40 + shopfloorNodes.length * 180,
      y: 80,
    };
    const node: Node<WorkstationArtboardData> = {
      id: code,
      type: 'workstation',
      position,
      data: {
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
      },
    };
    const nextNodes = [...shopfloorNodes, node];
    let nextEdges = shopfloorEdges;

    if (pendingLink && pendingLink.sourceNodeId !== code) {
      const sourceNode = shopfloorNodes.find((item) => item.id === pendingLink.sourceNodeId);
      const linked = new Set<string>();
      for (const edge of shopfloorEdges) {
        if (edge.source !== pendingLink.sourceNodeId) continue;
        for (const gateId of edge.data?.qcGateIds ?? []) linked.add(gateId);
      }
      const freeGateIds = pendingLink.qcGateIds.filter((id) => !linked.has(id));
      if (freeGateIds.length > 0) {
        const gates = (sourceNode?.data.qcGates ?? []).filter((gate) => freeGateIds.includes(gate.id));
        const label = qcGateLabel(gates);
        nextEdges = [
          ...shopfloorEdges,
          {
            id: `link_${pendingLink.sourceNodeId}_${code}_${Date.now().toString(36)}`,
            source: pendingLink.sourceNodeId,
            target: code,
            sourceHandle: 'out',
            targetHandle: 'in',
            label,
            ...edgeLabelProps(label),
            data: { qcGateIds: freeGateIds },
            style: FLOW_EDGE_STYLE,
            markerEnd: FLOW_EDGE_MARKER,
            selectable: true,
            deletable: true,
            interactionWidth: 28,
          },
        ];
        setPendingLink(null);
      }
    }

    setShopfloorNodes(nextNodes);
    setShopfloorEdges(nextEdges);
    if (boardGroupId) saveDesignBoard(nextNodes, nextEdges, boardGroupId);
    setCreateOpen(false);
    setPendingPosition(null);
    setForm(emptyWorkstationForm());
    setFormError('');
    setMessage(
      nextEdges.length > shopfloorEdges.length
        ? `Saved ${code} and linked from the previous workstation.`
        : `Saved ${code} on the design board.`,
    );
  }

  if (!factoryKey || !groupKey) {
    return <Navigate to="/masters" replace />;
  }
  if (
    factory &&
    productGroup &&
    (looksLikeUuid(factoryKey) || looksLikeUuid(groupKey)) &&
    (factoryKey !== factory.code || groupKey !== productGroup.code)
  ) {
    return <Navigate to={studioPath(factory.code, productGroup.code)} replace />;
  }
  if (!factories.isLoading && factoryKey && !factory) {
    return <Navigate to="/masters" replace />;
  }
  if (!productGroups.isLoading && groupKey && !productGroup) {
    return (
      <Navigate to={factorySectionPath(factoryCode, 'product-groups')} replace />
    );
  }

  const backToGroups = factorySectionPath(factoryCode, 'product-groups');
  const crumbLinkClass =
    'truncate text-[var(--color-muted)] transition-colors hover:text-[var(--color-brand)]';

  return (
    <div className="ibilz-page">
      <PageHeader
        title={productGroup?.name || 'Design studio'}
        back={
          <nav
            aria-label="Breadcrumb"
            className="mb-2 flex min-w-0 flex-wrap items-center gap-2 text-sm font-semibold"
          >
            <button type="button" className={crumbLinkClass} onClick={() => navigate(backToGroups)}>
              {factory?.name || factoryCode}
            </button>
            <span className="text-[var(--color-line)]" aria-hidden>
              /
            </span>
            <span className="truncate text-[var(--color-ink)]">
              {productGroup?.name || 'Studio'}
            </span>
          </nav>
        }
        actions={
          <DocumentActionButton action="back" onClick={() => navigate(backToGroups)}>
            Back
          </DocumentActionButton>
        }
      />
      <div className="relative h-[640px] overflow-hidden rounded-[var(--radius-sm)] bg-[var(--color-surface)]">
        <ReactFlow
          nodes={shopfloorDisplayNodes}
          edges={shopfloorEdges.map((edge) => {
            const sourceNode = shopfloorNodes.find((node) => node.id === edge.source);
            const gates = (sourceNode?.data.qcGates ?? []).filter((gate) =>
              (edge.data?.qcGateIds ?? []).includes(gate.id),
            );
            const label = qcGateLabel(gates) ?? (typeof edge.label === 'string' ? edge.label : undefined);
            return {
              ...edge,
              ...edgeLabelProps(label),
              selectable: true,
              deletable: true,
              interactionWidth: edge.interactionWidth ?? 28,
              style: edge.selected ? FLOW_EDGE_SELECTED_STYLE : (edge.style ?? FLOW_EDGE_STYLE),
              markerEnd: edge.markerEnd ?? FLOW_EDGE_MARKER,
            };
          })}
          nodeTypes={shopfloorNodeTypes}
          onNodesChange={onShopfloorNodesChange}
          onEdgesChange={onShopfloorEdgesChange}
          nodesConnectable={false}
          deleteKeyCode={['Backspace', 'Delete']}
          edgesFocusable
          elementsSelectable
          defaultEdgeOptions={{
            style: FLOW_EDGE_STYLE,
            markerEnd: FLOW_EDGE_MARKER,
            selectable: true,
            deletable: true,
            interactionWidth: 28,
          }}
          onInit={(instance) => setScreenToFlow(() => instance.screenToFlowPosition.bind(instance))}
          onNodeClick={(_, node) => {
            if (pendingLink) return;
            navigate(workstationPath(factoryCode, groupCode, node.data.code || node.id));
          }}
          onEdgeClick={(event) => {
            event.stopPropagation();
          }}
          onEdgeDoubleClick={(event, edge) => {
            event.stopPropagation();
            removeShopfloorEdge(edge.id);
          }}
          onPaneClick={(event) => {
            if (pendingLink) {
              setPendingLink(null);
              setMessage('Link cancelled.');
              return;
            }
            const position = screenToFlow?.({ x: event.clientX, y: event.clientY }) ?? {
              x: 80 + shopfloorNodes.length * 40,
              y: 80,
            };
            openCreateAt(position);
          }}
          fitView={shopfloorNodes.length > 0}
          onlyRenderVisibleElements
          proOptions={{ hideAttribution: true }}
        >
          <Background gap={20} />
          <Controls />
        </ReactFlow>
      </div>

      {message ? <p className="mt-3 text-sm">{message}</p> : null}

      <Modal
        open={Boolean(qcLinkModal)}
        title="Select QC gates"
        scrollForm
        onOpenChange={(next) => {
          if (!next) setQcLinkModal(null);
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
                {(qcLinkSource.data.qcGates ?? []).length === 0 ? (
                  <p className="text-sm text-[var(--color-danger)]">
                    No QC gates on this workstation. Add them in the workstation QC gates section first.
                  </p>
                ) : availableQcGates.length === 0 ? (
                  <p className="text-sm text-[var(--color-muted)]">
                    All QC gates from this workstation are already linked to another workstation.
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
                {qcLinkModal.error ? <p className="text-sm text-[var(--color-danger)]">{qcLinkModal.error}</p> : null}
              </div>
            </div>
            <div className="ibilz-modal-form__foot flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setQcLinkModal(null)}>
                <CancelIcon />
                Cancel
              </Button>
              <Button type="submit" disabled={availableQcGates.length === 0}>
                <PlusIcon />
                Continue
              </Button>
            </div>
          </form>
        ) : null}
      </Modal>

      <Modal
        open={createOpen}
        title="New workstation"
        scrollForm
        onOpenChange={(next) => {
          setCreateOpen(next);
          if (!next) setPendingPosition(null);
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
              <FormField label="Name" htmlFor="ws-name" required error={formError && !form.name.trim() ? formError : undefined}>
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
                  onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))}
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
              <SaveIcon />
              Save
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
