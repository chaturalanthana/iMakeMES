import * as Dialog from '@radix-ui/react-dialog';
import { Button } from './button.js';
import { preventModalDismiss } from './dialog-outside.js';
import { DialogCloseButton } from './dialog-close.js';

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  confirmLoading = false,
  danger = false,
  onConfirm,
  onOpenChange,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  confirmLoading?: boolean;
  danger?: boolean;
  onConfirm: () => void;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[80] bg-black/40" />
        <Dialog.Content
          onPointerDownOutside={preventModalDismiss}
          onInteractOutside={preventModalDismiss}
          onFocusOutside={preventModalDismiss}
          onEscapeKeyDown={preventModalDismiss}
          className="fixed left-1/2 top-1/2 z-[80] w-[min(420px,92vw)] -translate-x-1/2 -translate-y-1/2 rounded-[var(--radius-md)] bg-[var(--color-surface)] p-6 shadow-[var(--shadow-card)]"
        >
          <div className="flex items-start justify-between gap-3">
            <Dialog.Title className="pr-2 text-lg font-bold tracking-tight text-[var(--color-ink)]">
              {title}
            </Dialog.Title>
            <DialogCloseButton />
          </div>
          <Dialog.Description className="mt-2 text-sm leading-relaxed text-[var(--color-muted)]">
            {description}
          </Dialog.Description>
          <div className="mt-6 flex justify-end gap-2">
            <Dialog.Close asChild>
              <Button variant="secondary">Cancel</Button>
            </Dialog.Close>
            <Button
              variant={danger ? 'danger' : 'primary'}
              loading={confirmLoading}
              onClick={onConfirm}
            >
              {confirmLabel}
            </Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
