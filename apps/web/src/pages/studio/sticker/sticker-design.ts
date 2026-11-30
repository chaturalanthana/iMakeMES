export type StickerCodeType = 'barcode' | 'qr';
export type StickerPaper = 'sticker' | 'strip2' | 'strip3' | 'strip4' | 'a4' | 'letter';
export type StickerFontWeight = 'regular' | 'medium' | 'bold';
export type StickerTextAlign = 'left' | 'center' | 'right';
export type StickerLineRotate = 'horizontal' | 'vertical';
export type StickerParameterLayout = 'inline' | 'stacked';

export type StickerElementKind =
  | 'name'
  | 'code'
  | 'description'
  | 'qr'
  | 'barcode'
  | 'text'
  | 'line';

export type StickerElement = {
  id: string;
  kind: StickerElementKind;
  x: number;
  y: number;
  w: number;
  h: number;
  fontSize?: number;
  fontWeight?: StickerFontWeight;
  textAlign?: StickerTextAlign;
  text?: string;
  rotate?: StickerLineRotate;
  parameterLayout?: StickerParameterLayout;
};

export type StickerDesign = {
  version: 1;
  codeType: StickerCodeType;
  widthIn?: number;
  heightIn?: number;
  paper?: StickerPaper;
  padTopIn?: number;
  padRightIn?: number;
  padBottomIn?: number;
  padLeftIn?: number;
  elements: StickerElement[];
};

export const STICKER_FONT_SIZES = [6, 7, 8, 9, 10, 11, 12, 14, 16, 18] as const;
export const STICKER_FONT_WEIGHTS: StickerFontWeight[] = ['regular', 'medium', 'bold'];
export const STICKER_TEXT_ALIGNS: StickerTextAlign[] = ['left', 'center', 'right'];
export const STICKER_PARAMETER_LAYOUTS: StickerParameterLayout[] = ['inline', 'stacked'];

export const STICKER_KINDS: StickerElementKind[] = [
  'name',
  'code',
  'description',
  'qr',
  'text',
  'line',
];

export const STICKER_KIND_LABEL: Record<StickerElementKind, string> = {
  name: 'Name',
  code: 'Code',
  description: 'Description',
  qr: 'QR code',
  barcode: 'Barcode',
  text: 'Text',
  line: 'Line',
};

export function isRepeatableKind(kind: string) {
  return kind === 'text' || kind === 'line';
}

export function isGraphicKind(kind: StickerElementKind) {
  return kind === 'barcode' || kind === 'qr';
}

export function isLineKind(kind: string) {
  return kind === 'line';
}

export function resolveLineRotate(element: Pick<StickerElement, 'rotate' | 'w' | 'h'>): StickerLineRotate {
  if (element.rotate === 'vertical' || element.rotate === 'horizontal') return element.rotate;
  return element.w >= element.h ? 'horizontal' : 'vertical';
}

export function rotateLineBox(
  element: Pick<StickerElement, 'x' | 'y' | 'w' | 'h' | 'rotate'>,
  next: StickerLineRotate,
) {
  const current = resolveLineRotate(element);
  if (current === next) {
    return { x: element.x, y: element.y, w: element.w, h: element.h, rotate: next };
  }
  const cx = element.x + element.w / 2;
  const cy = element.y + element.h / 2;
  const w = element.h;
  const h = element.w;
  return {
    x: snapPercent(cx - w / 2),
    y: snapPercent(cy - h / 2),
    w,
    h,
    rotate: next,
  };
}

export function isTextKind(kind: StickerElementKind) {
  return !isGraphicKind(kind) && !isLineKind(kind);
}

export function nextRepeatableId(elements: Array<{ id: string }>, kind: string) {
  const used = new Set(elements.map((item) => item.id));
  let index = 1;
  while (used.has(`${kind}-${index}`)) index += 1;
  return `${kind}-${index}`;
}

export const STICKER_INNER_PAD_MM = 2;
export const STICKER_INNER_PAD_IN = STICKER_INNER_PAD_MM / 25.4;
export const STICKER_PAD_MAX_IN = 2;
export const STICKER_NAME_MIN_FONT_PT = 7;

export type StickerPadSide = 'top' | 'right' | 'bottom' | 'left';
export type StickerPadInches = Record<StickerPadSide, number>;
export type StickerPagePatch = Partial<
  Pick<
    StickerDesign,
    'widthIn' | 'heightIn' | 'paper' | 'padTopIn' | 'padRightIn' | 'padBottomIn' | 'padLeftIn'
  >
>;

export function resolveDesignPadding(
  design?: Pick<StickerDesign, 'padTopIn' | 'padRightIn' | 'padBottomIn' | 'padLeftIn'> | null,
): StickerPadInches {
  return {
    top: design?.padTopIn ?? STICKER_INNER_PAD_IN,
    right: design?.padRightIn ?? STICKER_INNER_PAD_IN,
    bottom: design?.padBottomIn ?? STICKER_INNER_PAD_IN,
    left: design?.padLeftIn ?? STICKER_INNER_PAD_IN,
  };
}

export function defaultTextStyle(kind: StickerElementKind): {
  fontSize: number;
  fontWeight: StickerFontWeight;
  textAlign: StickerTextAlign;
} {
  if (kind === 'name') return { fontSize: 10, fontWeight: 'bold', textAlign: 'left' };
  if (kind === 'code') return { fontSize: 8, fontWeight: 'bold', textAlign: 'left' };
  if (kind === 'description') return { fontSize: 7, fontWeight: 'regular', textAlign: 'left' };
  if (kind === 'text') return { fontSize: 8, fontWeight: 'regular', textAlign: 'left' };
  return { fontSize: 7, fontWeight: 'regular', textAlign: 'left' };
}

export function stickerInnerPadPct(
  widthIn: number,
  heightIn: number,
  pad?: Partial<StickerPadInches>,
) {
  const maxX = Math.min(STICKER_PAD_MAX_IN, widthIn / 4);
  const maxY = Math.min(STICKER_PAD_MAX_IN, heightIn / 4);
  const left = clampPercent(pad?.left ?? STICKER_INNER_PAD_IN, 0, maxX);
  const right = clampPercent(pad?.right ?? STICKER_INNER_PAD_IN, 0, maxX);
  const top = clampPercent(pad?.top ?? STICKER_INNER_PAD_IN, 0, maxY);
  const bottom = clampPercent(pad?.bottom ?? STICKER_INNER_PAD_IN, 0, maxY);
  return {
    top,
    right,
    bottom,
    left,
    topPct: (top / heightIn) * 100,
    rightPct: (right / widthIn) * 100,
    bottomPct: (bottom / heightIn) * 100,
    leftPct: (left / widthIn) * 100,
    padX: left,
    padY: top,
    x: (left / widthIn) * 100,
    y: (top / heightIn) * 100,
  };
}

export function fitFontSizeToWidth(options: {
  preferredPt: number;
  minPt?: number;
  maxPt?: number;
  maxHeightPt?: number;
  measureWidth: (fontSizePt: number) => number;
  maxWidth: number;
}): number {
  const minPt = options.minPt ?? STICKER_NAME_MIN_FONT_PT;
  const maxPt = options.maxPt ?? 24;
  let high = Math.min(maxPt, Math.max(minPt, options.preferredPt));
  if (options.maxHeightPt != null) {
    high = Math.min(high, Math.max(minPt, options.maxHeightPt));
  }
  let low = minPt;
  if (options.maxWidth <= 0) return low;
  if (options.measureWidth(high) <= options.maxWidth) return high;
  for (let i = 0; i < 14; i += 1) {
    const mid = (low + high) / 2;
    if (options.measureWidth(mid) <= options.maxWidth) low = mid;
    else high = mid;
  }
  return low;
}

export function resolveTextStyle(element: StickerElement) {
  const fallback = defaultTextStyle(element.kind);
  return {
    fontSize: element.fontSize ?? fallback.fontSize,
    fontWeight: element.fontWeight ?? fallback.fontWeight,
    textAlign: element.textAlign ?? fallback.textAlign,
  };
}

export function clampPercent(value: number, min = 0, max = 100) {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function clampElement(element: StickerElement): StickerElement {
  const minSize = isLineKind(element.kind) ? 4 : 8;
  const w = clampPercent(element.w, minSize, 100);
  const h = clampPercent(element.h, minSize, 100);
  const style = isTextKind(element.kind) ? resolveTextStyle(element) : null;
  return {
    ...element,
    w,
    h,
    x: clampPercent(element.x, 0, 100 - w),
    y: clampPercent(element.y, 0, 100 - h),
    text: element.kind === 'text' ? (element.text ?? '').slice(0, 120) : undefined,
    rotate: element.kind === 'line' ? resolveLineRotate(element) : undefined,
    ...(style
      ? {
          fontSize: clampPercent(style.fontSize, 5, 24),
          fontWeight: style.fontWeight,
          textAlign: style.textAlign,
        }
      : { fontSize: undefined, fontWeight: undefined, textAlign: undefined }),
  };
}

export const STICKER_SIZE_PRESETS = [
  { id: '2x1', label: '2″ × 1″', widthIn: 2, heightIn: 1 },
  { id: '2x15', label: '2″ × 1.5″', widthIn: 2, heightIn: 1.5 },
  { id: '3x1', label: '3″ × 1″', widthIn: 3, heightIn: 1 },
  { id: '3x2', label: '3″ × 2″', widthIn: 3, heightIn: 2 },
  { id: '40x20', label: '40 × 20 mm', widthIn: 40 / 25.4, heightIn: 20 / 25.4 },
  { id: '50x25', label: '50 × 25 mm', widthIn: 50 / 25.4, heightIn: 25 / 25.4 },
  { id: '50x30', label: '50 × 30 mm', widthIn: 50 / 25.4, heightIn: 30 / 25.4 },
  { id: '50x50', label: '50 × 50 mm', widthIn: 50 / 25.4, heightIn: 50 / 25.4 },
] as const;

export function resolveStickerSize(design: Pick<StickerDesign, 'widthIn' | 'heightIn' | 'paper'>) {
  return {
    widthIn: clampPercent(design.widthIn ?? 2, 0.4, 8),
    heightIn: clampPercent(design.heightIn ?? 1.5, 0.4, 8),
    paper: design.paper === 'letter' ? ('a4' as const) : (design.paper ?? 'sticker'),
  };
}

export type StickerSizeUnit = 'in' | 'mm';

export function inchesToUnit(inches: number, unit: StickerSizeUnit) {
  const value = unit === 'mm' ? inches * 25.4 : inches;
  const rounded = unit === 'mm' ? Math.round(value * 10) / 10 : Math.round(value * 100) / 100;
  return String(rounded);
}

export function unitToInches(value: string, unit: StickerSizeUnit, allowZero = false) {
  const parsed = Number(value.trim());
  if (!Number.isFinite(parsed) || parsed < 0) return null;
  if (!allowZero && parsed <= 0) return null;
  return unit === 'mm' ? parsed / 25.4 : parsed;
}

export function formatStickerSize(widthIn: number, heightIn: number) {
  return `${inchesToUnit(widthIn, 'in')}″ × ${inchesToUnit(heightIn, 'in')}″`;
}

export function setStickerPage(design: StickerDesign, patch: StickerPagePatch): StickerDesign {
  return clampDesign({ ...design, ...patch });
}

export function clampDesign(design: StickerDesign): StickerDesign {
  const seenKinds = new Set<StickerElementKind>();
  const seenIds = new Set<string>();
  const elements: StickerElement[] = [];
  for (const raw of design.elements) {
    if (seenIds.has(raw.id)) continue;
    if (!isRepeatableKind(raw.kind) && seenKinds.has(raw.kind)) continue;
    seenIds.add(raw.id);
    seenKinds.add(raw.kind);
    elements.push(clampElement(raw));
  }
  const size = resolveStickerSize(design);
  const pad = stickerInnerPadPct(size.widthIn, size.heightIn, resolveDesignPadding(design));
  return {
    version: 1,
    codeType: 'qr',
    widthIn: size.widthIn,
    heightIn: size.heightIn,
    paper: size.paper,
    padTopIn: pad.top,
    padRightIn: pad.right,
    padBottomIn: pad.bottom,
    padLeftIn: pad.left,
    elements,
  };
}

function element(
  kind: StickerElementKind,
  x: number,
  y: number,
  w: number,
  h: number,
): StickerElement {
  return clampElement({ id: kind, kind, x, y, w, h });
}

export function getDefaultStickerDesign(): StickerDesign {
  return clampDesign({
    version: 1,
    codeType: 'qr',
    widthIn: 2,
    heightIn: 1.5,
    paper: 'sticker',
    elements: [
      element('name', 0, 0, 58, 22),
      element('code', 0, 24, 58, 16),
      element('description', 0, 44, 58, 28),
      element('qr', 62, 8, 38, 72),
    ],
  });
}

export function parseStickerDesign(value: unknown): StickerDesign {
  if (value && typeof value === 'object' && Array.isArray((value as StickerDesign).elements)) {
    const raw = value as StickerDesign;
    return clampDesign({
      version: 1,
      codeType: 'qr',
      widthIn: raw.widthIn,
      heightIn: raw.heightIn,
      paper: raw.paper,
      padTopIn: raw.padTopIn,
      padRightIn: raw.padRightIn,
      padBottomIn: raw.padBottomIn,
      padLeftIn: raw.padLeftIn,
      elements: raw.elements
        .filter((item): item is StickerElement =>
          Boolean(item && typeof item.id === 'string' && typeof item.kind === 'string'),
        )
        .map((item) => ({
          ...item,
          kind: (STICKER_KINDS.includes(item.kind as StickerElementKind)
            ? item.kind
            : 'text') as StickerElementKind,
          fontSize:
            item.fontSize == null ? undefined : Math.min(24, Math.max(5, Number(item.fontSize))),
          fontWeight:
            item.fontWeight === 'bold' || item.fontWeight === 'medium' || item.fontWeight === 'regular'
              ? item.fontWeight
              : undefined,
          textAlign:
            item.textAlign === 'left' || item.textAlign === 'center' || item.textAlign === 'right'
              ? item.textAlign
              : undefined,
          text: typeof item.text === 'string' ? item.text.slice(0, 120) : undefined,
          rotate: item.rotate === 'vertical' || item.rotate === 'horizontal' ? item.rotate : undefined,
        })),
    });
  }
  return getDefaultStickerDesign();
}

export function defaultSizeForKind(kind: StickerElementKind): { w: number; h: number } {
  if (kind === 'qr') return { w: 38, h: 72 };
  if (kind === 'barcode') return { w: 64, h: 32 };
  if (kind === 'name') return { w: 58, h: 22 };
  if (kind === 'description') return { w: 58, h: 28 };
  if (kind === 'line') return { w: 80, h: 8 };
  if (kind === 'text') return { w: 64, h: 18 };
  return { w: 58, h: 16 };
}

export function addStickerElement(
  design: StickerDesign,
  kind: StickerElementKind,
  position?: { x: number; y: number },
): StickerDesign {
  if (!isRepeatableKind(kind) && design.elements.some((item) => item.kind === kind)) {
    return design;
  }
  const size = defaultSizeForKind(kind);
  const fallback = {
    name: { x: 0, y: 0 },
    code: { x: 0, y: 24 },
    description: { x: 0, y: 44 },
    qr: { x: 62, y: 8 },
    barcode: { x: 8, y: 24 },
    text: { x: 8, y: 40 },
    line: { x: 8, y: 50 },
  }[kind];
  return clampDesign({
    ...design,
    elements: [
      ...design.elements,
      {
        id: isRepeatableKind(kind) ? nextRepeatableId(design.elements, kind) : kind,
        kind,
        x: position?.x ?? fallback.x,
        y: position?.y ?? fallback.y,
        ...(kind === 'text' ? { text: 'Text' } : {}),
        ...(kind === 'line' ? { rotate: 'horizontal' as const } : {}),
        ...size,
      },
    ],
  });
}

export function updateStickerElement(
  design: StickerDesign,
  id: string,
  patch: Partial<
    Pick<
      StickerElement,
      | 'x'
      | 'y'
      | 'w'
      | 'h'
      | 'fontSize'
      | 'fontWeight'
      | 'textAlign'
      | 'text'
      | 'rotate'
      | 'parameterLayout'
    >
  >,
): StickerDesign {
  return clampDesign({
    ...design,
    elements: design.elements.map((item) => (item.id === id ? { ...item, ...patch } : item)),
  });
}

export function removeStickerElement(design: StickerDesign, id: string): StickerDesign {
  return clampDesign({
    ...design,
    elements: design.elements.filter((item) => item.id !== id),
  });
}

export function snapPercent(value: number, step = 2) {
  return Math.round(value / step) * step;
}

export function resolveParameterLayout(
  element?: Pick<StickerElement, 'parameterLayout'> | null,
): StickerParameterLayout {
  return element?.parameterLayout === 'inline' ? 'inline' : 'stacked';
}

export type StickerPreviewValues = {
  name: string;
  code: string;
  description: string;
};

export function stickerGraphicValue(preview: StickerPreviewValues) {
  return preview.code.trim() || 'WS';
}

export function stickerElementLabel(
  kind: StickerElementKind,
  preview: StickerPreviewValues,
  element?: Pick<StickerElement, 'id' | 'text'>,
) {
  if (kind === 'text') return element?.text?.trim() || 'Text';
  if (kind === 'name') return preview.name.trim() || 'Workstation';
  if (kind === 'code') return preview.code.trim() || 'CODE';
  if (kind === 'description') return preview.description.trim() || 'Description';
  return '';
}
