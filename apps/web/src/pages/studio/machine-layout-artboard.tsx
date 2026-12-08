import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { Button, cn } from '@imake/ui';
import {
  CopyIcon,
  DrawRectIcon,
  MinusIcon,
  PencilIcon,
  PlusIcon,
  QrIcon,
  ResetIcon,
  RotateIcon,
  SelectIcon,
  TrashIcon,
} from '../../ui-icons.js';
import type { MachineLayout, WorkstationMachine } from './workstation-workspace.js';

/** Virtual floor size. Machine layouts are stored in these units so the
 *  plan looks the same at any screen width. */
export const MACHINE_FLOOR_W = 960;
export const MACHINE_FLOOR_H = 600;

const MIN_W = 72;
const MIN_H = 48;
const SNAP = 4;

type FloorView = { zoom: number; x: number; y: number };

const MIN_ZOOM = 0.45;
const MAX_ZOOM = 2.75;

function clientToFloor(
  rect: { left: number; top: number; width: number; height: number },
  view: FloorView,
  clientX: number,
  clientY: number,
) {
  return {
    x: (((clientX - rect.left - view.x) / view.zoom) / rect.width) * MACHINE_FLOOR_W,
    y: (((clientY - rect.top - view.y) / view.zoom) / rect.height) * MACHINE_FLOOR_H,
  };
}

type ResizeHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';
const RESIZE_HANDLES: ResizeHandle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

function snap(value: number) {
  return Math.round(value / SNAP) * SNAP;
}

function isValidLayout(layout: MachineLayout | undefined): layout is MachineLayout {
  return Boolean(
    layout &&
      Number.isFinite(layout.x) &&
      Number.isFinite(layout.y) &&
      Number.isFinite(layout.w) &&
      Number.isFinite(layout.h),
  );
}

export function normalizeRotation(degrees: number) {
  return ((degrees % 360) + 360) % 360;
}

export function clampMachineLayout(layout: MachineLayout): MachineLayout {
  // Infinite board: a machine can sit at any floor coordinate — only its
  // size is bounded so a tile can never vanish or swallow the plan.
  return {
    x: Math.min(100_000, Math.max(-100_000, layout.x)),
    y: Math.min(100_000, Math.max(-100_000, layout.y)),
    w: Math.min(4_800, Math.max(MIN_W, layout.w)),
    h: Math.min(3_000, Math.max(MIN_H, layout.h)),
    // Rotation is kept un-normalised in-session (e.g. 450°) so animated
    // turns keep going forward; it is normalised when the board reloads.
    ...(typeof layout.rotation === 'number' && Number.isFinite(layout.rotation)
      ? { rotation: layout.rotation }
      : {}),
  };
}

/** Saved layout, or a tidy auto-slot for machines placed before the artboard existed. */
export function resolveMachineLayout(machine: WorkstationMachine, index: number): MachineLayout {
  if (isValidLayout(machine.layout)) return clampMachineLayout(machine.layout);
  const col = index % 3;
  const row = Math.floor(index / 3);
  return { x: 32 + col * 300, y: 32 + row * 168, w: 248, h: 112 };
}

function layoutsOverlap(a: MachineLayout, b: MachineLayout, pad = 12) {
  return (
    a.x - pad < b.x + b.w &&
    a.x + a.w + pad > b.x &&
    a.y - pad < b.y + b.h &&
    a.y + a.h + pad > b.y
  );
}

/** First free floor slot, so a new machine never lands on top of another. */
export function nextFreeMachineLayout(machines: WorkstationMachine[]): MachineLayout {
  const occupied = machines.map((machine, index) => resolveMachineLayout(machine, index));
  for (let row = 0; row < 6; row += 1) {
    for (let col = 0; col < 3; col += 1) {
      const candidate: MachineLayout = { x: 32 + col * 300, y: 32 + row * 168, w: 248, h: 112 };
      if (candidate.y + candidate.h > MACHINE_FLOOR_H) continue;
      if (!occupied.some((other) => layoutsOverlap(candidate, other))) return candidate;
    }
  }
  const offset = (machines.length % 5) * 28;
  return clampMachineLayout({ x: 48 + offset, y: 48 + offset, w: 248, h: 112 });
}

function resizeLayout(origin: MachineLayout, handle: ResizeHandle, dx: number, dy: number) {
  const next = { ...origin };
  if (handle.includes('e')) next.w = origin.w + dx;
  if (handle.includes('s')) next.h = origin.h + dy;
  if (handle.includes('w')) {
    next.x = origin.x + dx;
    next.w = origin.w - dx;
  }
  if (handle.includes('n')) {
    next.y = origin.y + dy;
    next.h = origin.h - dy;
  }
  if (next.w < MIN_W) {
    if (handle.includes('w')) next.x -= MIN_W - next.w;
    next.w = MIN_W;
  }
  if (next.h < MIN_H) {
    if (handle.includes('n')) next.y -= MIN_H - next.h;
    next.h = MIN_H;
  }
  return clampMachineLayout({
    x: snap(next.x),
    y: snap(next.y),
    w: snap(next.w),
    h: snap(next.h),
  });
}

function MachineTileGlyph() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
      <rect x="3.5" y="7" width="17" height="11" rx="2" />
      <path d="M7 7V5.5A1.5 1.5 0 0 1 8.5 4h7A1.5 1.5 0 0 1 17 5.5V7" strokeLinecap="round" />
      <circle cx="9" cy="12.5" r="1.4" />
      <circle cx="15" cy="12.5" r="1.4" />
      <path d="M8 18v1.5M16 18v1.5" strokeLinecap="round" />
    </svg>
  );
}

const HANDLE_POSITION: Record<ResizeHandle, string> = {
  nw: 'left-0 top-0 -translate-x-1/2 -translate-y-1/2 cursor-nwse-resize',
  n: 'left-1/2 top-0 -translate-x-1/2 -translate-y-1/2 cursor-ns-resize',
  ne: 'right-0 top-0 translate-x-1/2 -translate-y-1/2 cursor-nesw-resize',
  e: 'right-0 top-1/2 translate-x-1/2 -translate-y-1/2 cursor-ew-resize',
  se: 'bottom-0 right-0 translate-x-1/2 translate-y-1/2 cursor-nwse-resize',
  s: 'bottom-0 left-1/2 -translate-x-1/2 translate-y-1/2 cursor-ns-resize',
  sw: 'bottom-0 left-0 -translate-x-1/2 translate-y-1/2 cursor-nesw-resize',
  w: 'left-0 top-1/2 -translate-x-1/2 -translate-y-1/2 cursor-ew-resize',
};

const FLAT_BUTTON_CLASS =
  'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[13px] font-semibold text-[var(--color-muted)] transition-colors hover:bg-[rgb(15_23_42_/_0.05)] hover:text-[var(--color-ink)] disabled:pointer-events-none disabled:opacity-40';
const FLAT_BUTTON_ACTIVE_CLASS =
  'bg-[rgb(118_184_82_/_0.14)] text-[var(--color-brand-strong)] hover:bg-[rgb(118_184_82_/_0.2)] hover:text-[var(--color-brand-strong)]';

type DragState = {
  kind: 'move' | 'resize' | 'rotate';
  id: string;
  handle: ResizeHandle | 'move' | 'rotate';
  startX: number;
  startY: number;
  origin: MachineLayout;
  pending: MachineLayout | null;
};

export function MachineLayoutArtboard({
  machines,
  onChange,
  onNewMachine,
  onEditMachine,
  onDuplicateMachine,
  onRemoveMachine,
  onQrMachine,
}: {
  machines: WorkstationMachine[];
  onChange: (machines: WorkstationMachine[]) => void;
  onNewMachine: (layout?: MachineLayout) => void;
  onEditMachine: (machine: WorkstationMachine) => void;
  onDuplicateMachine: (machine: WorkstationMachine, layout: MachineLayout) => WorkstationMachine | null;
  onRemoveMachine: (machine: WorkstationMachine) => void;
  onQrMachine: (machine: WorkstationMachine) => void;
}) {
  const [mode, setMode] = useState<'select' | 'draw'>('select');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [live, setLive] = useState<{ id: string; layout: MachineLayout } | null>(null);
  const [drawRect, setDrawRect] = useState<MachineLayout | null>(null);
  const boardRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const drawRef = useRef<{ startX: number; startY: number; pending: MachineLayout | null } | null>(null);
  const [view, setView] = useState<FloorView>({ zoom: 1, x: 0, y: 0 });
  const [panning, setPanning] = useState(false);
  const [rotatingId, setRotatingId] = useState<string | null>(null);
  const viewRef = useRef(view);
  const panRef = useRef<{
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    moved: boolean;
  } | null>(null);

  function commitView(next: FloorView) {
    viewRef.current = next;
    setView(next);
  }

  function zoomAt(factor: number, clientX?: number, clientY?: number) {
    const board = boardRef.current;
    if (!board) return;
    const rect = board.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const current = viewRef.current;
    const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, current.zoom * factor));
    if (zoom === current.zoom) return;
    const anchorX = clientX == null ? rect.left + rect.width / 2 : clientX;
    const anchorY = clientY == null ? rect.top + rect.height / 2 : clientY;
    // Keep the floor point under the cursor (or board centre) stationary.
    const stageX = (anchorX - rect.left - current.x) / current.zoom;
    const stageY = (anchorY - rect.top - current.y) / current.zoom;
    commitView({
      zoom,
      x: anchorX - rect.left - stageX * zoom,
      y: anchorY - rect.top - stageY * zoom,
    });
  }

  /** Frame every machine in the viewport, wherever it sits on the infinite floor. */
  function fitView() {
    const board = boardRef.current;
    if (!board || machines.length === 0) {
      commitView({ zoom: 1, x: 0, y: 0 });
      return;
    }
    const rect = board.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const layouts = machines.map((machine, index) => resolveMachineLayout(machine, index));
    const minX = Math.min(...layouts.map((layout) => layout.x));
    const minY = Math.min(...layouts.map((layout) => layout.y));
    const maxX = Math.max(...layouts.map((layout) => layout.x + layout.w));
    const maxY = Math.max(...layouts.map((layout) => layout.y + layout.h));
    const contentW = Math.max(1, maxX - minX);
    const contentH = Math.max(1, maxY - minY);
    const pad = 48;
    const zoom = Math.min(
      MAX_ZOOM,
      Math.max(
        MIN_ZOOM,
        Math.min(
          (MACHINE_FLOOR_W / contentW) * ((rect.width - pad * 2) / rect.width),
          (MACHINE_FLOOR_H / contentH) * ((rect.height - pad * 2) / rect.height),
        ) || 1,
      ),
    );
    const centerX = minX + contentW / 2;
    const centerY = minY + contentH / 2;
    commitView({
      zoom,
      x: rect.width / 2 - (centerX / MACHINE_FLOOR_W) * rect.width * zoom,
      y: rect.height / 2 - (centerY / MACHINE_FLOOR_H) * rect.height * zoom,
    });
  }

  const interactionRef = useRef({ machines, onChange, onEditMachine, onNewMachine });
  interactionRef.current = { machines, onChange, onEditMachine, onNewMachine };

  const selectedMachine = machines.find((machine) => machine.id === selectedId) ?? null;

  useEffect(() => {
    if (selectedId && !machines.some((machine) => machine.id === selectedId)) {
      setSelectedId(null);
    }
  }, [machines, selectedId]);

  function toFloor(clientX: number, clientY: number) {
    const rect = boardRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return { x: 0, y: 0 };
    return clientToFloor(rect, viewRef.current, clientX, clientY);
  }

  // Mouse wheel zooms the floor instead of scrolling the page.
  useEffect(() => {
    const board = boardRef.current;
    if (!board) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const factor = Math.exp(-event.deltaY * 0.0016);
      // Reuse the same cursor-anchored zoom as the toolbar buttons.
      const rect = board.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const current = viewRef.current;
      const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, current.zoom * factor));
      if (zoom === current.zoom) return;
      const stageX = (event.clientX - rect.left - current.x) / current.zoom;
      const stageY = (event.clientY - rect.top - current.y) / current.zoom;
      const next = {
        zoom,
        x: event.clientX - rect.left - stageX * zoom,
        y: event.clientY - rect.top - stageY * zoom,
      };
      viewRef.current = next;
      setView(next);
    };
    board.addEventListener('wheel', onWheel, { passive: false });
    return () => board.removeEventListener('wheel', onWheel);
  }, []);

  useEffect(() => {
    const onMove = (event: PointerEvent) => {
      const pan = panRef.current;
      if (pan) {
        const board = boardRef.current;
        if (!board) return;
        const dx = event.clientX - pan.startX;
        const dy = event.clientY - pan.startY;
        if (Math.abs(dx) > 3 || Math.abs(dy) > 3) pan.moved = true;
        if (pan.moved) {
          setPanning(true);
          // Infinite board: panning is unbounded.
          const next = {
            zoom: viewRef.current.zoom,
            x: pan.originX + dx,
            y: pan.originY + dy,
          };
          viewRef.current = next;
          setView(next);
        }
        return;
      }

      const draw = drawRef.current;
      if (draw) {
        const board = boardRef.current;
        if (!board) return;
        const rect = board.getBoundingClientRect();
        const point = clientToFloor(rect, viewRef.current, event.clientX, event.clientY);
        const pending = clampMachineLayout({
          x: snap(Math.min(draw.startX, point.x)),
          y: snap(Math.min(draw.startY, point.y)),
          w: Math.max(4, snap(Math.abs(point.x - draw.startX))),
          h: Math.max(4, snap(Math.abs(point.y - draw.startY))),
        });
        // clampMachineLayout enforces the minimum machine size; keep the raw
        // rubber band while the user is still pulling it out.
        const raw: MachineLayout = {
          x: Math.min(draw.startX, point.x),
          y: Math.min(draw.startY, point.y),
          w: Math.abs(point.x - draw.startX),
          h: Math.abs(point.y - draw.startY),
        };
        draw.pending = raw.w >= MIN_W && raw.h >= MIN_H ? pending : raw;
        setDrawRect(raw);
        return;
      }

      const drag = dragRef.current;
      if (!drag) return;
      const board = boardRef.current;
      if (!board) return;
      const rect = board.getBoundingClientRect();
      const zoom = viewRef.current.zoom || 1;
      const dx = (((event.clientX - drag.startX) / rect.width) * MACHINE_FLOOR_W) / zoom;
      const dy = (((event.clientY - drag.startY) / rect.height) * MACHINE_FLOOR_H) / zoom;

      if (drag.kind === 'rotate') {
        const point = clientToFloor(rect, viewRef.current, event.clientX, event.clientY);
        const center = {
          x: drag.origin.x + drag.origin.w / 2,
          y: drag.origin.y + drag.origin.h / 2,
        };
        // The handle sits above the centre, so straight up is 0°. Follow the
        // pointer continuously for a smooth turn; Shift snaps to 15° steps,
        // and there is a gentle magnetic snap near the right angles.
        const degrees =
          (Math.atan2(point.y - center.y, point.x - center.x) * 180) / Math.PI + 90;
        let rotation = normalizeRotation(Math.round(degrees * 10) / 10);
        if (event.shiftKey) {
          rotation = normalizeRotation(Math.round(degrees / 15) * 15);
        } else {
          const cardinal = normalizeRotation(Math.round(rotation / 90) * 90);
          const diff = ((rotation - cardinal + 540) % 360) - 180;
          if (Math.abs(diff) <= 3.5) rotation = cardinal;
        }
        const next = clampMachineLayout({ ...drag.origin, rotation });
        drag.pending = next;
        setLive({ id: drag.id, layout: next });
        return;
      }

      const rotation = normalizeRotation(drag.origin.rotation ?? 0);
      let next: MachineLayout;
      if (drag.kind === 'move') {
        next = clampMachineLayout({
          ...drag.origin,
          x: snap(drag.origin.x + dx),
          y: snap(drag.origin.y + dy),
        });
      } else if (rotation === 0) {
        next = resizeLayout(drag.origin, drag.handle as ResizeHandle, dx, dy);
      } else {
        // Resize in the element's own (rotated) axes, keeping the opposite
        // edge/corner anchored in floor coordinates.
        const handle = drag.handle as ResizeHandle;
        const theta = (rotation * Math.PI) / 180;
        const cos = Math.cos(theta);
        const sin = Math.sin(theta);
        const localDx = cos * dx + sin * dy;
        const localDy = -sin * dx + cos * dy;
        const sized = resizeLayout(
          { x: 0, y: 0, w: drag.origin.w, h: drag.origin.h },
          handle,
          localDx,
          localDy,
        );
        const anchorOld = {
          x: handle.includes('e') ? -drag.origin.w / 2 : handle.includes('w') ? drag.origin.w / 2 : 0,
          y: handle.includes('s') ? -drag.origin.h / 2 : handle.includes('n') ? drag.origin.h / 2 : 0,
        };
        const anchorNew = {
          x: handle.includes('e') ? -sized.w / 2 : handle.includes('w') ? sized.w / 2 : 0,
          y: handle.includes('s') ? -sized.h / 2 : handle.includes('n') ? sized.h / 2 : 0,
        };
        const rotateVec = (v: { x: number; y: number }) => ({
          x: cos * v.x - sin * v.y,
          y: sin * v.x + cos * v.y,
        });
        const centerOld = {
          x: drag.origin.x + drag.origin.w / 2,
          y: drag.origin.y + drag.origin.h / 2,
        };
        const anchorWorld = {
          x: centerOld.x + rotateVec(anchorOld).x,
          y: centerOld.y + rotateVec(anchorOld).y,
        };
        const centerNew = {
          x: anchorWorld.x - rotateVec(anchorNew).x,
          y: anchorWorld.y - rotateVec(anchorNew).y,
        };
        next = clampMachineLayout({
          ...drag.origin,
          x: snap(centerNew.x - sized.w / 2),
          y: snap(centerNew.y - sized.h / 2),
          w: sized.w,
          h: sized.h,
        });
      }
      drag.pending = next;
      setLive({ id: drag.id, layout: next });
    };

    const onUp = (event: PointerEvent) => {
      const pan = panRef.current;
      if (pan) {
        panRef.current = null;
        setPanning(false);
        if (!pan.moved) setSelectedId(null);
        return;
      }

      const draw = drawRef.current;
      if (draw) {
        drawRef.current = null;
        setDrawRect(null);
        setMode('select');
        const pending = draw.pending;
        if (pending && pending.w >= MIN_W && pending.h >= MIN_H) {
          interactionRef.current.onNewMachine(clampMachineLayout(pending));
        }
        return;
      }

      const drag = dragRef.current;
      dragRef.current = null;
      setLive(null);
      setRotatingId(null);
      if (!drag) return;
      const moved =
        Math.abs(event.clientX - drag.startX) > 4 || Math.abs(event.clientY - drag.startY) > 4;
      const live = interactionRef.current;
      // A plain click only selects — the form opens from the edit icon.
      if (!moved) return;
      if (!drag.pending) return;
      const pending = drag.pending;
      live.onChange(
        live.machines.map((machine) =>
          machine.id === drag.id ? { ...machine, layout: pending } : machine,
        ),
      );
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, []);

  function startMove(event: ReactPointerEvent, machine: WorkstationMachine, layout: MachineLayout) {
    if (event.button !== 0 || mode !== 'select') return;
    event.preventDefault();
    event.stopPropagation();
    setSelectedId(machine.id);
    dragRef.current = {
      kind: 'move',
      id: machine.id,
      handle: 'move',
      startX: event.clientX,
      startY: event.clientY,
      origin: layout,
      pending: null,
    };
  }

  function startResize(
    event: ReactPointerEvent,
    machine: WorkstationMachine,
    layout: MachineLayout,
    handle: ResizeHandle,
  ) {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    setSelectedId(machine.id);
    dragRef.current = {
      kind: 'resize',
      id: machine.id,
      handle,
      startX: event.clientX,
      startY: event.clientY,
      origin: layout,
      pending: null,
    };
  }

  function startRotate(
    event: ReactPointerEvent,
    machine: WorkstationMachine,
    layout: MachineLayout,
  ) {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    setSelectedId(machine.id);
    setRotatingId(machine.id);
    dragRef.current = {
      kind: 'rotate',
      id: machine.id,
      handle: 'rotate',
      startX: event.clientX,
      startY: event.clientY,
      origin: layout,
      pending: null,
    };
  }

  function rotateSelected() {
    if (!selectedMachine) return;
    const index = machines.findIndex((machine) => machine.id === selectedMachine.id);
    const layout = resolveMachineLayout(selectedMachine, index);
    // Keep accumulating past 360 so the turn animates forward (270° → 360°)
    // instead of spinning backwards to 0.
    const next = clampMachineLayout({
      ...layout,
      rotation: (layout.rotation ?? 0) + 90,
    });
    next.rotation = (layout.rotation ?? 0) + 90;
    onChange(
      machines.map((machine) =>
        machine.id === selectedMachine.id ? { ...machine, layout: next } : machine,
      ),
    );
  }

  function onBoardPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    // Machine tiles and their buttons stop propagation, so anything that
    // reaches here is the floor itself (or the uncovered board around it).
    if ((event.target as HTMLElement).closest('[data-machine-tile]')) return;
    if (mode === 'draw') {
      const point = toFloor(event.clientX, event.clientY);
      drawRef.current = { startX: point.x, startY: point.y, pending: null };
      setDrawRect({ x: point.x, y: point.y, w: 0, h: 0 });
      return;
    }
    // Dragging the empty floor pans the zoomed view; a plain click deselects.
    panRef.current = {
      startX: event.clientX,
      startY: event.clientY,
      originX: viewRef.current.x,
      originY: viewRef.current.y,
      moved: false,
    };
  }

  function duplicateSelected() {
    if (!selectedMachine) return;
    const index = machines.findIndex((machine) => machine.id === selectedMachine.id);
    const copy = onDuplicateMachine(selectedMachine, resolveMachineLayout(selectedMachine, index));
    if (copy) setSelectedId(copy.id);
  }

  return (
    <div className="relative flex min-h-0 w-full flex-1 flex-col">
      <div
        ref={boardRef}
        role="application"
        aria-label="Machine floor layout"
        className={cn(
          'relative min-h-0 w-full flex-1 touch-none overflow-hidden bg-[var(--color-surface)]',
          mode === 'draw' ? 'cursor-crosshair' : panning ? 'cursor-grabbing' : 'cursor-grab',
        )}
        style={{
          // Infinite grid: dots cover the whole viewport and travel with
          // the view, so the board never runs out in any direction.
          backgroundImage:
            'radial-gradient(circle, rgb(15 23 42 / 0.14) 1px, transparent 1px)',
          backgroundSize: `${22 * view.zoom}px ${22 * view.zoom}px`,
          backgroundPosition: `${view.x}px ${view.y}px`,
        }}
        onPointerDown={onBoardPointerDown}
      >
        <div
          className="absolute inset-0"
          style={{
            transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})`,
            transformOrigin: '0 0',
          }}
        >

        {machines.map((machine, index) => {
          const baseLayout = resolveMachineLayout(machine, index);
          const layout = live?.id === machine.id ? live.layout : baseLayout;
          const selected = machine.id === selectedId;
          return (
            <div
              key={machine.id}
              data-machine-tile="true"
              className={cn(
                'group absolute flex flex-col items-center justify-center overflow-visible rounded-[10px] border-2 p-2.5 text-center shadow-sm transition-colors',
                selected
                  ? 'border-[var(--color-brand-strong)] bg-[rgb(118_184_82_/_0.16)] ring-2 ring-[var(--color-brand)]/25'
                  : 'border-[var(--color-brand)] bg-white hover:bg-[rgb(118_184_82_/_0.07)]',
                mode === 'select' ? 'cursor-grab active:cursor-grabbing' : 'cursor-crosshair',
              )}
              style={{
                left: `${(layout.x / MACHINE_FLOOR_W) * 100}%`,
                top: `${(layout.y / MACHINE_FLOOR_H) * 100}%`,
                width: `${(layout.w / MACHINE_FLOOR_W) * 100}%`,
                height: `${(layout.h / MACHINE_FLOOR_H) * 100}%`,
                touchAction: 'none',
                zIndex: selected ? 30 : 1,
                transform: layout.rotation ? `rotate(${layout.rotation}deg)` : undefined,
                transformOrigin: 'center',
                // Animate button-step rotation, but follow the pointer
                // directly (no lag) while the rotate handle is dragged.
                transition:
                  rotatingId === machine.id ? 'none' : 'transform 220ms ease',
              }}
              title={`${machine.name} · ${machine.code}`}
              onPointerDown={(event) => startMove(event, machine, baseLayout)}
            >
              <span
                className={cn(
                  'absolute right-1.5 top-1.5 z-10 flex items-center gap-1 transition-opacity',
                  selected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100',
                )}
              >
                  <button
                    type="button"
                    aria-label={`Edit ${machine.name}`}
                    title="Edit machine"
                    className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[var(--color-ink)] hover:bg-white hover:text-[var(--color-brand-strong)]"
                    onPointerDown={(event) => event.stopPropagation()}
                    onClick={(event) => {
                      event.stopPropagation();
                      onEditMachine(machine);
                    }}
                  >
                    <PencilIcon className="h-6 w-6 shrink-0" strokeWidth={1.25} />
                  </button>
                  <button
                    type="button"
                    aria-label={`Duplicate ${machine.name}`}
                    title="Duplicate"
                    className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[var(--color-ink)] hover:bg-white hover:text-[var(--color-brand-strong)]"
                    onPointerDown={(event) => event.stopPropagation()}
                    onClick={(event) => {
                      event.stopPropagation();
                      const copy = onDuplicateMachine(machine, baseLayout);
                      if (copy) setSelectedId(copy.id);
                    }}
                  >
                    <CopyIcon className="h-6 w-6 shrink-0" strokeWidth={1.25} />
                  </button>
                  <button
                    type="button"
                    aria-label={`Remove ${machine.name}`}
                    title="Remove"
                    className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[var(--color-ink)] hover:bg-white hover:text-[var(--color-danger)]"
                    onPointerDown={(event) => event.stopPropagation()}
                    onClick={(event) => {
                      event.stopPropagation();
                      onRemoveMachine(machine);
                    }}
                  >
                    <TrashIcon className="h-6 w-6 shrink-0" strokeWidth={1.25} />
                  </button>
              </span>

              <div className="flex max-h-full w-full min-w-0 flex-col items-center justify-center gap-0.5 overflow-hidden px-1">
                <span className="mb-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[rgb(118_184_82_/_0.14)] text-[var(--color-brand-strong)]">
                  <MachineTileGlyph />
                </span>
                <span className="block w-full whitespace-normal break-words text-[13px] font-semibold leading-snug text-[var(--color-ink)] [overflow-wrap:anywhere]">
                  {machine.name}
                </span>
                <span className="block w-full whitespace-normal break-words text-[11px] font-medium leading-snug text-[var(--color-muted)] [overflow-wrap:anywhere]">
                  {machine.code}
                </span>
                <button
                  type="button"
                  aria-label={`Machine QR for ${machine.name}`}
                  title="Machine QR"
                  className="mt-1.5 inline-flex shrink-0 items-center justify-center text-[var(--color-ink)] transition-colors hover:text-[var(--color-brand-strong)]"
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={(event) => {
                    event.stopPropagation();
                    onQrMachine(machine);
                  }}
                >
                  <QrIcon className="h-7 w-7 shrink-0" strokeWidth={1.25} />
                </button>
                {machine.description ? (
                  <span className="mt-1 block w-full whitespace-normal break-words text-[11px] leading-snug text-[var(--color-muted)]">
                    {machine.description}
                  </span>
                ) : null}
              </div>

              {selected && mode === 'select' ? (
                <>
                  <span
                    aria-hidden
                    className="absolute left-1/2 top-0 h-6 w-px -translate-x-1/2 -translate-y-full bg-[var(--color-brand-strong)]"
                  />
                  <span
                    role="presentation"
                    aria-hidden
                    title="Drag to rotate"
                    className="absolute left-1/2 top-0 z-20 flex h-6 w-6 -translate-x-1/2 -translate-y-[calc(100%+24px)] cursor-grab items-center justify-center rounded-full border-[2.5px] border-[var(--color-brand-strong)] bg-white text-[var(--color-brand-strong)] shadow-[0_1px_5px_rgb(15_23_42/0.35)] transition-transform hover:scale-110 active:cursor-grabbing"
                    onPointerDown={(event) => startRotate(event, machine, baseLayout)}
                  >
                    <RotateIcon />
                  </span>
                </>
              ) : null}

              {selected && mode === 'select'
                ? RESIZE_HANDLES.map((handle) => (
                    <span
                      key={handle}
                      role="presentation"
                      aria-hidden
                      className={cn(
                        'absolute z-20 h-3.5 w-3.5 rounded-full border-[2.5px] border-[var(--color-brand-strong)] bg-white shadow-[0_1px_5px_rgb(15_23_42/0.35)] transition-transform hover:scale-125',
                        HANDLE_POSITION[handle],
                      )}
                      onPointerDown={(event) => startResize(event, machine, baseLayout, handle)}
                    />
                  ))
                : null}
            </div>
          );
        })}

        {drawRect ? (
          <div
            className="pointer-events-none absolute rounded-[10px] border-2 border-dashed border-[var(--color-brand-strong)] bg-[rgb(118_184_82_/_0.14)]"
            style={{
              left: `${(drawRect.x / MACHINE_FLOOR_W) * 100}%`,
              top: `${(drawRect.y / MACHINE_FLOOR_H) * 100}%`,
              width: `${(drawRect.w / MACHINE_FLOOR_W) * 100}%`,
              height: `${(drawRect.h / MACHINE_FLOOR_H) * 100}%`,
            }}
          />
        ) : null}

        </div>

        <div
          className="pointer-events-none absolute inset-x-3 top-3 z-20 flex flex-wrap items-start justify-between gap-2"
          onPointerDown={(event) => event.stopPropagation()}
        >
          <div className="pointer-events-auto flex flex-wrap items-center gap-0.5">
            <span className="px-2 text-xs font-bold text-[var(--color-ink)]">
              {machines.length} machine{machines.length === 1 ? '' : 's'}
            </span>
            <button
              type="button"
              className={cn(FLAT_BUTTON_CLASS, mode === 'select' && FLAT_BUTTON_ACTIVE_CLASS)}
              onClick={() => setMode('select')}
            >
              <SelectIcon />
              Select
            </button>
            <button
              type="button"
              className={cn(FLAT_BUTTON_CLASS, mode === 'draw' && FLAT_BUTTON_ACTIVE_CLASS)}
              onClick={() => setMode('draw')}
            >
              <DrawRectIcon />
              Draw machine
            </button>
            <span className="mx-1.5 hidden h-5 w-px bg-[var(--color-line)] sm:block" aria-hidden />
            <button type="button" className={FLAT_BUTTON_CLASS} disabled={!selectedMachine} onClick={duplicateSelected}>
              <CopyIcon />
              Duplicate
            </button>
            <button
              type="button"
              className={FLAT_BUTTON_CLASS}
              disabled={!selectedMachine}
              onClick={() => selectedMachine && onEditMachine(selectedMachine)}
            >
              <PencilIcon />
              Open form
            </button>
            <button
              type="button"
              className={FLAT_BUTTON_CLASS}
              disabled={!selectedMachine}
              onClick={rotateSelected}
              title="Rotate 90°"
            >
              <RotateIcon />
              Rotate
            </button>
            <button
              type="button"
              className={FLAT_BUTTON_CLASS}
              disabled={!selectedMachine}
              onClick={() => selectedMachine && onRemoveMachine(selectedMachine)}
            >
              <TrashIcon />
              Delete
            </button>
          </div>

          <div className="pointer-events-auto flex flex-wrap items-center gap-0.5">
            <button
              type="button"
              aria-label="Zoom out"
              title="Zoom out"
              disabled={view.zoom <= MIN_ZOOM + 0.001}
              className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--color-muted)] transition-colors hover:bg-[rgb(15_23_42_/_0.05)] hover:text-[var(--color-ink)] disabled:pointer-events-none disabled:opacity-40"
              onClick={() => zoomAt(1 / 1.25)}
            >
              <MinusIcon />
            </button>
            <span className="w-11 text-center text-xs font-bold text-[var(--color-ink)]">
              {Math.round(view.zoom * 100)}%
            </span>
            <button
              type="button"
              aria-label="Zoom in"
              title="Zoom in"
              disabled={view.zoom >= MAX_ZOOM - 0.001}
              className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--color-muted)] transition-colors hover:bg-[rgb(15_23_42_/_0.05)] hover:text-[var(--color-ink)] disabled:pointer-events-none disabled:opacity-40"
              onClick={() => zoomAt(1.25)}
            >
              <PlusIcon />
            </button>
            <button type="button" className={FLAT_BUTTON_CLASS} onClick={fitView}>
              <ResetIcon />
              Fit
            </button>
            <span className="mx-1.5 hidden h-5 w-px bg-[var(--color-line)] sm:block" aria-hidden />
            <button
              type="button"
              className="inline-flex items-center gap-1.5 rounded-md bg-[var(--color-brand)] px-3 py-1.5 text-[13px] font-semibold text-[var(--color-brand-fg)] transition-colors hover:bg-[var(--color-brand-strong)]"
              onClick={() => onNewMachine()}
            >
              <PlusIcon />
              New machine
            </button>
          </div>
        </div>

        <p className="pointer-events-none absolute bottom-3 left-3 z-10 text-[11px] font-medium text-[var(--color-muted)]">
          Floor layout ·{' '}
          {mode === 'draw'
            ? 'drag on the floor to draw the machine footprint'
            : 'scroll to zoom · drag the floor to pan · drag a machine to move it'}
        </p>

        {machines.length === 0 && !drawRect ? (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-3 text-center">
            <p className="max-w-sm px-6 text-sm text-[var(--color-muted)]">
              No machines on the floor yet. Draw a machine footprint, or register one and place it here.
            </p>
            <Button
              type="button"
              className="pointer-events-auto"
              onClick={() => onNewMachine()}
              onPointerDown={(event) => event.stopPropagation()}
            >
              <PlusIcon />
              Register a machine
            </Button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
