import { cloneElement, isValidElement, type ReactElement, type ReactNode } from 'react';
import { Button } from './button.js';
import { Modal } from './modal.js';

export function AdvancedFiltersPopup({
  open,
  onOpenChange,
  trigger,
  children,
  onApply,
  onClear,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  trigger: ReactNode;
  children: ReactNode;
  onApply: () => void;
  onClear?: () => void;
}) {
  const triggerButton = isValidElement(trigger)
    ? cloneElement(trigger as ReactElement<{ onClick?: (event: unknown) => void }>, {
        onClick: (event: unknown) => {
          (trigger.props as { onClick?: (event: unknown) => void }).onClick?.(event);
          onOpenChange(!open);
        },
      })
    : trigger;

  return (
    <>
      {triggerButton}
      <Modal open={open} title="Filters" scrollForm onOpenChange={onOpenChange} className="ibilz-adv-filters">
        <div className="ibilz-modal-form">
          <div className="ibilz-modal-form__scroll">
            <div className="ibilz-adv-filters__grid">{children}</div>
          </div>
          <div className="ibilz-modal-form__foot flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                onClear?.();
              }}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M4 7h16" />
                <path d="M9 7V5h6v2" />
                <path d="M7 7l1 12h8l1-12" />
              </svg>
              Clear
            </Button>
            <Button
              type="button"
              onClick={() => {
                onApply();
                onOpenChange(false);
              }}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="m5 12 5 5L20 7" />
              </svg>
              Apply
            </Button>
          </div>
        </div>
      </Modal>
    </>
  );
}
