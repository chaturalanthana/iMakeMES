import * as Popover from '@radix-ui/react-popover';
import { cn } from './cn.js';
import { usePageActionsCompact } from './page-actions.js';

export type ColumnPickerOption = {
  id: string;
  label: string;
  group: string;
  locked?: boolean;
};

export function ColumnPicker({
  options,
  selectedIds,
  onChange,
  onReset,
  canReset = true,
  triggerLabel = 'Columns',
  title = 'Table columns',
  emptyGroups = [],
}: {
  options: ColumnPickerOption[];
  selectedIds: string[];
  onChange: (ids: string[]) => void;
  onReset?: () => void;
  canReset?: boolean;
  triggerLabel?: string;
  title?: string;
  emptyGroups?: Array<{ label: string; empty: string }>;
}) {
  const selected = new Set(selectedIds);
  const groups = groupColumnPickerOptions(options);
  const compact = usePageActionsCompact();

  const toggle = (id: string, locked: boolean | undefined, checked: boolean) => {
    if (locked) return;
    if (checked) {
      onChange(options.filter((option) => selected.has(option.id) || option.id === id).map((option) => option.id));
      return;
    }
    onChange(selectedIds.filter((item) => item !== id));
  };

  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <button
          type="button"
          className={compact ? 'ibilz-page-action' : 'ibilz-btn ibilz-btn--secondary'}
          aria-label={triggerLabel}
        >
          <ColumnsIcon />
          {compact ? null : triggerLabel}
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="end"
          side="bottom"
          sideOffset={6}
          collisionPadding={16}
          className="z-[1300] outline-none"
        >
          <div className="ibilz-column-picker" role="dialog" aria-label={title}>
            <div className="ibilz-column-picker__head">
              <span className="ibilz-column-picker__title">{title}</span>
              {onReset ? (
                <button
                  type="button"
                  className="ibilz-column-picker__reset"
                  disabled={!canReset}
                  onClick={onReset}
                >
                  Reset
                </button>
              ) : null}
            </div>
            <div className="ibilz-column-picker__body">
              {groups.map((group) => (
                <section key={group.label}>
                  <h3 className="ibilz-column-picker__group-label">{group.label}</h3>
                  {group.options.map((option) => {
                    const checked = option.locked || selected.has(option.id);
                    return (
                      <label
                        key={option.id}
                        className={cn('ibilz-column-picker__item', option.locked && 'is-locked')}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={option.locked}
                          onChange={(event) => toggle(option.id, option.locked, event.target.checked)}
                        />
                        <span>{option.label}</span>
                      </label>
                    );
                  })}
                </section>
              ))}
              {emptyGroups
                .filter((group) => !groups.some((item) => item.label === group.label))
                .map((group) => (
                  <section key={group.label}>
                    <h3 className="ibilz-column-picker__group-label">{group.label}</h3>
                    <p className="ibilz-column-picker__empty">{group.empty}</p>
                  </section>
                ))}
            </div>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function groupColumnPickerOptions(options: ColumnPickerOption[]) {
  const groups: Array<{ label: string; empty?: string; options: ColumnPickerOption[] }> = [];
  for (const option of options) {
    const current = groups[groups.length - 1];
    if (current?.label === option.group) {
      current.options.push(option);
      continue;
    }
    groups.push({ label: option.group, options: [option] });
  }
  return groups;
}

function ColumnsIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden>
      <path
        d="M4.5 3.5h11A1.5 1.5 0 0 1 17 5v10a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 3 15V5a1.5 1.5 0 0 1 1.5-1.5Z"
        stroke="currentColor"
        strokeWidth="1.6"
      />
      <path d="M8 3.5v13M12 3.5v13" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  );
}
