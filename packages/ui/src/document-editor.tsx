import { useEffect, useRef, type ReactNode } from 'react';
import { cn } from './cn.js';
import { DocumentActionButton } from './document-action-button.js';
import { PageHeader } from './page-header.js';
import { StatusBadge } from './status-badge.js';

export function DocumentEditorLayout({
  open,
  description,
  title,
  titlePrefix,
  summary,
  back,
  ariaLabel,
  status,
  actions,
  className,
  children,
  onClose,
}: {
  open: boolean;
  description?: ReactNode;
  title: ReactNode;
  titlePrefix?: ReactNode;
  summary?: ReactNode;
  back?: ReactNode;
  ariaLabel?: string;
  status?: string | null;
  actions?: ReactNode;
  className?: string;
  children: ReactNode;
  onClose: () => void;
}) {
  const overlayRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') {
        return;
      }
      const overlays = document.querySelectorAll('.ibilz-doc-overlay');
      if (overlays[overlays.length - 1] !== overlayRef.current) {
        return;
      }
      onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) {
    return null;
  }

  return (
    <div
      ref={overlayRef}
      className="ibilz-doc-overlay"
      aria-label={ariaLabel ?? (typeof title === 'string' ? title : undefined)}
    >
      <div className={cn('ibilz-doc-overlay-inner ibilz-page', className)}>
        <PageHeader
          title={title}
          description={description}
          titlePrefix={titlePrefix}
          summary={summary}
          back={back}
          badge={status ? <StatusBadge status={status} size="document" /> : undefined}
          actions={
            <>
              <DocumentActionButton action="back" onClick={onClose}>
                Back
              </DocumentActionButton>
              {actions}
            </>
          }
        />
        <div className="ibilz-doc-body">{children}</div>
      </div>
    </div>
  );
}
