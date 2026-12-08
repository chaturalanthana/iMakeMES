import type { StudioDocument } from '@imake/shared';
import { Button, ChoiceSelect, Switch, TextInput } from '@imake/ui';
import { cloneDocument, type ProductGroupOption } from './document.js';

export function OverridesPanel({
  document,
  products,
  productId,
  onSelectProduct,
  onChange,
}: {
  document: StudioDocument;
  products: ProductGroupOption['products'];
  productId: string;
  onSelectProduct: (id: string) => void;
  onChange: (document: StudioDocument) => void;
}) {
  const selected = productId || products[0]?.id || '';
  const override = selected ? document.overrides[selected] : undefined;

  function ensureOverride() {
    if (!selected) return null;
    const next = cloneDocument(document);
    next.overrides[selected] ??= { workstations: {} };
    next.overrides[selected]!.workstations ??= {};
    return next;
  }

  if (products.length === 0) {
    return (
      <div className="rounded-[var(--radius-sm)] border border-[var(--color-line)] bg-[var(--color-surface)] p-6 text-sm text-[var(--color-muted)]">
        This product family has no member products. Add products to the family before defining quantity or tolerance overrides.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <label className="text-sm font-medium">
          Product
          <div className="mt-1 min-w-[240px]">
            <ChoiceSelect
              value={selected}
              options={products.map((product) => ({ value: product.id, label: `${product.code} — ${product.name}` }))}
              onChange={onSelectProduct}
            />
          </div>
        </label>
        <p className="text-sm text-[var(--color-muted)]">
          Overrides may only change quantities, enabled flags, and tolerances — not structure.
        </p>
      </div>

      {Object.entries(document.workstations).map(([code, workstation]) => {
        const patch = override?.workstations?.[code];
        return (
          <section key={code} className="rounded-[var(--radius-sm)] border border-[var(--color-line)] bg-[var(--color-surface)] p-4">
            <h3 className="mb-3 text-sm font-semibold">{code}</h3>
            <div className="grid gap-4 lg:grid-cols-2">
              <div>
                <p className="mb-2 text-xs font-medium text-[var(--color-muted)]">Input overrides</p>
                {workstation.inputs.map((line) => {
                  const linePatch = patch?.inputs?.[line.materialCode];
                  return (
                    <div key={line.materialCode} className="mb-2 grid grid-cols-[1fr_100px_80px] items-center gap-2">
                      <span className="text-sm">{line.materialCode}</span>
                      <TextInput
                        value={linePatch?.qty ?? ''}
                        placeholder={line.qty}
                        onChange={(event) => {
                          const next = ensureOverride();
                          if (!next || !selected) return;
                          const ws = (next.overrides[selected]!.workstations![code] ??= {});
                          ws.inputs ??= {};
                          ws.inputs[line.materialCode] = {
                            ...ws.inputs[line.materialCode],
                            qty: event.target.value || undefined,
                          };
                          onChange(next);
                        }}
                      />
                      <Switch
                        checked={linePatch?.enabled ?? line.enabled !== false}
                        onCheckedChange={(checked) => {
                          const next = ensureOverride();
                          if (!next || !selected) return;
                          const ws = (next.overrides[selected]!.workstations![code] ??= {});
                          ws.inputs ??= {};
                          ws.inputs[line.materialCode] = {
                            ...ws.inputs[line.materialCode],
                            enabled: checked,
                          };
                          onChange(next);
                        }}
                      />
                    </div>
                  );
                })}
              </div>
              <div>
                <p className="mb-2 text-xs font-medium text-[var(--color-muted)]">Output overrides</p>
                {workstation.outputs.map((line) => {
                  const linePatch = patch?.outputs?.[line.materialCode];
                  return (
                    <div key={line.materialCode} className="mb-2 grid grid-cols-[1fr_100px_80px] items-center gap-2">
                      <span className="text-sm">{line.materialCode}</span>
                      <TextInput
                        value={linePatch?.qty ?? ''}
                        placeholder={line.qty}
                        onChange={(event) => {
                          const next = ensureOverride();
                          if (!next || !selected) return;
                          const ws = (next.overrides[selected]!.workstations![code] ??= {});
                          ws.outputs ??= {};
                          ws.outputs[line.materialCode] = {
                            ...ws.outputs[line.materialCode],
                            qty: event.target.value || undefined,
                          };
                          onChange(next);
                        }}
                      />
                      <Switch
                        checked={linePatch?.enabled ?? line.enabled !== false}
                        onCheckedChange={(checked) => {
                          const next = ensureOverride();
                          if (!next || !selected) return;
                          const ws = (next.overrides[selected]!.workstations![code] ??= {});
                          ws.outputs ??= {};
                          ws.outputs[line.materialCode] = {
                            ...ws.outputs[line.materialCode],
                            enabled: checked,
                          };
                          onChange(next);
                        }}
                      />
                    </div>
                  );
                })}
              </div>
            </div>
            <div className="mt-3">
              <p className="mb-2 text-xs font-medium text-[var(--color-muted)]">Field tolerances</p>
              {workstation.form.fields
                .filter((field) => field.type === 'decimal' || field.type === 'numeric')
                .map((field) => {
                  const tol = patch?.tolerances?.[field.key];
                  return (
                    <div key={field.id} className="mb-2 grid grid-cols-[1fr_100px_100px] gap-2">
                      <span className="text-sm">{field.label}</span>
                      <TextInput
                        placeholder="min"
                        value={tol?.min ?? ''}
                        onChange={(event) => {
                          const next = ensureOverride();
                          if (!next || !selected) return;
                          const ws = (next.overrides[selected]!.workstations![code] ??= {});
                          ws.tolerances ??= {};
                          ws.tolerances[field.key] = { ...ws.tolerances[field.key], min: event.target.value || undefined };
                          onChange(next);
                        }}
                      />
                      <TextInput
                        placeholder="max"
                        value={tol?.max ?? ''}
                        onChange={(event) => {
                          const next = ensureOverride();
                          if (!next || !selected) return;
                          const ws = (next.overrides[selected]!.workstations![code] ??= {});
                          ws.tolerances ??= {};
                          ws.tolerances[field.key] = { ...ws.tolerances[field.key], max: event.target.value || undefined };
                          onChange(next);
                        }}
                      />
                    </div>
                  );
                })}
            </div>
            {patch ? (
              <Button
                className="mt-2"
                variant="ghost"
                onClick={() => {
                  const next = cloneDocument(document);
                  if (!selected) return;
                  delete next.overrides[selected]?.workstations?.[code];
                  onChange(next);
                }}
              >
                Clear workstation overrides
              </Button>
            ) : null}
          </section>
        );
      })}
    </div>
  );
}
