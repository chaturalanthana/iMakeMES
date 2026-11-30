import type { StickerSizeUnit } from './sticker-design.js';

export type RulerUnit = StickerSizeUnit;
export type RulerTickKind = 'minor' | 'major' | 'label';

export type RulerTick = {
  value: number;
  kind: RulerTickKind;
};

export type RulerStep = {
  minor: number;
  major: number;
  label: number;
};

const IN_STEPS: readonly RulerStep[] = [
  { minor: 0.0625, major: 0.25, label: 0.5 },
  { minor: 0.125, major: 0.25, label: 0.5 },
  { minor: 0.125, major: 0.5, label: 1 },
  { minor: 0.25, major: 0.5, label: 1 },
  { minor: 0.5, major: 1, label: 1 },
  { minor: 1, major: 1, label: 1 },
];

const MM_STEPS: readonly RulerStep[] = [
  { minor: 1, major: 5, label: 10 },
  { minor: 2, major: 5, label: 10 },
  { minor: 5, major: 10, label: 10 },
  { minor: 10, major: 20, label: 20 },
  { minor: 20, major: 50, label: 50 },
];

const MIN_MINOR_PX = 8;
export const ARTBOARD_CANVAS_MAX_PX = 720;
export const RULER_UNIT_STORAGE_KEY = 'imake.artboard-ruler-unit';

export type ArtboardPageBox = { left: number; top: number; width: number; height: number };

/** Visual page box from the frame size, matching the centered + zoomed canvas. */
export function layoutArtboardPageBox(options: {
  frameWidth: number;
  frameHeight: number;
  widthIn: number;
  heightIn: number;
  zoom: number;
  x: number;
  y: number;
  maxPx?: number;
}): ArtboardPageBox {
  const { frameWidth, frameHeight, widthIn, heightIn, zoom, x, y } = options;
  const maxPx = options.maxPx ?? ARTBOARD_CANVAS_MAX_PX;
  if (!(frameWidth > 0) || !(frameHeight > 0) || !(widthIn > 0) || !(heightIn > 0) || !(zoom > 0)) {
    return { left: 0, top: 0, width: 0, height: 0 };
  }
  const naturalW = Math.min(frameWidth, maxPx, frameHeight * (widthIn / heightIn));
  const naturalH = naturalW * (heightIn / widthIn);
  const width = naturalW * zoom;
  const height = naturalH * zoom;
  return {
    left: (frameWidth - width) / 2 + x,
    top: (frameHeight - height) / 2 + y,
    width,
    height,
  };
}

export function readStoredRulerUnit(): RulerUnit {
  try {
    return localStorage.getItem(RULER_UNIT_STORAGE_KEY) === 'mm' ? 'mm' : 'in';
  } catch {
    return 'in';
  }
}

export function storeRulerUnit(unit: RulerUnit) {
  try {
    localStorage.setItem(RULER_UNIT_STORAGE_KEY, unit);
  } catch {
    /* ignore quota / private mode */
  }
}

export function rulerLength(inches: number, unit: RulerUnit) {
  return unit === 'mm' ? inches * 25.4 : inches;
}

/** Enough pixels-per-unit for first paint when the canvas has not been measured yet. */
export const RULER_FALLBACK_PX_PER_IN = 160;

export function estimateRulerPxPerUnit(zoom: number, unit: RulerUnit) {
  const pxPerIn = RULER_FALLBACK_PX_PER_IN * Math.max(zoom, 0.1);
  return unit === 'mm' ? pxPerIn / 25.4 : pxPerIn;
}

export function chooseRulerStep(pxPerUnit: number, unit: RulerUnit): RulerStep {
  const steps = unit === 'mm' ? MM_STEPS : IN_STEPS;
  if (!(pxPerUnit > 0)) return steps[steps.length - 1]!;
  return steps.find((step) => step.minor * pxPerUnit >= MIN_MINOR_PX) ?? steps[steps.length - 1]!;
}

function nearMultiple(value: number, step: number) {
  if (step <= 0) return false;
  const snapped = Math.round(value / step) * step;
  return Math.abs(value - snapped) < step * 1e-6;
}

export function buildRulerTicks(length: number, pxPerUnit: number, unit: RulerUnit): RulerTick[] {
  if (!(length > 0) || !(pxPerUnit > 0)) return [];
  const step = chooseRulerStep(pxPerUnit, unit);
  const last = Math.round(length / step.minor);
  const ticks: RulerTick[] = [];
  for (let index = 0; index <= last; index += 1) {
    const value = Math.round(index * step.minor * 10000) / 10000;
    if (value > length + 1e-6) break;
    ticks.push({
      value,
      kind: nearMultiple(value, step.label)
        ? 'label'
        : nearMultiple(value, step.major)
          ? 'major'
          : 'minor',
    });
  }
  return ticks;
}

export function formatRulerLabel(value: number, unit: RulerUnit) {
  if (Math.abs(value) < 1e-6) return '0';
  if (unit === 'mm') {
    return Number.isInteger(value) ? String(value) : String(Math.round(value * 10) / 10);
  }
  const rounded = Math.round(value * 100) / 100;
  return String(rounded);
}

export function mapArtboardBoxToPageInches(
  box: { x: number; y: number; w: number; h: number },
  pad: { leftPct: number; topPct: number; rightPct: number; bottomPct: number },
  widthIn: number,
  heightIn: number,
) {
  const innerW = (100 - pad.leftPct - pad.rightPct) / 100;
  const innerH = (100 - pad.topPct - pad.bottomPct) / 100;
  return {
    x: (pad.leftPct / 100 + (box.x / 100) * innerW) * widthIn,
    y: (pad.topPct / 100 + (box.y / 100) * innerH) * heightIn,
    w: (box.w / 100) * innerW * widthIn,
    h: (box.h / 100) * innerH * heightIn,
  };
}
