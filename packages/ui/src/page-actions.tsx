import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';

const PageActionsContext = createContext<{
  host: HTMLElement | null;
  register: (node: HTMLElement) => () => void;
} | null>(null);

const PageActionsCompactContext = createContext(false);

export function PageActionsProvider({ children }: { children: ReactNode }) {
  const stack = useRef<HTMLElement[]>([]);
  const [host, setHost] = useState<HTMLElement | null>(null);
  const register = useCallback((node: HTMLElement) => {
    stack.current = [...stack.current, node];
    setHost(node);
    return () => {
      stack.current = stack.current.filter((item) => item !== node);
      setHost(stack.current[stack.current.length - 1] ?? null);
    };
  }, []);
  const value = useMemo(() => ({ host, register }), [host, register]);
  return <PageActionsContext.Provider value={value}>{children}</PageActionsContext.Provider>;
}

export function usePageActionsCompact() {
  return useContext(PageActionsCompactContext);
}

export function PageActionsSlot({ children }: { children?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const register = useContext(PageActionsContext)?.register;
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node || !register) return;
    return register(node);
  }, [register]);
  return (
    <div ref={ref} className="ibilz-page-actions">
      <PageActionsCompactContext.Provider value={true}>{children}</PageActionsCompactContext.Provider>
    </div>
  );
}

export function PageActionsPortal({
  children,
  fallbackClassName,
}: {
  children?: ReactNode;
  fallbackClassName?: string;
}) {
  const host = useContext(PageActionsContext)?.host ?? null;
  const marker = useRef<HTMLSpanElement>(null);
  const [blocked, setBlocked] = useState(false);
  useLayoutEffect(() => {
    setBlocked(Boolean(marker.current?.closest('[role="dialog"]')));
  }, []);
  if (!children) return null;
  const inline = !host || blocked;
  return (
    <>
      <span ref={marker} hidden />
      {inline ? (
        <div className={fallbackClassName}>{children}</div>
      ) : (
        createPortal(
          <PageActionsCompactContext.Provider value={true}>{children}</PageActionsCompactContext.Provider>,
          host,
        )
      )}
    </>
  );
}

type PageActionKind = 'plus' | 'excel' | 'import' | 'columns' | 'pdf';

function nodeText(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(nodeText).join('');
  if (node && typeof node === 'object' && 'props' in node) {
    const props = node.props as { children?: ReactNode };
    return nodeText(props.children);
  }
  return '';
}

export function pageActionKind(children: ReactNode): { label: string; kind: PageActionKind } | null {
  const label = nodeText(children).replace(/\s+/g, ' ').trim();
  const key = label.toLowerCase();
  if (!label) return null;
  if (key === 'excel' || key === 'export') return { label: 'Export Excel', kind: 'excel' };
  if (key === 'pdf') return { label: 'Export PDF', kind: 'pdf' };
  if (key === 'import') return { label: 'Import', kind: 'import' };
  if (key === 'columns') return { label: 'Columns', kind: 'columns' };
  if (key === 'new') return { label: 'New', kind: 'plus' };
  if (/^new\s+\S+/.test(key)) return { label, kind: 'plus' };
  return null;
}

export function PageActionIcon({ kind }: { kind: PageActionKind }) {
  if (kind === 'plus') {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden>
        <path d="M12 5v14" />
        <path d="M5 12h14" />
      </svg>
    );
  }
  if (kind === 'excel') {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z" />
        <path d="M14 3v5h5" />
        <path d="M12 11v6" />
        <path d="m9 14 3 3 3-3" />
      </svg>
    );
  }
  if (kind === 'pdf') {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z" />
        <path d="M14 3v5h5" />
        <path d="M8 13h8" />
        <path d="M8 17h5" />
      </svg>
    );
  }
  if (kind === 'import') {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z" />
        <path d="M14 3v5h5" />
        <path d="M12 17V11" />
        <path d="m9 14 3-3 3 3" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
      <path d="M4 6h16" />
      <path d="M4 12h16" />
      <path d="M4 18h10" />
    </svg>
  );
}
