import { useMemo } from 'react';
import {
  Background,
  Controls,
  ReactFlow,
  applyNodeChanges,
  type Node,
  type OnNodesChange,
} from '@xyflow/react';
import type { StudioDocument } from '@imake/shared';
import { Button, TextInput } from '@imake/ui';
import { cloneDocument, emptyWorkstation, type Selection } from './document.js';

export function ShopfloorEditor({
  document,
  selection,
  onSelect,
  onChange,
  onOpenWorkstation,
}: {
  document: StudioDocument;
  selection: Selection;
  onSelect: (selection: Selection) => void;
  onChange: (document: StudioDocument) => void;
  onOpenWorkstation: (code: string) => void;
}) {
  const selectedCode = selection.kind === 'shop-node' ? selection.workstationCode : null;
  const nodes: Node[] = useMemo(
    () =>
      document.layout.shopfloor.nodes.map((node) => ({
        id: node.workstationCode,
        position: { x: node.x, y: node.y },
        data: { label: node.workstationCode },
        selected: node.workstationCode === selectedCode,
        style: {
          borderRadius: 10,
          border: '2px solid #76b852',
          padding: 12,
          minWidth: 140,
          background: '#fff',
          fontWeight: 600,
        },
      })),
    [document.layout.shopfloor.nodes, selectedCode],
  );

  const onNodesChange: OnNodesChange = (changes) => {
    const nextNodes = applyNodeChanges(changes, nodes);
    const next = cloneDocument(document);
    next.layout.shopfloor.nodes = next.layout.shopfloor.nodes.map((node) => {
      const pos = nextNodes.find((item) => item.id === node.workstationCode)?.position;
      return pos ? { ...node, x: pos.x, y: pos.y } : node;
    });
    onChange(next);
  };

  function addWorkstation() {
    const code = `WS${document.layout.shopfloor.nodes.length + 1}`;
    const next = cloneDocument(document);
    next.layout.shopfloor.nodes.push({
      workstationCode: code,
      x: 40 + document.layout.shopfloor.nodes.length * 180,
      y: 100,
    });
    next.workstations[code] = emptyWorkstation();
    next.layout.workstations[code] = { machines: [] };
    onChange(next);
    onSelect({ kind: 'shop-node', workstationCode: code });
  }

  const selected = selectedCode
    ? document.layout.shopfloor.nodes.find((node) => node.workstationCode === selectedCode)
    : null;

  return (
    <div className="grid h-full min-h-[560px] gap-3 xl:grid-cols-[minmax(0,1fr)_300px]">
      <div className="relative overflow-hidden rounded-[var(--radius-sm)] border border-[var(--color-line)] bg-[var(--color-surface)]">
        <div className="absolute left-3 top-3 z-10">
          <Button variant="secondary" onClick={addWorkstation}>Add workstation</Button>
        </div>
        <ReactFlow
          nodes={nodes}
          edges={[]}
          onNodesChange={onNodesChange}
          onNodeClick={(_, node) => onSelect({ kind: 'shop-node', workstationCode: node.id })}
          onNodeDoubleClick={(_, node) => onOpenWorkstation(node.id)}
          onPaneClick={() => onSelect({ kind: 'none' })}
          fitView
          onlyRenderVisibleElements
        >
          <Background gap={20} />
          <Controls />
        </ReactFlow>
      </div>
      <aside className="space-y-3 rounded-[var(--radius-sm)] border border-[var(--color-line)] bg-[var(--color-surface)] p-4">
        {selected ? (
          <>
            <h3 className="text-sm font-semibold">Shopfloor node</h3>
            <label className="block text-xs font-medium text-[var(--color-muted)]">
              Workstation code
              <TextInput
                value={selected.workstationCode}
                onChange={(event) => {
                  const code = event.target.value.toUpperCase();
                  const prev = selected.workstationCode;
                  const next = cloneDocument(document);
                  const shop = next.layout.shopfloor.nodes.find((node) => node.workstationCode === prev);
                  if (!shop) return;
                  shop.workstationCode = code;
                  if (next.workstations[prev] && !next.workstations[code]) {
                    next.workstations[code] = next.workstations[prev]!;
                    delete next.workstations[prev];
                  }
                  if (next.layout.workstations[prev] && !next.layout.workstations[code]) {
                    next.layout.workstations[code] = next.layout.workstations[prev]!;
                    delete next.layout.workstations[prev];
                  }
                  onChange(next);
                  onSelect({ kind: 'shop-node', workstationCode: code });
                }}
              />
            </label>
            <p className="text-xs text-[var(--color-muted)]">
              Machines: {document.layout.workstations[selected.workstationCode]?.machines.length ?? 0}
            </p>
            <Button onClick={() => onOpenWorkstation(selected.workstationCode)}>Open workstation editor</Button>
            <Button
              variant="danger"
              onClick={() => {
                const next = cloneDocument(document);
                next.layout.shopfloor.nodes = next.layout.shopfloor.nodes.filter(
                  (node) => node.workstationCode !== selected.workstationCode,
                );
                onChange(next);
                onSelect({ kind: 'none' });
              }}
            >
              Remove from shopfloor
            </Button>
          </>
        ) : (
          <p className="text-sm text-[var(--color-muted)]">Drag workstations on the plant layout. Double-click to open the workstation editor.</p>
        )}
      </aside>
    </div>
  );
}
