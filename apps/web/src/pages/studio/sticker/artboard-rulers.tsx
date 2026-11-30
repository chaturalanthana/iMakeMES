import { useEffect, useState, type RefObject } from 'react';
import { cn } from '@imake/ui';
import {
  buildRulerTicks,
  estimateRulerPxPerUnit,
  formatRulerLabel,
  mapArtboardBoxToPageInches,
  readStoredRulerUnit,
  rulerLength,
  storeRulerUnit,
  type RulerTick,
  type RulerUnit,
} from './artboard-ruler.js';

type Cursor = { x: number; y: number };
type SelectedBox = { x: number; y: number; w: number; h: number };

export function ArtboardRulers({
  frameRef,
  widthIn,
  heightIn,
  pad,
  selected,
  view,
}: {
  frameRef: RefObject<HTMLDivElement | null>;
  widthIn: number;
  heightIn: number;
  pad: { leftPct: number; topPct: number; rightPct: number; bottomPct: number };
  selected?: SelectedBox | null;
  view: { zoom: number; x: number; y: number };
}) {
  const [unit, setUnit] = useState<RulerUnit>(readStoredRulerUnit);
  const [cursor, setCursor] = useState<Cursor | null>(null);

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return undefined;
    const onMove = (event: PointerEvent) => {
      const rect = frame.getBoundingClientRect();
      setCursor({ x: event.clientX - rect.left, y: event.clientY - rect.top });
    };
    const onLeave = () => setCursor(null);
    frame.addEventListener('pointermove', onMove);
    frame.addEventListener('pointerleave', onLeave);
    return () => {
      frame.removeEventListener('pointermove', onMove);
      frame.removeEventListener('pointerleave', onLeave);
    };
  }, [frameRef]);

  const lengthX = rulerLength(widthIn, unit);
  const lengthY = rulerLength(heightIn, unit);
  const pxPerUnit = estimateRulerPxPerUnit(view.zoom, unit);
  const ticksX = buildRulerTicks(lengthX, pxPerUnit, unit);
  const ticksY = buildRulerTicks(lengthY, pxPerUnit, unit);
  const selectedIn = selected ? mapArtboardBoxToPageInches(selected, pad, widthIn, heightIn) : null;

  return (
    <div className="ibilz-sticker__rulers">
      <button
        type="button"
        className="ibilz-sticker__ruler-corner"
        title="Switch ruler units"
        aria-label={`Ruler units, ${unit === 'in' ? 'inches' : 'millimetres'}. Click to switch.`}
        onPointerDown={(event) => event.stopPropagation()}
        onClick={() =>
          setUnit((current) => {
            const next = current === 'in' ? 'mm' : 'in';
            storeRulerUnit(next);
            return next;
          })
        }
      >
        {unit}
      </button>
      <RulerBar
        axis="h"
        length={lengthX}
        ticks={ticksX}
        unit={unit}
        cursor={cursor?.x}
        span={
          selectedIn
            ? { start: selectedIn.x, size: selectedIn.w, pageIn: widthIn }
            : null
        }
      />
      <RulerBar
        axis="v"
        length={lengthY}
        ticks={ticksY}
        unit={unit}
        cursor={cursor?.y}
        span={
          selectedIn
            ? { start: selectedIn.y, size: selectedIn.h, pageIn: heightIn }
            : null
        }
      />
    </div>
  );
}

function RulerBar({
  axis,
  length,
  ticks,
  unit,
  cursor,
  span,
}: {
  axis: 'h' | 'v';
  length: number;
  ticks: RulerTick[];
  unit: RulerUnit;
  cursor?: number;
  span: { start: number; size: number; pageIn: number } | null;
}) {
  const startKey = axis === 'h' ? 'left' : 'top';
  const sizeKey = axis === 'h' ? 'width' : 'height';

  return (
    <div className={cn('ibilz-sticker__ruler', `ibilz-sticker__ruler--${axis}`)} aria-hidden>
      <div className={cn('ibilz-sticker__ruler-page', `ibilz-sticker__ruler-page--${axis}`)}>
        {span && span.pageIn > 0 ? (
          <span
            className="ibilz-sticker__ruler-span"
            style={{
              [startKey]: `${(span.start / span.pageIn) * 100}%`,
              [sizeKey]: `${Math.max(0.5, (span.size / span.pageIn) * 100)}%`,
            }}
          />
        ) : null}
        {ticks.map((tick) => (
          <span
            key={`${axis}-${tick.value}`}
            className={cn('ibilz-sticker__ruler-tick', `is-${tick.kind}`)}
            style={{ [startKey]: `${length > 0 ? (tick.value / length) * 100 : 0}%` }}
          >
            {tick.kind === 'label' ? (
              <span className="ibilz-sticker__ruler-label">{formatRulerLabel(tick.value, unit)}</span>
            ) : null}
          </span>
        ))}
      </div>
      {cursor != null ? (
        <span className="ibilz-sticker__ruler-cursor" style={{ [startKey]: cursor }} />
      ) : null}
    </div>
  );
}
