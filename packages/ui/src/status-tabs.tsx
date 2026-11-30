export type StatusTabOption = {
  value: string;
  label: string;
};

export function StatusTabs({
  tabs,
  value,
  onChange,
  'aria-label': ariaLabel,
}: {
  tabs: readonly StatusTabOption[];
  value: string;
  onChange: (value: string) => void;
  'aria-label': string;
}) {
  return (
    <div className="ibilz-status-tabs" role="tablist" aria-label={ariaLabel}>
      {tabs.map((tab) => (
        <button
          key={tab.value || 'all'}
          type="button"
          role="tab"
          aria-selected={value === tab.value}
          className={`ibilz-status-tab${value === tab.value ? ' is-active' : ''}`}
          onClick={() => onChange(tab.value)}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}
