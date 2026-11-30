import { Fragment, useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { cn } from './cn.js';
import { Button } from './button.js';
import { Modal } from './modal.js';

const SUPPORT_PHONE_DISPLAY = '+94 77 123 4567';
const SUPPORT_PHONE_TEL = '+94771234567';
const SUPPORT_MESSAGE =
  'Need help with iMake MES? Support can help with shopfloor setup, devices, and production questions.';

export type NavItem = {
  to: string;
  label: string;
  permission?: string;
  /** Show the item when the user has any of these permissions. */
  permissions?: string[];
  icon?: ReactNode;
  matchPrefixes?: string[];
};

export type NavGroup = {
  label: string;
  items: NavItem[];
  showLabel?: boolean;
};

export type NavModule = {
  id: string;
  label: string;
  icon: ReactNode;
  permission?: string;
  groups: NavGroup[];
  showSubnavGroups?: boolean;
  /** When true, hide the horizontal subnav even if the module has items (e.g. Dashboard). */
  hideSubnav?: boolean;
  /** When true, always show the horizontal subnav even for a single item. */
  forceSubnav?: boolean;
};

/** @deprecated Prefer NavModule. Kept for existing imports. */
export type NavSection = NavModule & { collapsible?: boolean; items?: NavItem[] };

function formatClock(now: Date) {
  return new Intl.DateTimeFormat(undefined, {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(now);
}

function initials(name?: string, email?: string) {
  const source = name?.trim() || email?.trim() || 'U';
  const parts = source.split(/[\s@._-]+/).filter(Boolean);
  const letters = (parts[0]?.[0] ?? 'U') + (parts[1]?.[0] ?? '');
  return letters.toUpperCase();
}

function pathMatches(currentPath: string, to: string) {
  return currentPath === to || (to !== '/' && currentPath.startsWith(`${to}/`));
}

function navItemMatchLength(currentPath: string, item: NavItem) {
  const candidates = item.matchPrefixes?.length ? item.matchPrefixes : [item.to];
  const matching = candidates.filter((path) => pathMatches(currentPath, path));
  if (matching.length === 0) {
    return 0;
  }
  return Math.max(...matching.map((path) => path.length));
}

function isNavItemActive(currentPath: string, item: NavItem, moduleItems: NavItem[]) {
  const activeItems = moduleItems.filter((entry) => navItemMatchLength(currentPath, entry) > 0);
  if (!activeItems.some((entry) => entry.to === item.to)) {
    return false;
  }
  const bestLength = Math.max(...activeItems.map((entry) => navItemMatchLength(currentPath, entry)));
  return navItemMatchLength(currentPath, item) === bestLength;
}

function moduleContainsPath(module: NavModule, currentPath: string) {
  return module.groups.some((group) =>
    group.items.some((item) => navItemMatchLength(currentPath, item) > 0),
  );
}

function matchingModules(modules: NavModule[], currentPath: string) {
  return modules.filter((module) => moduleContainsPath(module, currentPath));
}

function defaultModuleIdForPath(modules: NavModule[], currentPath: string) {
  const matching = matchingModules(modules, currentPath);
  if (matching.length === 0) {
    return modules[0]?.id ?? null;
  }
  if (matching.length === 1) {
    return matching[0]?.id ?? null;
  }
  if (currentPath.startsWith('/finance/')) {
    return matching.find((module) => module.id === 'finance')?.id ?? matching.at(-1)?.id ?? null;
  }
  return matching.find((module) => module.id === 'reports')?.id ?? matching.at(-1)?.id ?? null;
}

function moduleDefaultRoute(module: NavModule) {
  return module.groups[0]?.items[0]?.to;
}

function isPlainLeftClick(event: MouseEvent<HTMLAnchorElement>) {
  return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
}

function shouldShowSubnavGroupLabel(module: NavModule, group: NavGroup) {
  if (!module.showSubnavGroups || group.showLabel === false) {
    return false;
  }
  return group.showLabel === true;
}

function HeaderClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  return (
    <p className="ibilz-app-header__clock text-sm text-[var(--color-muted)] tabular-nums">
      {formatClock(now)}
    </p>
  );
}

function ChevronRight() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden className="h-4 w-4">
      <path d="m9 6 6 6-6 6" />
    </svg>
  );
}

function SupportHeadsetIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="ibilz-support-modal__hero-svg"
      aria-hidden
    >
      <path d="M4 14v-2a8 8 0 0 1 16 0v2" />
      <path d="M4 14a2 2 0 0 0 2 2h1v-4H6a2 2 0 0 0-2 2Z" />
      <path d="M20 14a2 2 0 0 1-2 2h-1v-4h1a2 2 0 0 1 2 2Z" />
      <path d="M15 18a3 3 0 0 1-6 0" />
    </svg>
  );
}

function SupportPhoneIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-8 w-8"
      aria-hidden
    >
      <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.12.9.33 1.77.62 2.6a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.48-1.19a2 2 0 0 1 2.11-.45c.83.29 1.7.5 2.6.62A2 2 0 0 1 22 16.92Z" />
    </svg>
  );
}

function SupportChatIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-8 w-8"
      aria-hidden
    >
      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
    </svg>
  );
}

export function AppShell({
  title,
  tenantName,
  userName,
  userEmail,
  userRole,
  modules,
  can,
  children,
  onNavigate,
  currentPath,
  onLogout,
  sidebarActions,
}: {
  title: string;
  tenantName?: string;
  userName?: string;
  userEmail?: string;
  userRole?: string;
  modules: NavModule[];
  can: (permission: string) => boolean;
  children: ReactNode;
  onNavigate: (to: string) => void;
  currentPath: string;
  onLogout: () => void;
  sidebarActions?: ReactNode;
}) {
  const visibleModules = useMemo(
    () =>
      modules
        .map((module) => ({
          ...module,
          groups: module.groups
            .map((group) => ({
              ...group,
              items: group.items.filter((item) => {
                if (item.permissions?.length) return item.permissions.some((permission) => can(permission));
                return !item.permission || can(item.permission);
              }),
            }))
            .filter((group) => group.items.length > 0),
        }))
        .filter((module) => module.groups.length > 0),
    [modules, can],
  );

  const [mobileOpen, setMobileOpen] = useState(false);
  const [supportOpen, setSupportOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    document.body.classList.toggle('is-nav-open', mobileOpen);
    return () => document.body.classList.remove('is-nav-open');
  }, [mobileOpen]);

  useEffect(() => {
    setSelectedId((current) => {
      const matching = matchingModules(visibleModules, currentPath);
      if (matching.length === 0) {
        return visibleModules[0]?.id ?? null;
      }
      if (current && matching.some((module) => module.id === current)) {
        return current;
      }
      return defaultModuleIdForPath(visibleModules, currentPath);
    });
  }, [visibleModules, currentPath]);

  const selectedModule =
    visibleModules.find((module) => module.id === selectedId) ?? visibleModules[0] ?? null;

  const selectedModuleItems = useMemo(
    () => selectedModule?.groups.flatMap((group) => group.items) ?? [],
    [selectedModule],
  );

  const subnavItemCount =
    selectedModule?.groups.reduce((count, group) => count + group.items.length, 0) ?? 0;
  const showSubnav =
    Boolean(selectedModule) &&
    !selectedModule?.hideSubnav &&
    (subnavItemCount > 1 || Boolean(selectedModule?.forceSubnav));
  const subnavRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const active = subnavRef.current?.querySelector<HTMLElement>('.ibilz-subnav-item.is-active');
    active?.scrollIntoView({ inline: 'nearest', block: 'nearest' });
  }, [currentPath, selectedModule]);

  const go = (to: string) => {
    onNavigate(to);
    setMobileOpen(false);
  };

  const selectModule = (module: NavModule) => {
    setSelectedId(module.id);
    if (!moduleContainsPath(module, currentPath)) {
      const next = moduleDefaultRoute(module);
      if (next) go(next);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--color-bg)] text-[var(--color-ink)]">
      {mobileOpen ? (
        <button
          type="button"
          aria-label="Close navigation"
          className="ibilz-nav-backdrop fixed inset-0 z-30 bg-black/30"
          onClick={() => setMobileOpen(false)}
        />
      ) : null}

      <aside className={cn('ibilz-sidebar', mobileOpen && 'is-open')} aria-label="Main navigation">
        <div className="ibilz-sidebar-brand">
          <span className="ibilz-sidebar-logo" aria-label={title}>
            <span className="ibilz-sidebar-logo-i">i</span>
            {title.slice(1)}
          </span>
          {tenantName ? <p className="ibilz-sidebar-tenant">{tenantName}</p> : null}
        </div>

        <nav className="ibilz-sidebar-nav">
          {visibleModules.map((module) => {
            const active = selectedModule?.id === module.id;
            const itemCount = module.groups.reduce((n, group) => n + group.items.length, 0);
            const hasSubmenu = itemCount > 1 || Boolean(module.forceSubnav);
            const href = moduleDefaultRoute(module) ?? '/';
            return (
              <a
                key={module.id}
                href={href}
                className={cn('ibilz-sidebar-item', active && 'is-active')}
                aria-current={active ? 'page' : undefined}
                onClick={(event) => {
                  if (!isPlainLeftClick(event)) return;
                  event.preventDefault();
                  selectModule(module);
                }}
              >
                <span className="ibilz-sidebar-icon">{module.icon}</span>
                <span className="ibilz-sidebar-label">{module.label}</span>
                {hasSubmenu ? <span className="ibilz-sidebar-chevron"><ChevronRight /></span> : null}
              </a>
            );
          })}
        </nav>

        <div className="ibilz-sidebar-footer">
          {sidebarActions ? (
            <div onClick={() => setMobileOpen(false)}>{sidebarActions}</div>
          ) : null}
          <button
            type="button"
            className="ibilz-sidebar-support"
            onClick={() => {
              setSupportOpen(true);
              setMobileOpen(false);
            }}
          >
            Support
          </button>
        </div>
      </aside>

      <Modal
        open={supportOpen}
        title="Support"
        onOpenChange={setSupportOpen}
        className="ibilz-support-modal"
      >
        <div className="ibilz-support-modal__body">
          <div className="ibilz-support-modal__hero" aria-hidden>
            <SupportHeadsetIcon />
          </div>
          <p className="ibilz-support-modal__message">{SUPPORT_MESSAGE}</p>
          <a className="ibilz-support-modal__phone" href={`tel:${SUPPORT_PHONE_TEL}`}>
            {SUPPORT_PHONE_DISPLAY}
          </a>
          <div className="ibilz-support-modal__actions">
            <a
              className="ibilz-support-modal__action"
              href={`tel:${SUPPORT_PHONE_TEL}`}
              aria-label={`Call ${SUPPORT_PHONE_DISPLAY}`}
            >
              <span className="ibilz-support-modal__action-icon">
                <SupportPhoneIcon />
              </span>
              <span className="ibilz-support-modal__action-label">Call</span>
            </a>
            <a
              className="ibilz-support-modal__action"
              href={`https://wa.me/${SUPPORT_PHONE_TEL.replace('+', '')}`}
              target="_blank"
              rel="noreferrer"
              aria-label={`WhatsApp ${SUPPORT_PHONE_DISPLAY}`}
            >
              <span className="ibilz-support-modal__action-icon">
                <SupportChatIcon />
              </span>
              <span className="ibilz-support-modal__action-label">WhatsApp</span>
            </a>
          </div>
        </div>
      </Modal>

      <div className="ibilz-shell-main">
        <header className="ibilz-app-header">
          <div className="flex min-w-0 items-center gap-3">
            <Button
              variant="ghost"
              className="ibilz-menu-toggle"
              onClick={() => setMobileOpen((open) => !open)}
              aria-label="Open navigation"
            >
              Menu
            </Button>
            <div className="min-w-0 md:hidden">
              <p className="truncate text-sm font-semibold">{selectedModule?.label ?? title}</p>
            </div>
            <HeaderClock />
          </div>
          <div className="flex items-center gap-3">
            <div className="ibilz-user-meta">
              <p className="text-sm font-medium">{userEmail ?? userName}</p>
              {userRole ? <p className="text-xs text-[var(--color-muted)]">{userRole}</p> : null}
            </div>
            <div
              aria-hidden
              className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--color-bg)] text-xs font-semibold text-[var(--color-muted)]"
            >
              {initials(userName, userEmail)}
            </div>
            <Button variant="ghost" onClick={onLogout} aria-label="Sign out" title="Sign out">
              <span className="ibilz-app-header__logout-label">Sign out</span>
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.75"
                className="ibilz-app-header__logout-icon h-4 w-4"
                aria-hidden
              >
                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                <path d="M16 17l5-5-5-5" />
                <path d="M21 12H9" />
              </svg>
            </Button>
          </div>
        </header>

        {showSubnav && selectedModule ? (
          <nav className="ibilz-subnav" aria-label={`${selectedModule.label} pages`}>
            <div className="ibilz-subnav-scroll" ref={subnavRef}>
              {selectedModule.groups.map((group, groupIndex) => (
                <Fragment key={group.label}>
                  {shouldShowSubnavGroupLabel(selectedModule, group) ? (
                    <span
                      className={cn(
                        'ibilz-subnav-group',
                        groupIndex > 0 && 'ibilz-subnav-group--spaced',
                      )}
                    >
                      {group.label}
                    </span>
                  ) : null}
                  {group.items.map((item) => {
                    const active = isNavItemActive(currentPath, item, selectedModuleItems);
                    return (
                      <a
                        key={item.to}
                        href={item.to}
                        className={cn('ibilz-subnav-item', active && 'is-active')}
                        aria-current={active ? 'page' : undefined}
                        onClick={(event) => {
                          if (!isPlainLeftClick(event)) return;
                          event.preventDefault();
                          go(item.to);
                        }}
                      >
                        {item.icon ? <span className="ibilz-subnav-icon">{item.icon}</span> : null}
                        <span>{item.label}</span>
                      </a>
                    );
                  })}
                </Fragment>
              ))}
            </div>
          </nav>
        ) : null}

        <main className="ibilz-main">{children}</main>
      </div>
    </div>
  );
}
