import type { ReactNode } from 'react';

export function PageLayout({
  title,
  back,
  actions,
  badge,
  children,
  panel = true,
  showHero = true,
}: {
  title: string;
  description?: string;
  back?: ReactNode;
  actions?: ReactNode;
  badge?: ReactNode;
  children: ReactNode;
  panel?: boolean;
  showHero?: boolean;
}) {
  return (
    <div className="ibilz-page-layout">
      {showHero ? (
        <section className="ibilz-page-layout__hero">
          <div className="ibilz-page-layout__content">
            {back}
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="min-w-0">
                <h1 className="flex flex-wrap items-center gap-2 text-[1.75rem] font-bold leading-tight tracking-tight text-[var(--color-ink)] sm:text-[2rem]">
                  {title}
                  {badge}
                </h1>
              </div>
              {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
            </div>
          </div>
        </section>
      ) : null}
      <div className="ibilz-page-layout__body">
        <div className="ibilz-page-layout__content">{panel ? <section className="ibilz-page-layout__panel">{children}</section> : children}</div>
      </div>
    </div>
  );
}
