import type { ReactNode } from 'react';
import { PageActionsSlot } from './page-actions.js';

export function PageHeader({
  title,
  badge,
  leading,
  titlePrefix,
  summary,
  actions,
  back,
}: {
  title: ReactNode;
  description?: ReactNode;
  badge?: ReactNode;
  leading?: ReactNode;
  titlePrefix?: ReactNode;
  summary?: ReactNode;
  actions?: ReactNode;
  back?: ReactNode;
}) {
  const titleRow = (
    <h1 className="flex flex-wrap items-center gap-2 text-[1.75rem] font-semibold leading-tight tracking-tight">
      {title}
      {badge}
    </h1>
  );
  const hasAside = Boolean(summary || leading || actions);

  return (
    <header
      className={`ibilz-page-header flex flex-wrap items-end justify-between gap-3 ${hasAside ? 'mb-5' : 'mb-3'}`}
    >
      <div className="min-w-0 flex-1">
        {back}
        {titlePrefix ? (
          <div className="ibilz-page-header__identity">
            {titlePrefix}
            <div className="ibilz-page-header__identity-copy min-w-0">{titleRow}</div>
          </div>
        ) : (
          titleRow
        )}
      </div>
      {hasAside ? (
        <div className="ibilz-page-header__aside">
          {summary ? <div className="ibilz-page-header__summary">{summary}</div> : null}
          <div className="ibilz-page-header__actions">
            <PageActionsSlot>
              {leading}
              {actions}
            </PageActionsSlot>
          </div>
        </div>
      ) : null}
    </header>
  );
}
