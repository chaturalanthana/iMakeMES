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
import { Button, ChoiceSelect, Switch, TextInput } from '@imake/ui';
import { BUTTON_ACTIONS, cloneDocument, defaultRule, emptyWorkstation, type Selection } from './document.js';
import { FormBuilder } from './form-builder.js';
import { RuleBuilder } from './rule-builder.js';

export function WorkstationEditor({
  document,
  workstationCode,
  selection,
  onSelectWorkstation,
  onSelect,
  onChange,
}: {
  document: StudioDocument;
  workstationCode: string | null;
  selection: Selection;
  onSelectWorkstation: (code: string) => void;
  onSelect: (selection: Selection) => void;
  onChange: (document: StudioDocument) => void;
}) {
  const codes = Object.keys(document.workstations).sort();
  const code = workstationCode && document.workstations[workstationCode] ? workstationCode : codes[0] ?? null;
  const workstation = code ? document.workstations[code] : null;
  const layout = code ? document.layout.workstations[code] ?? { machines: [] } : { machines: [] };
  const selectedMachine =
    selection.kind === 'machine' && selection.workstationCode === code ? selection.machineCode : null;
  const selectedButtonId =
    selection.kind === 'button' && selection.workstationCode === code ? selection.buttonId : null;
  const selectedFieldId =
    selection.kind === 'field' && selection.workstationCode === code ? selection.fieldId : null;
  const selectedButton = workstation?.buttons.find((button) => button.id === selectedButtonId) ?? null;

  const machineNodes: Node[] = useMemo(
    () =>
      layout.machines.map((machine) => ({
        id: machine.machineCode,
        position: { x: machine.x, y: machine.y },
        data: { label: machine.machineCode },
        selected: machine.machineCode === selectedMachine,
        style: {
          borderRadius: 8,
          border: '2px solid #334155',
          padding: 10,
          background: '#fff',
          minWidth: 110,
        },
      })),
    [layout.machines, selectedMachine],
  );

  if (!code || !workstation) {
    return (
      <div className="rounded-[var(--radius-sm)] border border-[var(--color-line)] bg-[var(--color-surface)] p-6 text-sm text-[var(--color-muted)]">
        Add a workstation from the shopfloor or flow view first.
      </div>
    );
  }

  const activeCode = code;

  const onMachinesChange: OnNodesChange = (changes) => {
    const nextNodes = applyNodeChanges(changes, machineNodes);
    const next = cloneDocument(document);
    const target = next.layout.workstations[activeCode] ?? { machines: [] };
    target.machines = target.machines.map((machine) => {
      const pos = nextNodes.find((item) => item.id === machine.machineCode)?.position;
      return pos ? { ...machine, x: pos.x, y: pos.y } : machine;
    });
    next.layout.workstations[activeCode] = target;
    onChange(next);
  };

  function patchWorkstation(mutator: (ws: NonNullable<typeof workstation>) => void) {
    const next = cloneDocument(document);
    const ws = next.workstations[activeCode];
    if (!ws) return;
    mutator(ws);
    onChange(next);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <ChoiceSelect
          value={code}
          options={codes.map((item) => ({ value: item, label: item }))}
          onChange={onSelectWorkstation}
        />
        <Button
          variant="secondary"
          onClick={() => {
            const nextCode = `WS${codes.length + 1}`;
            const next = cloneDocument(document);
            next.workstations[nextCode] = emptyWorkstation();
            next.layout.workstations[nextCode] = { machines: [] };
            next.layout.shopfloor.nodes.push({ workstationCode: nextCode, x: 40 + codes.length * 180, y: 80 });
            onChange(next);
            onSelectWorkstation(nextCode);
          }}
        >
          New workstation
        </Button>
      </div>

      <section className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_280px]">
        <div className="relative h-[280px] overflow-hidden rounded-[var(--radius-sm)] border border-[var(--color-line)] bg-[var(--color-surface)]">
          <div className="absolute left-3 top-3 z-10">
            <Button
              variant="secondary"
              onClick={() => {
                const machineCode = `${code}-${String(layout.machines.length + 1).padStart(2, '0')}`;
                const next = cloneDocument(document);
                const target = next.layout.workstations[code] ?? { machines: [] };
                target.machines.push({
                  machineCode,
                  x: 24 + layout.machines.length * 120,
                  y: 24,
                  capabilities: [],
                });
                next.layout.workstations[code] = target;
                onChange(next);
                onSelect({ kind: 'machine', workstationCode: code, machineCode });
              }}
            >
              Add machine
            </Button>
          </div>
          <ReactFlow
            nodes={machineNodes}
            edges={[]}
            onNodesChange={onMachinesChange}
            onNodeClick={(_, node) => onSelect({ kind: 'machine', workstationCode: code, machineCode: node.id })}
            fitView
            onlyRenderVisibleElements
          >
            <Background />
            <Controls />
          </ReactFlow>
        </div>
        <aside className="rounded-[var(--radius-sm)] border border-[var(--color-line)] bg-[var(--color-surface)] p-4 text-sm">
          {selectedMachine ? (
            <>
              <h3 className="mb-2 font-semibold">Machine {selectedMachine}</h3>
              <label className="mb-2 block text-xs font-medium text-[var(--color-muted)]">
                Capabilities (comma separated)
                <TextInput
                  value={(layout.machines.find((m) => m.machineCode === selectedMachine)?.capabilities ?? []).join(', ')}
                  onChange={(event) => {
                    const next = cloneDocument(document);
                    const machine = next.layout.workstations[code]?.machines.find((item) => item.machineCode === selectedMachine);
                    if (machine) {
                      machine.capabilities = event.target.value
                        .split(',')
                        .map((item) => item.trim())
                        .filter(Boolean);
                    }
                    onChange(next);
                  }}
                />
              </label>
              <label className="mb-3 block text-xs font-medium text-[var(--color-muted)]">
                Setup minutes
                <TextInput
                  value={String(layout.machines.find((m) => m.machineCode === selectedMachine)?.setupMinutes ?? '')}
                  onChange={(event) => {
                    const next = cloneDocument(document);
                    const machine = next.layout.workstations[code]?.machines.find((item) => item.machineCode === selectedMachine);
                    if (machine) machine.setupMinutes = event.target.value ? Number(event.target.value) : undefined;
                    onChange(next);
                  }}
                />
              </label>
              <Button
                variant="danger"
                onClick={() => {
                  const next = cloneDocument(document);
                  const target = next.layout.workstations[code];
                  if (target) target.machines = target.machines.filter((item) => item.machineCode !== selectedMachine);
                  onChange(next);
                  onSelect({ kind: 'none' });
                }}
              >
                Remove machine
              </Button>
            </>
          ) : (
            <p className="text-[var(--color-muted)]">Select a machine tile to edit capabilities and setup time.</p>
          )}
        </aside>
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <MaterialLines
          title="Inputs"
          lines={workstation.inputs}
          onChange={(inputs) => patchWorkstation((ws) => { ws.inputs = inputs; })}
        />
        <MaterialLines
          title="Outputs"
          lines={workstation.outputs}
          onChange={(outputs) => patchWorkstation((ws) => { ws.outputs = outputs; })}
        />
      </section>

      <section className="rounded-[var(--radius-sm)] border border-[var(--color-line)] bg-[var(--color-surface)] p-4">
        <h3 className="mb-3 text-sm font-semibold">Operator form</h3>
        <FormBuilder
          fields={workstation.form.fields}
          selectedFieldId={selectedFieldId}
          onSelectField={(fieldId) =>
            fieldId ? onSelect({ kind: 'field', workstationCode: code, fieldId }) : onSelect({ kind: 'none' })
          }
          onChange={(fields) => patchWorkstation((ws) => { ws.form.fields = fields; })}
        />
      </section>

      <section className="grid gap-4 xl:grid-cols-[240px_minmax(0,1fr)]">
        <div className="rounded-[var(--radius-sm)] border border-[var(--color-line)] bg-[var(--color-surface)] p-3">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-sm font-semibold">Buttons</h3>
            <Button
              variant="secondary"
              onClick={() => {
                const id = `btn_${workstation.buttons.length + 1}`;
                patchWorkstation((ws) => {
                  ws.buttons.push({ id, action: 'produce', label: 'Produce', rules: [] });
                });
                onSelect({ kind: 'button', workstationCode: code, buttonId: id });
              }}
            >
              Add
            </Button>
          </div>
          <ul className="space-y-1">
            {workstation.buttons.map((button) => (
              <li key={button.id}>
                <button
                  type="button"
                  className={`w-full rounded-[var(--radius-sm)] px-3 py-2 text-left text-sm ${selectedButtonId === button.id ? 'bg-[var(--color-brand)]/10' : 'hover:bg-[var(--color-canvas)]'}`}
                  onClick={() => onSelect({ kind: 'button', workstationCode: code, buttonId: button.id })}
                >
                  {button.label}
                  <span className="ml-2 text-xs text-[var(--color-muted)]">{button.action}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
        <div className="rounded-[var(--radius-sm)] border border-[var(--color-line)] bg-[var(--color-surface)] p-4">
          {selectedButton ? (
            <div className="space-y-3">
              <label className="block text-xs font-medium text-[var(--color-muted)]">
                Label
                <TextInput
                  value={selectedButton.label}
                  onChange={(event) =>
                    patchWorkstation((ws) => {
                      const button = ws.buttons.find((item) => item.id === selectedButton.id);
                      if (button) button.label = event.target.value;
                    })
                  }
                />
              </label>
              <label className="block text-xs font-medium text-[var(--color-muted)]">
                Action
                <ChoiceSelect
                  value={selectedButton.action}
                  options={BUTTON_ACTIONS.map((action) => ({ value: action, label: action }))}
                  onChange={(action) =>
                    patchWorkstation((ws) => {
                      const button = ws.buttons.find((item) => item.id === selectedButton.id);
                      if (button) button.action = action as typeof button.action;
                    })
                  }
                />
              </label>
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <p className="text-xs font-medium text-[var(--color-muted)]">Rules</p>
                  <Button
                    variant="secondary"
                    onClick={() =>
                      patchWorkstation((ws) => {
                        const button = ws.buttons.find((item) => item.id === selectedButton.id);
                        if (!button) return;
                        button.rules.push({
                          id: `rule_${button.rules.length + 1}`,
                          message: 'Validation failed',
                          expr: defaultRule('le'),
                        });
                      })
                    }
                  >
                    Add rule
                  </Button>
                </div>
                <div className="space-y-3">
                  {selectedButton.rules.map((rule, index) => (
                    <div key={rule.id} className="rounded-[var(--radius-sm)] border border-[var(--color-line)] p-3">
                      <label className="mb-2 block text-xs font-medium text-[var(--color-muted)]">
                        Message
                        <TextInput
                          value={rule.message}
                          onChange={(event) =>
                            patchWorkstation((ws) => {
                              const button = ws.buttons.find((item) => item.id === selectedButton.id);
                              if (button?.rules[index]) button.rules[index]!.message = event.target.value;
                            })
                          }
                        />
                      </label>
                      <RuleBuilder
                        value={rule.expr}
                        onChange={(expr) =>
                          patchWorkstation((ws) => {
                            const button = ws.buttons.find((item) => item.id === selectedButton.id);
                            if (button?.rules[index]) button.rules[index]!.expr = expr;
                          })
                        }
                      />
                      <Button
                        className="mt-2"
                        variant="ghost"
                        onClick={() =>
                          patchWorkstation((ws) => {
                            const button = ws.buttons.find((item) => item.id === selectedButton.id);
                            if (button) button.rules = button.rules.filter((_, i) => i !== index);
                          })
                        }
                      >
                        Remove rule
                      </Button>
                    </div>
                  ))}
                </div>
              </div>
              <Button
                variant="danger"
                onClick={() => {
                  patchWorkstation((ws) => {
                    ws.buttons = ws.buttons.filter((item) => item.id !== selectedButton.id);
                  });
                  onSelect({ kind: 'none' });
                }}
              >
                Delete button
              </Button>
            </div>
          ) : (
            <p className="text-sm text-[var(--color-muted)]">Select a button to edit its action and validation rules.</p>
          )}
        </div>
      </section>

      <section className="rounded-[var(--radius-sm)] border border-[var(--color-line)] bg-[var(--color-surface)] p-4">
        <h3 className="mb-3 text-sm font-semibold">Instructions & QC</h3>
        <label className="mb-3 block text-xs font-medium text-[var(--color-muted)]">
          Instructions
          <textarea
            className="mt-1 min-h-24 w-full rounded-[var(--radius-sm)] border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2 text-sm"
            value={workstation.instructions ?? ''}
            onChange={(event) => patchWorkstation((ws) => { ws.instructions = event.target.value || undefined; })}
          />
        </label>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="flex items-center gap-2 text-sm">
            <Switch
              checked={Boolean(workstation.qc)}
              onCheckedChange={(checked) =>
                patchWorkstation((ws) => {
                  ws.qc = checked ? { holdOnFail: true, grades: ['A', 'B', 'C', 'Reject'] } : undefined;
                })
              }
            />
            Enable QC
          </label>
          {workstation.qc ? (
            <>
              <label className="block text-xs font-medium text-[var(--color-muted)]">
                Sampling %
                <TextInput
                  value={workstation.qc.samplingPercent ?? ''}
                  onChange={(event) =>
                    patchWorkstation((ws) => {
                      if (ws.qc) ws.qc.samplingPercent = event.target.value || undefined;
                    })
                  }
                />
              </label>
              <label className="flex items-center gap-2 text-sm">
                <Switch
                  checked={workstation.qc.holdOnFail !== false}
                  onCheckedChange={(checked) =>
                    patchWorkstation((ws) => {
                      if (ws.qc) ws.qc.holdOnFail = checked;
                    })
                  }
                />
                Hold on fail
              </label>
              <label className="block text-xs font-medium text-[var(--color-muted)] sm:col-span-3">
                Grades (comma separated)
                <TextInput
                  value={(workstation.qc.grades ?? []).join(', ')}
                  onChange={(event) =>
                    patchWorkstation((ws) => {
                      if (ws.qc) {
                        ws.qc.grades = event.target.value
                          .split(',')
                          .map((item) => item.trim())
                          .filter(Boolean);
                      }
                    })
                  }
                />
              </label>
            </>
          ) : null}
        </div>
      </section>
    </div>
  );
}

function MaterialLines({
  title,
  lines,
  onChange,
}: {
  title: string;
  lines: StudioDocument['workstations'][string]['inputs'];
  onChange: (lines: StudioDocument['workstations'][string]['inputs']) => void;
}) {
  return (
    <div className="rounded-[var(--radius-sm)] border border-[var(--color-line)] bg-[var(--color-surface)] p-4">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-sm font-semibold">{title}</h3>
        <Button
          variant="secondary"
          onClick={() =>
            onChange([
              ...lines,
              { materialCode: 'MAT', qty: '1', uom: 'KG', locationCode: 'LOC', enabled: true },
            ])
          }
        >
          Add
        </Button>
      </div>
      <div className="space-y-2">
        {lines.map((line, index) => (
          <div key={`${line.materialCode}-${index}`} className="grid grid-cols-[1.2fr_0.7fr_0.6fr_1fr_auto_auto] items-center gap-2">
            <TextInput
              value={line.materialCode}
              onChange={(event) => {
                const next = [...lines];
                next[index] = { ...line, materialCode: event.target.value };
                onChange(next);
              }}
            />
            <TextInput
              value={line.qty}
              onChange={(event) => {
                const next = [...lines];
                next[index] = { ...line, qty: event.target.value };
                onChange(next);
              }}
            />
            <TextInput
              value={line.uom}
              onChange={(event) => {
                const next = [...lines];
                next[index] = { ...line, uom: event.target.value };
                onChange(next);
              }}
            />
            <TextInput
              value={line.locationCode}
              onChange={(event) => {
                const next = [...lines];
                next[index] = { ...line, locationCode: event.target.value };
                onChange(next);
              }}
            />
            <Switch
              checked={line.enabled !== false}
              onCheckedChange={(checked) => {
                const next = [...lines];
                next[index] = { ...line, enabled: checked };
                onChange(next);
              }}
            />
            <Button variant="ghost" onClick={() => onChange(lines.filter((_, i) => i !== index))}>
              ×
            </Button>
          </div>
        ))}
        {lines.length === 0 ? <p className="text-sm text-[var(--color-muted)]">No lines.</p> : null}
      </div>
    </div>
  );
}
