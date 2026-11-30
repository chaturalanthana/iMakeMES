import type { CSSProperties, ReactNode } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { cn } from './cn.js';
import { preventModalDismiss } from './dialog-outside.js';
import { DialogCloseButton } from './dialog-close.js';

export function Modal({
  open,
  title,
  children,
  onOpenChange,
  className,
  style,
  headerClassName,
  overlayClassName,
  innerClassName,
  actions,
  onOpenAutoFocus,
  scrollForm = false,
}: {
  open: boolean;
  title: string;
  children: ReactNode;
  onOpenChange: (open: boolean) => void;
  className?: string;
  style?: CSSProperties;
  headerClassName?: string;
  overlayClassName?: string;
  innerClassName?: string;
  actions?: ReactNode;
  onOpenAutoFocus?: (event: Event) => void;
  /** Pin the title bar; children should use ibilz-modal-form for a fixed head/foot. */
  scrollForm?: boolean;
}) {
  const header = (
    <div
      className={cn(
        'flex shrink-0 items-center justify-between gap-3',
        scrollForm ? 'ibilz-modal-form__title' : 'mb-5',
        headerClassName,
      )}
    >
      <Dialog.Title className="min-w-0 flex-1 truncate pr-2 text-lg font-bold tracking-tight text-[var(--color-ink)]">
        {title}
      </Dialog.Title>
      <div className="flex shrink-0 items-center gap-1.5">
        {actions}
        <DialogCloseButton />
      </div>
    </div>
  );

  const body = scrollForm ? (
    <>
      {header}
      <div className="ibilz-modal-form__slot">{children}</div>
    </>
  ) : (
    <>
      {header}
      {children}
    </>
  );

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className={cn('fixed inset-0 z-50 bg-black/40', overlayClassName)} />
        <Dialog.Content
          onOpenAutoFocus={onOpenAutoFocus}
          onPointerDownOutside={preventModalDismiss}
          onInteractOutside={preventModalDismiss}
          onFocusOutside={preventModalDismiss}
          onEscapeKeyDown={preventModalDismiss}
          style={style}
          className={cn(
            'ibilz-modal fixed left-1/2 top-1/2 z-50 w-[min(560px,92vw)] -translate-x-1/2 -translate-y-1/2 rounded-[var(--radius-md)] bg-[var(--color-surface)] shadow-[var(--shadow-card)]',
            scrollForm
              ? 'ibilz-modal-form-shell flex max-h-[min(90vh,calc(100dvh-32px))] flex-col overflow-hidden'
              : 'max-h-[90vh] overflow-auto p-7 sm:p-8',
            className,
          )}
        >
          {innerClassName ? (
            <div className={cn(innerClassName, scrollForm && 'flex min-h-0 flex-1 flex-col')}>
              {body}
            </div>
          ) : (
            body
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
