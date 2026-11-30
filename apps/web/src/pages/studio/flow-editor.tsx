import { useMemo } from 'react';
import {
  Background,
  Controls,
  MiniMap,
  ReactFlow,
  addEdge,
  applyEdgeChanges,
  applyNodeChanges,
  type Connection,
  type Edge,
  type Node,
  type OnConnect,
  type OnEdgesChange,
  type OnNodesChange,
} from '@xyflow/react';
import type { StudioDocument } from '@imake/shared';
import { Button, ChoiceSelect, TextInput } from '@imake/ui';
import type { Selection } from './document.js';
import { cloneDocument } from './document.js';

function toNodes(document: StudioDocument, selectedId: string | null): Node[] {
  return document.flow.nodes.map((node) => ({
    id: node.id,
    position: { x: node.x, y: node.y },
    data: { label: `${node.name}${node.workstationCode ? ` (${node.workstationCode})` : ''}` },
    selected: node.id === selectedId,
    style: {
      borderRadius: 8,
      border: `2px solid ${node.kind === 'endpoint' ? '#64748b' : node.kind === 'qc' ? '#d97706' : '#76b852'}`,
      padding: 8,
      background: '#fff',
      fontSize: 13,
      minWidth: 120,
    },
  }));
}

function toEdges(document: StudioDocument, selectedId: string | null): Edge[] {
  return document.flow.edges.map((edge) => ({
    id: edge.id,
    source: edge.from,
    target: edge.to,
    label: `${edge.kind}/${edge.receiptMode}${edge.ratio ? ` ${edge.ratio}` : ''}`,
    selected: edge.id === selectedId,
    animated: edge.kind === 'rework',
    style: { stroke: edge.kind === 'rework' ? '#d97706' : '#475569' },
  }));
}

export function FlowEditor({
  document,
  selection,
  onSelect,
  onChange,
}: {
  document: StudioDocument;
  selection: Selection;
  onSelect: (selection: Selection) => void;
  onChange: (document: StudioDocument) => void;
}) {
  const selectedNodeId = selection.kind === 'flow-node' ? selection.id : null;
  const selectedEdgeId = selection.kind === 'flow-edge' ? selection.id : null;
  const nodes = useMemo(() => toNodes(document, selectedNodeId), [document, selectedNodeId]);
  const edges = useMemo(() => toEdges(document, selectedEdgeId), [document, selectedEdgeId]);
  const selectedNode = document.flow.nodes.find((node) => node.id === selectedNodeId) ?? null;
  const selectedEdge = document.flow.edges.find((edge) => edge.id === selectedEdgeId) ?? null;

  const onNodesChange: OnNodesChange = (changes) => {
    const nextNodes = applyNodeChanges(changes, nodes);
    const next = cloneDocument(document);
    next.flow.nodes = next.flow.nodes.map((node) => {
      const pos = nextNodes.find((item) => item.id === node.id)?.position;
      return pos ? { ...node, x: pos.x, y: pos.y } : node;
    });
    onChange(next);
  };

  const onEdgesChange: OnEdgesChange = (changes) => {
    const nextEdges = applyEdgeChanges(changes, edges);
    const kept = new Set(nextEdges.map((edge) => edge.id));
    const next = cloneDocument(document);
    next.flow.edges = next.flow.edges.filter((edge) => kept.has(edge.id));
    onChange(next);
  };

  const onConnect: OnConnect = (connection: Connection) => {
    if (!connection.source || !connection.target) return;
    const id = `e_${connection.source}_${connection.target}_${document.flow.edges.length + 1}`;
    const next = cloneDocument(document);
    next.flow.edges.push({
      id,
      from: connection.source,
      to: connection.target,
      kind: 'forward',
      receiptMode: 'automatic',
    });
    onChange(next);
    onSelect({ kind: 'flow-edge', id });
    void addEdge(connection, edges);
  };

  function addNode(kind: 'workstation' | 'qc' | 'endpoint') {
    const index = document.flow.nodes.length + 1;
    const id = kind === 'endpoint' ? `end_${index}` : `${kind}_${index}`;
    const code = kind === 'endpoint' ? undefined : `WS${index}`;
    const next = cloneDocument(document);
    next.flow.nodes.push({
      id,
      kind,
      name: kind === 'endpoint' ? 'Finished' : kind === 'qc' ? `QC ${index}` : `Station ${index}`,
      workstationCode: code,
      x: 40 + (index % 4) * 200,
      y: 60 + Math.floor(index / 4) * 120,
    });
    if (code) {
      next.workstations[code] ??= {
        inputs: [],
        outputs: [],
        form: { fields: [] },
        buttons: [{ id: 'produce', action: 'produce', label: 'Produce', rules: [] }],
      };
      next.layout.workstations[code] ??= { machines: [] };
      if (!next.layout.shopfloor.nodes.some((node) => node.workstationCode === code)) {
        next.layout.shopfloor.nodes.push({ workstationCode: code, x: 40 + index * 180, y: 80 });
      }
    }
    onChange(next);
    onSelect({ kind: 'flow-node', id });
  }

  return (
    <div className="grid h-full min-h-[560px] gap-3 xl:grid-cols-[minmax(0,1fr)_320px]">
      <div className="relative overflow-hidden rounded-[var(--radius-sm)] border border-[var(--color-line)] bg-[var(--color-surface)]">
        <div className="absolute left-3 top-3 z-10 flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => addNode('workstation')}>Add workstation</Button>
          <Button variant="secondary" onClick={() => addNode('qc')}>Add QC</Button>
          <Button variant="secondary" onClick={() => addNode('endpoint')}>Add endpoint</Button>
        </div>
        <ReactFlow
          nodes={nodes}
          edges={edges}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onConnect={onConnect}
          onNodeClick={(_, node) => onSelect({ kind: 'flow-node', id: node.id })}
          onEdgeClick={(_, edge) => onSelect({ kind: 'flow-edge', id: edge.id })}
          onPaneClick={() => onSelect({ kind: 'none' })}
          fitView
          onlyRenderVisibleElements
        >
          <Background gap={16} />
          <Controls />
          <MiniMap pannable zoomable />
        </ReactFlow>
      </div>
      <aside className="space-y-3 rounded-[var(--radius-sm)] border border-[var(--color-line)] bg-[var(--color-surface)] p-4">
        {selectedNode ? (
          <>
            <h3 className="text-sm font-semibold">Flow node</h3>
            <label className="block text-xs font-medium text-[var(--color-muted)]">
              Name
              <TextInput
                value={selectedNode.name}
                onChange={(event) => {
                  const next = cloneDocument(document);
                  const node = next.flow.nodes.find((item) => item.id === selectedNode.id);
                  if (node) node.name = event.target.value;
                  onChange(next);
                }}
              />
            </label>
            <label className="block text-xs font-medium text-[var(--color-muted)]">
              Kind
              <ChoiceSelect
                value={selectedNode.kind}
                options={[
                  { value: 'workstation', label: 'Workstation' },
                  { value: 'qc', label: 'QC' },
                  { value: 'endpoint', label: 'Endpoint' },
                ]}
                onChange={(kind) => {
                  const next = cloneDocument(document);
                  const node = next.flow.nodes.find((item) => item.id === selectedNode.id);
                  if (!node) return;
                  node.kind = kind as typeof node.kind;
                  if (kind === 'endpoint') node.workstationCode = undefined;
                  else if (!node.workstationCode) node.workstationCode = 'WS1';
                  onChange(next);
                }}
              />
            </label>
            {selectedNode.kind !== 'endpoint' ? (
              <label className="block text-xs font-medium text-[var(--color-muted)]">
                Workstation code
                <TextInput
                  value={selectedNode.workstationCode ?? ''}
                  onChange={(event) => {
                    const code = event.target.value.toUpperCase();
                    const next = cloneDocument(document);
                    const node = next.flow.nodes.find((item) => item.id === selectedNode.id);
                    if (!node) return;
                    node.workstationCode = code;
                    if (code && !next.workstations[code]) {
                      next.workstations[code] = {
                        inputs: [],
                        outputs: [],
                        form: { fields: [] },
                        buttons: [{ id: 'produce', action: 'produce', label: 'Produce', rules: [] }],
                      };
                      next.layout.workstations[code] ??= { machines: [] };
                    }
                    onChange(next);
                  }}
                />
              </label>
            ) : null}
            <Button
              variant="danger"
              onClick={() => {
                const next = cloneDocument(document);
                next.flow.nodes = next.flow.nodes.filter((node) => node.id !== selectedNode.id);
                next.flow.edges = next.flow.edges.filter((edge) => edge.from !== selectedNode.id && edge.to !== selectedNode.id);
                onChange(next);
                onSelect({ kind: 'none' });
              }}
            >
              Delete node
            </Button>
          </>
        ) : selectedEdge ? (
          <>
            <h3 className="text-sm font-semibold">Flow edge</h3>
            <label className="block text-xs font-medium text-[var(--color-muted)]">
              Kind
              <ChoiceSelect
                value={selectedEdge.kind}
                options={[
                  { value: 'forward', label: 'Forward' },
                  { value: 'branch', label: 'Branch' },
                  { value: 'rework', label: 'Rework' },
                ]}
                onChange={(kind) => {
                  const next = cloneDocument(document);
                  const edge = next.flow.edges.find((item) => item.id === selectedEdge.id);
                  if (!edge) return;
                  edge.kind = kind as typeof edge.kind;
                  if (kind === 'rework' && !edge.maxLoops) edge.maxLoops = 1;
                  onChange(next);
                }}
              />
            </label>
            <label className="block text-xs font-medium text-[var(--color-muted)]">
              Receipt mode
              <ChoiceSelect
                value={selectedEdge.receiptMode}
                options={[
                  { value: 'automatic', label: 'Automatic' },
                  { value: 'acceptance', label: 'Acceptance' },
                ]}
                onChange={(receiptMode) => {
                  const next = cloneDocument(document);
                  const edge = next.flow.edges.find((item) => item.id === selectedEdge.id);
                  if (edge) edge.receiptMode = receiptMode as typeof edge.receiptMode;
                  onChange(next);
                }}
              />
            </label>
            <label className="block text-xs font-medium text-[var(--color-muted)]">
              Ratio
              <TextInput
                value={selectedEdge.ratio ?? ''}
                onChange={(event) => {
                  const next = cloneDocument(document);
                  const edge = next.flow.edges.find((item) => item.id === selectedEdge.id);
                  if (edge) edge.ratio = event.target.value || undefined;
                  onChange(next);
                }}
              />
            </label>
            {selectedEdge.kind === 'rework' ? (
              <label className="block text-xs font-medium text-[var(--color-muted)]">
                Max loops
                <TextInput
                  value={String(selectedEdge.maxLoops ?? 1)}
                  onChange={(event) => {
                    const next = cloneDocument(document);
                    const edge = next.flow.edges.find((item) => item.id === selectedEdge.id);
                    if (edge) edge.maxLoops = Number(event.target.value) || 1;
                    onChange(next);
                  }}
                />
              </label>
            ) : null}
            <Button
              variant="danger"
              onClick={() => {
                const next = cloneDocument(document);
                next.flow.edges = next.flow.edges.filter((edge) => edge.id !== selectedEdge.id);
                onChange(next);
                onSelect({ kind: 'none' });
              }}
            >
              Delete edge
            </Button>
          </>
        ) : (
          <p className="text-sm text-[var(--color-muted)]">Select a node or edge, or drag between nodes to connect them.</p>
        )}
      </aside>
    </div>
  );
}
