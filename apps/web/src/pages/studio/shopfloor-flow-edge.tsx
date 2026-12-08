import {
  useCallback,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
    BaseEdge,
  EdgeLabelRenderer,
  useNodes,
  useReactFlow,
  type Edge,
  type EdgeProps,
  type Node,
} from '@xyflow/react';
import { cn } from '@imake/ui';
import {
  normalizeRoutePoints,
  type ShopfloorEdgeData,
  type ShopfloorRoutePoint,
} from './design-board.js';

export type ShopfloorEdgeRouteData = ShopfloorEdgeData & {
  lane?: number;
  onLabelOffsetChange?: (offset: number) => void;
  onLabelClick?: () => void;
  onRoutePointsChange?: (points: ShopfloorRoutePoint[]) => void;
};

/** Half of the port circle, so the stroke meets the rim instead of the center. */
const PORT_RADIUS = 8;

export const FLOW_EDGE_TYPE = 'shopfloor';

export const FLOW_EDGE_STYLE: Edge['style'] = {
  stroke: 'var(--color-brand)',
  strokeWidth: 2.25,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
};

export const FLOW_EDGE_SELECTED_STYLE: Edge['style'] = {
  stroke: 'var(--color-brand-strong)',
  strokeWidth: 3.25,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
};

export function clampLabelOffset(value: number) {
  return Math.min(0.92, Math.max(0.08, value));
}

function portEnds(sourceX: number, sourceY: number, targetX: number, targetY: number) {
  return {
    start: { x: sourceX + PORT_RADIUS, y: sourceY },
    end: { x: targetX - PORT_RADIUS, y: targetY },
  };
}

function smoothCubic(
  start: ShopfloorRoutePoint,
  end: ShopfloorRoutePoint,
  lane = 0,
): string {
  const dx = end.x - start.x;
  const span = Math.max(40, Math.abs(dx));
  const stub = Math.min(84, Math.max(32, span * 0.42)) + lane * 6;
  const out = dx > 56 ? Math.min(stub, dx * 0.48) : Math.max(36, stub * 0.7);
  const inn = dx > 56 ? Math.min(stub, dx * 0.48) : Math.max(36, stub * 0.7);
  return `M ${start.x} ${start.y} C ${start.x + out} ${start.y} ${end.x - inn} ${end.y} ${end.x} ${end.y}`;
}

/** Back-links leave to the right and return from the left, bowing under the nodes. */
function smoothDetour(
  start: ShopfloorRoutePoint,
  end: ShopfloorRoutePoint,
  lane = 0,
): string {
  const span = Math.max(120, Math.abs(end.x - start.x));
  const drop = Math.max(88, span * 0.34) + lane * 32;
  const bow = {
    x: (start.x + end.x) / 2,
    y: Math.max(start.y, end.y) + drop,
  };
  return smoothThrough(start, [bow], end);
}

function hugsChord(
  points: ShopfloorRoutePoint[],
  start: ShopfloorRoutePoint,
  end: ShopfloorRoutePoint,
) {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const len2 = dx * dx + dy * dy || 1;
  return points.every((point) => {
    const t = Math.min(1, Math.max(0, ((point.x - start.x) * dx + (point.y - start.y) * dy) / len2));
    return Math.hypot(point.x - (start.x + t * dx), point.y - (start.y + t * dy)) < 48;
  });
}
function defaultConnectorPath(
  start: ShopfloorRoutePoint,
  end: ShopfloorRoutePoint,
  lane = 0,
): string {
  if (end.x < start.x - 24) return smoothDetour(start, end, lane);
  return smoothCubic(start, end, lane);
}

type FlowRect = { left: number; top: number; right: number; bottom: number };

/** Keep the default stroke this far from every other element on the board. */
const NODE_CLEARANCE = 22;

function inflateRect(rect: FlowRect, by: number): FlowRect {
  return { left: rect.left - by, top: rect.top - by, right: rect.right + by, bottom: rect.bottom + by };
}

function pointInRect(x: number, y: number, rect: FlowRect) {
  return x > rect.left && x < rect.right && y > rect.top && y < rect.bottom;
}

/** Sample the real (rounded) curve, not just its guide points, against element boxes. */
function pathHitsRects(pathD: string, rects: FlowRect[]) {
  if (rects.length === 0) return false;
  const el = createSvgPath(pathD);
  const length = el.getTotalLength();
  if (length <= 0) return false;
  const steps = Math.max(32, Math.ceil(length / 4));
  for (let i = 0; i <= steps; i += 1) {
    const point = el.getPointAtLength((i / steps) * length);
    if (rects.some((rect) => pointInRect(point.x, point.y, rect))) return true;
  }
  return false;
}

function svgPathLength(pathD: string) {
  try {
    return createSvgPath(pathD).getTotalLength();
  } catch {
    return Number.POSITIVE_INFINITY;
  }
}

function horizontalHits(y: number, x1: number, x2: number, rect: FlowRect) {
  return (
    y > rect.top &&
    y < rect.bottom &&
    rect.right > Math.min(x1, x2) &&
    rect.left < Math.max(x1, x2)
  );
}

function verticalHits(x: number, y1: number, y2: number, rect: FlowRect) {
  return (
    x > rect.left &&
    x < rect.right &&
    rect.bottom > Math.min(y1, y2) &&
    rect.top < Math.max(y1, y2)
  );
}

/**
 * Guide points for a rounded route that leaves OUT, travels in a clear
 * corridor below (or above) every element, then enters IN from the left.
 * Corridor lines are pushed past each element box they would cross, so the
 * run never has to pass through a node to reach the other side.
 */
function corridorKnots(
  start: ShopfloorRoutePoint,
  end: ShopfloorRoutePoint,
  rects: FlowRect[],
  side: 'below' | 'above',
  grow: number,
  lane = 0,
): ShopfloorRoutePoint[] {
  const laneShift = lane * 26;
  let xRight = start.x + 46 + grow;
  let xLeft = end.x - 46 - grow;
  let corridorY =
    side === 'below'
      ? Math.max(start.y, end.y) + 76 + grow + laneShift
      : Math.min(start.y, end.y) - 76 - grow - laneShift;

  // A forward link can share one vertical trunk when the ports are close.
  if (end.x > start.x && xRight >= xLeft) {
    const midX = (start.x + end.x) / 2;
    xRight = midX;
    xLeft = midX;
  }

  for (let iteration = 0; iteration < 28; iteration += 1) {
    let changed = false;
    for (const raw of rects) {
      const rect = inflateRect(raw, NODE_CLEARANCE);
      if (horizontalHits(corridorY, xLeft, xRight, rect)) {
        corridorY = side === 'below' ? rect.bottom + 4 : rect.top - 4;
        changed = true;
      }
      if (verticalHits(xRight, start.y, corridorY, rect)) {
        const next = rect.right + 4;
        if (next > xRight) {
          xRight = next;
          changed = true;
        }
      }
      if (verticalHits(xLeft, end.y, corridorY, rect)) {
        const next = rect.left - 4;
        if (next < xLeft) {
          xLeft = next;
          changed = true;
        }
      }
      // Leave OUT / enter IN in front of a neighbouring element, not through it.
      if (horizontalHits(start.y, start.x, xRight, rect)) {
        const next = rect.left - 4;
        if (next > start.x + 20 && next < xRight) {
          xRight = next;
          changed = true;
        }
      }
      if (horizontalHits(end.y, xLeft, end.x, rect)) {
        const next = rect.right + 4;
        if (next < end.x - 20 && next > xLeft) {
          xLeft = next;
          changed = true;
        }
      }
    }
    if (!changed) break;
  }

  const knots: ShopfloorRoutePoint[] = [{ x: xRight, y: start.y }];
  if (Math.abs(corridorY - start.y) > 70) {
    knots.push({ x: xRight, y: (start.y + corridorY) / 2 });
  }
  knots.push({ x: xRight, y: corridorY });
  if (Math.abs(xLeft - xRight) > 70) {
    knots.push({ x: (xRight + xLeft) / 2, y: corridorY });
  }
  knots.push({ x: xLeft, y: corridorY });
  if (Math.abs(end.y - corridorY) > 70) {
    knots.push({ x: xLeft, y: (end.y + corridorY) / 2 });
  }
  knots.push({ x: xLeft, y: end.y });

  return knots.filter(
    (point, index) =>
      index === 0 ||
      Math.hypot(point.x - knots[index - 1]!.x, point.y - knots[index - 1]!.y) > 6,
  );
}

function nodeFlowRect(node: Node): FlowRect {
  const internal = node as unknown as {
    internals?: { positionAbsolute?: { x: number; y: number } };
  };
  const position = internal.internals?.positionAbsolute ?? node.position;
  const width =
    node.measured?.width ?? node.width ?? (node.type === 'workstation' || !node.type ? 184 : 148);
  const height = node.measured?.height ?? node.height ?? 64;
  return {
    left: position.x,
    top: position.y,
    right: position.x + width,
    bottom: position.y + height,
  };
}

/** One cubic into the bow and one out, with a shared tangent so the join stays smooth. */
function smoothBow(
  start: ShopfloorRoutePoint,
  bow: ShopfloorRoutePoint,
  end: ShopfloorRoutePoint,
): string {
  return smoothThrough(start, [bow], end);
}

const MAX_HANDLES = 8;

function insertHandle(
  points: ShopfloorRoutePoint[],
  at: ShopfloorRoutePoint,
  start: ShopfloorRoutePoint,
  end: ShopfloorRoutePoint,
): ShopfloorRoutePoint[] {
  const knots = [start, ...points, end];
  let segment = 0;
  let best = Number.POSITIVE_INFINITY;
  for (let i = 0; i < knots.length - 1; i += 1) {
    const a = knots[i]!;
    const b = knots[i + 1]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len2 = dx * dx + dy * dy || 1;
    const t = Math.min(1, Math.max(0, ((at.x - a.x) * dx + (at.y - a.y) * dy) / len2));
    const dist = (a.x + dx * t - at.x) ** 2 + (a.y + dy * t - at.y) ** 2;
    if (dist < best) {
      best = dist;
      segment = i;
    }
  }
  const next = points.map((point) => ({ ...point }));
  next.splice(segment, 0, at);
  return next.slice(0, MAX_HANDLES);
}

/** Curve through interior points. Ends stay horizontal at the ports. */
function smoothThrough(
  start: ShopfloorRoutePoint,
  knots: ShopfloorRoutePoint[],
  end: ShopfloorRoutePoint,
): string {
  const points = [start, ...knots, end];
  const tangents = points.map((point, index) => {
    if (index === 0 || index === points.length - 1) return { x: 1, y: 0 };
    const prev = points[index - 1]!;
    const next = points[index + 1]!;
    const tx = next.x - prev.x;
    const ty = next.y - prev.y;
    const len = Math.hypot(tx, ty) || 1;
    return { x: tx / len, y: ty / len };
  });

  let d = `M ${start.x} ${start.y}`;
  for (let i = 0; i < points.length - 1; i += 1) {
    const a = points[i]!;
    const b = points[i + 1]!;
    const dist = Math.hypot(b.x - a.x, b.y - a.y);
    const tension = Math.min(120, Math.max(18, dist * 0.42));
    const ta = tangents[i]!;
    const tb = tangents[i + 1]!;
    const c1 =
      i === 0
        ? { x: a.x + Math.min(64, tension), y: a.y }
        : { x: a.x + ta.x * tension, y: a.y + ta.y * tension };
    const c2 =
      i === points.length - 2
        ? { x: b.x - Math.min(64, tension), y: b.y }
        : { x: b.x - tb.x * tension, y: b.y - tb.y * tension };
    d += ` C ${c1.x} ${c1.y} ${c2.x} ${c2.y} ${b.x} ${b.y}`;
  }
  return d;
}

function createSvgPath(pathD: string) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  el.setAttribute('d', pathD);
  return el;
}

function pointAlongPath(pathD: string, t: number): { x: number; y: number } {
  const el = createSvgPath(pathD);
  const length = el.getTotalLength();
  if (length <= 0) return { x: 0, y: 0 };
  const point = el.getPointAtLength(clampLabelOffset(t) * length);
  return { x: point.x, y: point.y };
}

function closestOffsetOnPath(pathD: string, x: number, y: number): number {
  const el = createSvgPath(pathD);
  const length = el.getTotalLength();
  if (length <= 0) return 0.5;
  const steps = Math.max(48, Math.ceil(length / 3));
  let bestT = 0.5;
  let bestDist = Number.POSITIVE_INFINITY;
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const point = el.getPointAtLength(t * length);
    const dist = (point.x - x) ** 2 + (point.y - y) ** 2;
    if (dist < bestDist) {
      bestDist = dist;
      bestT = t;
    }
  }
  return clampLabelOffset(bestT);
}

export function ShopfloorFlowEdge({
  id,
  source,
  target,
  sourceX,
  sourceY,
  targetX,
  targetY,
  style,
  markerEnd,
  label,
  selected,
  data,
}: EdgeProps<Edge<ShopfloorEdgeRouteData>>) {
  const { screenToFlowPosition } = useReactFlow();
  const flowNodes = useNodes();
  const [draggingLabel, setDraggingLabel] = useState(false);
  const [draggingIndex, setDraggingIndex] = useState<number | null>(null);
  const [liveHandles, setLiveHandles] = useState<ShopfloorRoutePoint[] | undefined>(undefined);
  const pathRef = useRef('');
  const handlesRef = useRef<ShopfloorRoutePoint[]>([]);
  const defaultKnotsRef = useRef<ShopfloorRoutePoint[]>([]);
  const onLabelOffsetChangeRef = useRef(data?.onLabelOffsetChange);
  const onLabelClickRef = useRef(data?.onLabelClick);
  const onRoutePointsChangeRef = useRef(data?.onRoutePointsChange);
  onLabelOffsetChangeRef.current = data?.onLabelOffsetChange;
  onLabelClickRef.current = data?.onLabelClick;
  onRoutePointsChangeRef.current = data?.onRoutePointsChange;

  const lane = Number(data?.lane ?? 0);
  const ends = useMemo(
    () => portEnds(sourceX, sourceY, targetX, targetY),
    [sourceX, sourceY, targetX, targetY],
  );
  const savedKey = data?.routePoints;
  const savedPoints = normalizeRoutePoints(savedKey);
  const backward = ends.end.x < ends.start.x - 24;
  const autoDetour =
    backward &&
    (savedPoints == null || savedPoints.length === 0 || hugsChord(savedPoints, ends.start, ends.end));
  const boardRects = useMemo(() => {
    let sourceRect: FlowRect | null = null;
    let targetRect: FlowRect | null = null;
    const obstacles: FlowRect[] = [];
    for (const node of flowNodes) {
      const rect = nodeFlowRect(node);
      if (node.id === source) sourceRect = rect;
      else if (node.id === target) targetRect = rect;
      else obstacles.push(rect);
    }
    return {
      corridorRects: [
        ...obstacles,
        ...(sourceRect ? [sourceRect] : []),
        ...(targetRect ? [targetRect] : []),
      ],
      // Other elements get a safety margin; the linked elements are checked
      // against their exact box so a port can still leave/enter cleanly.
      verifyRects: [
        ...obstacles.map((rect) => inflateRect(rect, 10)),
        ...(sourceRect ? [sourceRect] : []),
        ...(targetRect ? [targetRect] : []),
      ],
    };
  }, [flowNodes, source, target]);

  const routed = useMemo<{ path: string; knots: ShopfloorRoutePoint[] }>(() => {
    if (!autoDetour && savedPoints?.length === 1) {
      return { path: smoothBow(ends.start, savedPoints[0]!, ends.end), knots: savedPoints };
    }
    if (!autoDetour && savedPoints && savedPoints.length > 1) {
      return { path: smoothThrough(ends.start, savedPoints, ends.end), knots: savedPoints };
    }

    const direct = defaultConnectorPath(ends.start, ends.end, lane);
    if (!pathHitsRects(direct, boardRects.verifyRects)) {
      return { path: direct, knots: [] };
    }

    // The plain curve would cross an element: reroute in a clear corridor
    // below or above every element, choosing the shorter route that the
    // sampled rounded curve can travel without touching any box.
    const candidates: Array<{ path: string; knots: ShopfloorRoutePoint[]; score: number }> = [];
    for (const side of ['below', 'above'] as const) {
      for (const grow of [0, 36, 76]) {
        const knots = corridorKnots(
          ends.start,
          ends.end,
          boardRects.corridorRects,
          side,
          grow,
          lane,
        );
        const candidatePath = smoothThrough(ends.start, knots, ends.end);
        if (!pathHitsRects(candidatePath, boardRects.verifyRects)) {
          candidates.push({
            path: candidatePath,
            knots,
            score: svgPathLength(candidatePath) + (side === 'above' ? 48 : 0),
          });
          break;
        }
      }
    }
    if (candidates.length > 0) {
      candidates.sort((a, b) => a.score - b.score);
      return candidates[0]!;
    }

    const knots = corridorKnots(ends.start, ends.end, boardRects.corridorRects, 'below', 116, lane);
    return { path: smoothThrough(ends.start, knots, ends.end), knots };
  }, [autoDetour, boardRects, ends.end, ends.start, lane, savedPoints]);
  const basePath = routed.path;
  const savedHandles = useMemo(() => {
    if (autoDetour || savedPoints == null) return [];
    return savedPoints.slice(0, MAX_HANDLES);
  }, [autoDetour, savedPoints]);
  // When selected, every line exposes drag handles: the saved points, the
  // auto-routed corridor's shaping points, or one midpoint on a plain curve.
  const handles =
    liveHandles ??
    (savedHandles.length > 0
      ? savedHandles
      : routed.knots.length > 0
        ? routed.knots.slice(0, MAX_HANDLES)
        : [pointAlongPath(basePath, 0.5)]);
  handlesRef.current = handles;
  defaultKnotsRef.current = routed.knots;
  const usingDefault = (savedPoints == null || autoDetour) && liveHandles == null;
  const path = useMemo(
    () =>
      usingDefault || handles.length === 0
        ? basePath
        : smoothThrough(ends.start, handles, ends.end),
    [basePath, ends.end, ends.start, handles, usingDefault],
  );
  pathRef.current = path;

  const labelText = typeof label === 'string' ? label : '';
  const labelT =
    typeof data?.labelOffset === 'number' && Number.isFinite(data.labelOffset)
      ? clampLabelOffset(data.labelOffset)
      : 0.5;
  const labelPoint = useMemo(() => pointAlongPath(path, labelT), [path, labelT]);
  const showHandle = selected || draggingIndex != null;

  const onHandlePointerDown = useCallback(
    (index: number, event: ReactPointerEvent<HTMLDivElement>) => {
      if (event.button !== 0) return;
      event.preventDefault();
      event.stopPropagation();
      const target = event.currentTarget;
      target.setPointerCapture(event.pointerId);
      setDraggingIndex(index);

      const move = (clientX: number, clientY: number) => {
        const flow = screenToFlowPosition({ x: clientX, y: clientY });
        const next = handlesRef.current.map((point) => ({ ...point }));
        if (!next[index]) return;
        next[index] = flow;
        handlesRef.current = next;
        setLiveHandles(next);
        onRoutePointsChangeRef.current?.(next);
      };
      move(event.clientX, event.clientY);

      const onPointerMove = (next: PointerEvent) => {
        next.preventDefault();
        move(next.clientX, next.clientY);
      };
      const onPointerUp = (next: PointerEvent) => {
        next.preventDefault();
        try {
          target.releasePointerCapture(next.pointerId);
        } catch {
          /* already released */
        }
        target.removeEventListener('pointermove', onPointerMove);
        target.removeEventListener('pointerup', onPointerUp);
        target.removeEventListener('pointercancel', onPointerUp);
        setDraggingIndex(null);
      };

      target.addEventListener('pointermove', onPointerMove);
      target.addEventListener('pointerup', onPointerUp);
      target.addEventListener('pointercancel', onPointerUp);
    },
    [screenToFlowPosition],
  );

  const onHandleDoubleClick = useCallback(
    (index: number, event: ReactMouseEvent<HTMLDivElement>) => {
      event.preventDefault();
      event.stopPropagation();
      const next = handlesRef.current.filter((_, pointIndex) => pointIndex !== index);
      handlesRef.current = next;
      setLiveHandles(next);
      onRoutePointsChangeRef.current?.(next);
    },
    [],
  );

  const onPathDoubleClick = useCallback(
    (event: ReactMouseEvent<SVGPathElement>) => {
      event.preventDefault();
      event.stopPropagation();
      if (handlesRef.current.length >= MAX_HANDLES) return;
      const flow = screenToFlowPosition({ x: event.clientX, y: event.clientY });
      const at = pointAlongPath(
        pathRef.current,
        closestOffsetOnPath(pathRef.current, flow.x, flow.y),
      );
      // Seed from the auto-routed corridor so a first handle keeps the
      // element-avoiding shape instead of snapping back across a node.
      const baseHandles =
        handlesRef.current.length > 0 ? handlesRef.current : defaultKnotsRef.current;
      const next = insertHandle(baseHandles, at, ends.start, ends.end);
      handlesRef.current = next;
      setLiveHandles(next);
      onRoutePointsChangeRef.current?.(next);
    },
    [ends.end, ends.start, screenToFlowPosition],
  );

  // Dragging the selected line itself bends it: grab an existing nearby
  // handle, or create one where the line was grabbed, then follow the mouse.
  const onPathPointerDown = useCallback(
    (event: ReactPointerEvent<SVGPathElement>) => {
      if (event.button !== 0 || !selected) return;
      event.preventDefault();
      event.stopPropagation();
      const target = event.currentTarget;
      target.setPointerCapture(event.pointerId);
      const originX = event.clientX;
      const originY = event.clientY;
      let dragIndex: number | null = null;

      const move = (clientX: number, clientY: number) => {
        const flow = screenToFlowPosition({ x: clientX, y: clientY });
        if (dragIndex == null) {
          if (Math.hypot(clientX - originX, clientY - originY) < 4) return;
          const at = pointAlongPath(
            pathRef.current,
            closestOffsetOnPath(pathRef.current, flow.x, flow.y),
          );
          let nearest = -1;
          let nearestDist = Number.POSITIVE_INFINITY;
          handlesRef.current.forEach((point, index) => {
            const dist = Math.hypot(point.x - at.x, point.y - at.y);
            if (dist < nearestDist) {
              nearestDist = dist;
              nearest = index;
            }
          });
          if (nearest >= 0 && nearestDist < 30) {
            dragIndex = nearest;
          } else {
            if (handlesRef.current.length >= MAX_HANDLES) return;
            const baseHandles =
              handlesRef.current.length > 0 ? handlesRef.current : defaultKnotsRef.current;
            const inserted = insertHandle(baseHandles, at, ends.start, ends.end);
            const insertedIndex = inserted.findIndex(
              (point) => point.x === at.x && point.y === at.y,
            );
            if (insertedIndex < 0) return;
            dragIndex = insertedIndex;
            handlesRef.current = inserted;
            setLiveHandles(inserted);
            onRoutePointsChangeRef.current?.(inserted);
          }
          setDraggingIndex(dragIndex);
          return;
        }
        const next = handlesRef.current.map((point) => ({ ...point }));
        if (!next[dragIndex]) return;
        next[dragIndex] = flow;
        handlesRef.current = next;
        setLiveHandles(next);
        onRoutePointsChangeRef.current?.(next);
      };

      const onPointerMove = (next: PointerEvent) => {
        next.preventDefault();
        move(next.clientX, next.clientY);
      };
      const finish = (next: PointerEvent) => {
        next.preventDefault();
        try {
          target.releasePointerCapture(next.pointerId);
        } catch {
          /* already released */
        }
        target.removeEventListener('pointermove', onPointerMove);
        target.removeEventListener('pointerup', finish);
        target.removeEventListener('pointercancel', finish);
        setDraggingIndex(null);
      };

      target.addEventListener('pointermove', onPointerMove);
      target.addEventListener('pointerup', finish);
      target.addEventListener('pointercancel', finish);
    },
    [ends.end, ends.start, screenToFlowPosition, selected],
  );

  const onLabelPointerDown = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (event.button !== 0) return;
      event.preventDefault();
      event.stopPropagation();
      const target = event.currentTarget;
      target.setPointerCapture(event.pointerId);
      setDraggingLabel(true);

      const originX = event.clientX;
      const originY = event.clientY;
      let dragged = false;

      const move = (clientX: number, clientY: number) => {
        if (Math.hypot(clientX - originX, clientY - originY) < 4) return;
        dragged = true;
        const flow = screenToFlowPosition({ x: clientX, y: clientY });
        onLabelOffsetChangeRef.current?.(closestOffsetOnPath(pathRef.current, flow.x, flow.y));
      };

      const onPointerMove = (next: PointerEvent) => {
        next.preventDefault();
        move(next.clientX, next.clientY);
      };
      const finish = (next: PointerEvent, cancelled: boolean) => {
        next.preventDefault();
        try {
          target.releasePointerCapture(next.pointerId);
        } catch {
          /* already released */
        }
        target.removeEventListener('pointermove', onPointerMove);
        target.removeEventListener('pointerup', onPointerUp);
        target.removeEventListener('pointercancel', onPointerCancel);
        setDraggingLabel(false);
        if (!cancelled && !dragged) onLabelClickRef.current?.();
      };
      const onPointerUp = (next: PointerEvent) => finish(next, false);
      const onPointerCancel = (next: PointerEvent) => finish(next, true);

      target.addEventListener('pointermove', onPointerMove);
      target.addEventListener('pointerup', onPointerUp);
      target.addEventListener('pointercancel', onPointerCancel);
    },
    [screenToFlowPosition],
  );

  const stroke = selected
    ? 'var(--color-brand-strong)'
    : String(style?.stroke ?? 'var(--color-brand)');
  const strokeWidth = selected ? 3 : Number(style?.strokeWidth ?? 2.25);

  return (
    <>
      {selected ? (
        <BaseEdge
          id={`${id}-halo`}
          path={path}
          interactionWidth={0}
          style={{
            stroke: 'var(--color-surface)',
            strokeWidth: 6,
            strokeLinecap: 'round',
            strokeLinejoin: 'round',
            opacity: 0.95,
          }}
        />
      ) : null}
      <BaseEdge
        id={id}
        path={path}
        markerEnd={markerEnd}
        interactionWidth={0}
        style={{
          ...FLOW_EDGE_STYLE,
          ...style,
          stroke,
          strokeWidth,
        }}
      />
      <path
        d={path}
        fill="none"
        stroke="transparent"
        strokeWidth={28}
        className="react-flow__edge-interaction"
        style={{ cursor: selected ? 'grab' : undefined, touchAction: 'none' }}
        onPointerDown={onPathPointerDown}
        onDoubleClick={onPathDoubleClick}
      />
      <EdgeLabelRenderer>
        {showHandle
          ? handles.map((point, index) => (
              <div
                key={`${id}-handle-${index}`}
                className={cn(
                  'nodrag nopan absolute h-3.5 w-3.5 rounded-full border-2 border-[var(--color-brand)] bg-white shadow-[0_1px_4px_rgb(15_23_42_/_0.22)]',
                  draggingIndex === index ? 'cursor-grabbing' : 'cursor-grab',
                )}
                style={{
                  transform: `translate(-50%, -50%) translate(${point.x}px, ${point.y}px)`,
                  pointerEvents: 'all',
                  zIndex: 1002,
                  touchAction: 'none',
                }}
                title="Drag to shape. Double-click to remove."
                onPointerDown={(event) => onHandlePointerDown(index, event)}
                onDoubleClick={(event) => onHandleDoubleClick(index, event)}
                onClick={(event) => event.stopPropagation()}
              />
            ))
          : null}
        {labelText ? (
          <div
            className={cn(
              'nodrag nopan rounded-md border-2 border-[var(--color-surface)] px-2.5 py-1 text-[11px] font-bold leading-none text-white',
              'shadow-[0_1px_2px_rgb(15_23_42_/_0.16),0_0_0_1px_rgb(15_23_42_/_0.04)]',
              selected || draggingLabel ? 'bg-[var(--color-brand-strong)]' : 'bg-[var(--color-brand)]',
              draggingLabel ? 'cursor-grabbing' : 'cursor-pointer',
            )}
            style={{
              position: 'absolute',
              transform: `translate(-50%, -50%) translate(${labelPoint.x}px, ${labelPoint.y}px)`,
              pointerEvents: 'all',
              zIndex: 1000,
              userSelect: 'none',
              touchAction: 'none',
            }}
            title="Click to edit QC gates. Drag to move along the line."
            onPointerDown={onLabelPointerDown}
            onClick={(event) => event.stopPropagation()}
            onDoubleClick={(event) => event.stopPropagation()}
          >
            {labelText}
          </div>
        ) : null}
      </EdgeLabelRenderer>
    </>
  );
}
