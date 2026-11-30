import type { RuleExpr } from '@imake/shared';
import { Button, ChoiceSelect, TextInput } from '@imake/ui';
import { RULE_OPS, defaultRule } from './document.js';

export function RuleBuilder({
  value,
  onChange,
  depth = 0,
}: {
  value: RuleExpr;
  onChange: (next: RuleExpr) => void;
  depth?: number;
}) {
  const args = value.args ?? [];
  return (
    <div className={`rounded-[var(--radius-sm)] border border-[var(--color-line)] p-3 ${depth > 0 ? 'ml-2 mt-2 bg-[var(--color-canvas)]' : 'bg-[var(--color-surface)]'}`}>
      <div className="mb-2 grid gap-2 sm:grid-cols-2">
        <label className="block text-xs font-medium text-[var(--color-muted)]">
          Operator
          <ChoiceSelect
            value={value.op}
            options={RULE_OPS.map((op) => ({ value: op, label: op }))}
            onChange={(op) => onChange({ ...defaultRule(op), ...('field' in value ? { field: value.field } : {}), ...(value.value !== undefined ? { value: value.value } : {}) , op })}
          />
        </label>
        {value.op === 'ref' || value.op === 'choice' ? (
          <label className="block text-xs font-medium text-[var(--color-muted)]">
            Field
            <TextInput value={value.field ?? ''} onChange={(event) => onChange({ ...value, field: event.target.value })} />
          </label>
        ) : null}
        {value.op === 'lit' ? (
          <label className="block text-xs font-medium text-[var(--color-muted)]">
            Value
            <TextInput
              value={value.value == null ? '' : String(value.value)}
              onChange={(event) => {
                const raw = event.target.value;
                onChange({
                  ...value,
                  value: raw === 'true' ? true : raw === 'false' ? false : raw === '' ? null : raw,
                });
              }}
            />
          </label>
        ) : null}
      </div>
      {value.op !== 'lit' && value.op !== 'ref' ? (
        <div className="space-y-2">
          {args.map((arg, index) => (
            <div key={`${value.op}-${index}`}>
              <div className="mb-1 flex items-center justify-between text-xs text-[var(--color-muted)]">
                <span>Argument {index + 1}</span>
                <button
                  type="button"
                  className="text-[var(--color-danger,#b42318)]"
                  onClick={() => onChange({ ...value, args: args.filter((_, i) => i !== index) })}
                >
                  Remove
                </button>
              </div>
              <RuleBuilder
                value={arg}
                depth={depth + 1}
                onChange={(next) => {
                  const copy = [...args];
                  copy[index] = next;
                  onChange({ ...value, args: copy });
                }}
              />
            </div>
          ))}
          <Button variant="secondary" onClick={() => onChange({ ...value, args: [...args, defaultRule('lit')] })}>
            Add argument
          </Button>
        </div>
      ) : null}
    </div>
  );
}
