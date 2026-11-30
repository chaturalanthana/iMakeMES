import { useEffect, useRef, useState } from 'react';
import { cn } from '@imake/ui';
import {
  STICKER_SIZE_PRESETS,
  formatStickerSize,
  inchesToUnit,
  resolveDesignPadding,
  unitToInches,
  type StickerPadInches,
  type StickerPadSide,
  type StickerPagePatch,
  type StickerSizeUnit,
} from './sticker-design.js';

const PAD_SIDES: Array<{ side: StickerPadSide; label: string }> = [
  { side: 'top', label: 'Top' },
  { side: 'bottom', label: 'Bottom' },
  { side: 'left', label: 'Left' },
  { side: 'right', label: 'Right' },
];

function padsEqual(pad: StickerPadInches) {
  return [pad.right, pad.bottom, pad.left].every((value) => Math.abs(value - pad.top) < 1e-6);
}

function UnitToggle({
  unit,
  label,
  onChange,
}: {
  unit: StickerSizeUnit;
  label: string;
  onChange: (next: StickerSizeUnit) => void;
}) {
  return (
    <div className="ibilz-sticker-size__units" role="group" aria-label={label}>
      <button type="button" className={cn(unit === 'in' && 'is-active')} onClick={() => onChange('in')}>
        Inches
      </button>
      <button type="button" className={cn(unit === 'mm' && 'is-active')} onClick={() => onChange('mm')}>
        mm
      </button>
    </div>
  );
}

export function StickerSizePopover({
  widthIn,
  heightIn,
  pad,
  disabled,
  align = 'left',
  id,
  presets = STICKER_SIZE_PRESETS,
  dialogLabel = 'Sticker size',
  onChange,
}: {
  widthIn: number;
  heightIn: number;
  pad?: Partial<StickerPadInches>;
  disabled?: boolean;
  align?: 'left' | 'stretch';
  id?: string;
  presets?: ReadonlyArray<{ id: string; label: string; widthIn: number; heightIn: number }>;
  dialogLabel?: string;
  onChange: (size: StickerPagePatch) => void;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const resolvedPad = resolveDesignPadding({
    padTopIn: pad?.top,
    padRightIn: pad?.right,
    padBottomIn: pad?.bottom,
    padLeftIn: pad?.left,
  });
  const [open, setOpen] = useState(false);
  const [unit, setUnit] = useState<StickerSizeUnit>('in');
  const [padUnit, setPadUnit] = useState<StickerSizeUnit>('mm');
  const [width, setWidth] = useState(() => inchesToUnit(widthIn, 'in'));
  const [height, setHeight] = useState(() => inchesToUnit(heightIn, 'in'));
  const [pads, setPads] = useState(() => ({
    top: inchesToUnit(resolvedPad.top, 'mm'),
    right: inchesToUnit(resolvedPad.right, 'mm'),
    bottom: inchesToUnit(resolvedPad.bottom, 'mm'),
    left: inchesToUnit(resolvedPad.left, 'mm'),
  }));
  const [linked, setLinked] = useState(() => padsEqual(resolvedPad));

  useEffect(() => {
    if (open) return;
    setWidth(inchesToUnit(widthIn, unit));
    setHeight(inchesToUnit(heightIn, unit));
    setPads({
      top: inchesToUnit(resolvedPad.top, padUnit),
      right: inchesToUnit(resolvedPad.right, padUnit),
      bottom: inchesToUnit(resolvedPad.bottom, padUnit),
      left: inchesToUnit(resolvedPad.left, padUnit),
    });
    setLinked(padsEqual(resolvedPad));
  }, [
    heightIn,
    open,
    padUnit,
    resolvedPad.bottom,
    resolvedPad.left,
    resolvedPad.right,
    resolvedPad.top,
    unit,
    widthIn,
  ]);

  useEffect(() => {
    if (!open) return undefined;
    const onPointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('pointerdown', onPointer);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onPointer);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const padPatch = (next: StickerPadInches): StickerPagePatch => ({
    padTopIn: next.top,
    padRightIn: next.right,
    padBottomIn: next.bottom,
    padLeftIn: next.left,
  });

  const apply = (close = false) => {
    const nextW = unitToInches(width, unit);
    const nextH = unitToInches(height, unit);
    const nextPad = {
      top: unitToInches(pads.top, padUnit, true),
      right: unitToInches(pads.right, padUnit, true),
      bottom: unitToInches(pads.bottom, padUnit, true),
      left: unitToInches(pads.left, padUnit, true),
    };
    const { top, right, bottom, left } = nextPad;
    if (nextW == null || nextH == null || top == null || right == null || bottom == null || left == null) {
      return false;
    }
    onChange({ widthIn: nextW, heightIn: nextH, ...padPatch({ top, right, bottom, left }) });
    if (close) setOpen(false);
    return true;
  };

  const applyPad = (side: StickerPadSide, value: string) => {
    const inches = unitToInches(value, padUnit, true);
    const nextPads = linked
      ? { top: value, right: value, bottom: value, left: value }
      : { ...pads, [side]: value };
    setPads(nextPads);
    if (inches == null) return;
    const next = linked
      ? { top: inches, right: inches, bottom: inches, left: inches }
      : { ...resolvedPad, [side]: inches };
    onChange({ widthIn, heightIn, ...padPatch(next) });
  };

  const switchUnit = (next: StickerSizeUnit) => {
    const currentW = unitToInches(width, unit) ?? widthIn;
    const currentH = unitToInches(height, unit) ?? heightIn;
    setUnit(next);
    setWidth(inchesToUnit(currentW, next));
    setHeight(inchesToUnit(currentH, next));
  };

  const switchPadUnit = (next: StickerSizeUnit) => {
    const currentPad = {
      top: unitToInches(pads.top, padUnit, true) ?? resolvedPad.top,
      right: unitToInches(pads.right, padUnit, true) ?? resolvedPad.right,
      bottom: unitToInches(pads.bottom, padUnit, true) ?? resolvedPad.bottom,
      left: unitToInches(pads.left, padUnit, true) ?? resolvedPad.left,
    };
    setPadUnit(next);
    setPads({
      top: inchesToUnit(currentPad.top, next),
      right: inchesToUnit(currentPad.right, next),
      bottom: inchesToUnit(currentPad.bottom, next),
      left: inchesToUnit(currentPad.left, next),
    });
  };

  return (
    <div ref={rootRef} className={cn('ibilz-sticker-size', align === 'stretch' && 'is-stretch')}>
      <button
        type="button"
        id={id}
        className="ibilz-sticker-size__trigger"
        disabled={disabled}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((value) => !value)}
      >
        {formatStickerSize(widthIn, heightIn)}
        <span aria-hidden>▾</span>
      </button>
      {open ? (
        <div className="ibilz-sticker-size__pop" role="dialog" aria-label={dialogLabel}>
          <div className="ibilz-sticker-size__split">
            <div className="ibilz-sticker-size__main">
              <div className="ibilz-sticker-size__pad-head">Page size</div>
              <UnitToggle unit={unit} label="Page size units" onChange={switchUnit} />
              <div className="ibilz-sticker-size__fields">
                <label>
                  Width
                  <input
                    inputMode="decimal"
                    value={width}
                    autoFocus
                    onChange={(event) => setWidth(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault();
                        apply(true);
                      }
                    }}
                  />
                </label>
                <label>
                  Height
                  <input
                    inputMode="decimal"
                    value={height}
                    onChange={(event) => setHeight(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault();
                        apply(true);
                      }
                    }}
                  />
                </label>
              </div>
              <div className="ibilz-sticker-size__pad-head">Presets</div>
              <div className="ibilz-sticker-size__presets">
                {presets.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      onChange({
                        widthIn: preset.widthIn,
                        heightIn: preset.heightIn,
                        ...padPatch(resolvedPad),
                      });
                      setWidth(inchesToUnit(preset.widthIn, unit));
                      setHeight(inchesToUnit(preset.heightIn, unit));
                      setOpen(false);
                    }}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
            <span className="ibilz-sticker-size__rule" aria-hidden />
            <div className="ibilz-sticker-size__side">
              <div className="ibilz-sticker-size__pad-head">
                <span>Padding</span>
                <button
                  type="button"
                  className={cn('ibilz-sticker-size__pad-link', linked && 'is-active')}
                  title={linked ? 'Unlock sides' : 'Use the same padding on all sides'}
                  aria-pressed={linked}
                  onClick={() => {
                    const next = !linked;
                    setLinked(next);
                    if (next) applyPad('top', pads.top);
                  }}
                >
                  {linked ? 'Linked' : 'Sides'}
                </button>
              </div>
              <UnitToggle unit={padUnit} label="Padding units" onChange={switchPadUnit} />
              <div className="ibilz-sticker-size__pads" role="group" aria-label="Padding">
                {PAD_SIDES.map(({ side, label }) => (
                  <label key={side} className={`is-${side}`}>
                    {label}
                    <input
                      inputMode="decimal"
                      value={pads[side]}
                      onChange={(event) => applyPad(side, event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                          event.preventDefault();
                          apply(true);
                        }
                      }}
                    />
                  </label>
                ))}
              </div>
            </div>
          </div>
          <button type="button" className="ibilz-sticker-size__save" onClick={() => apply(true)}>
            <svg viewBox="0 0 20 20" fill="none" aria-hidden>
              <path
                d="M4 10.2 8.2 14.5 16 6"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            Save size
          </button>
        </div>
      ) : null}
    </div>
  );
}
