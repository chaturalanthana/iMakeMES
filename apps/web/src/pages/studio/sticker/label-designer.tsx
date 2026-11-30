import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import QRCode from 'qrcode';
import { cn } from '@imake/ui';
import {
  STICKER_FONT_SIZES,
  STICKER_NAME_MIN_FONT_PT,
  fitFontSizeToWidth,
  resolveDesignPadding,
  resolveLineRotate,
  resolveParameterLayout,
  rotateLineBox,
  snapPercent,
  stickerInnerPadPct,
  type StickerFontWeight,
  type StickerLineRotate,
  type StickerPagePatch,
  type StickerParameterLayout,
  type StickerTextAlign,
} from './sticker-design.js';
import { ArtboardRulers } from './artboard-rulers.js';
import { StickerSizePopover } from './sticker-size-popover.js';

type LabelElement = {
  id: string;
  kind: string;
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

function isRepeatableKind(kind: string) {
  return kind === 'text' || kind === 'line';
}

function pastedElement(source: LabelElement, existing: LabelElement[]): LabelElement | null {
  const repeatable = isRepeatableKind(source.kind);
  if (!repeatable && existing.some((item) => item.id === source.id)) return null;
  if (!repeatable && source.kind !== 'parameter' && existing.some((item) => item.kind === source.kind)) {
    return null;
  }
  return {
    ...source,
    id: repeatable ? `${source.kind}-${crypto.randomUUID().slice(0, 8)}` : source.id,
    x: Math.min(96, Math.round((source.x + 2) * 100) / 100),
    y: Math.min(92, Math.round((source.y + 2) * 100) / 100),
  };
}

type LabelDesign = {
  version: 1;
  codeType: 'barcode' | 'qr';
  widthIn?: number;
  heightIn?: number;
  paper?: string;
  padTopIn?: number;
  padRightIn?: number;
  padBottomIn?: number;
  padLeftIn?: number;
  elements: LabelElement[];
};

type DragMode = 'move' | 'nw' | 'ne' | 'sw' | 'se' | 'n' | 's' | 'e' | 'w';

type DragState = {
  mode: DragMode;
  id: string;
  startX: number;
  startY: number;
  origin: Pick<LabelElement, 'x' | 'y' | 'w' | 'h'>;
  node: HTMLElement;
  line: boolean;
  vertical: boolean;
  pending?: Pick<LabelElement, 'x' | 'y' | 'w' | 'h'>;
};

const HANDLE_CURSORS: Record<Exclude<DragMode, 'move'>, string> = {
  nw: 'nwse-resize',
  ne: 'nesw-resize',
  sw: 'nesw-resize',
  se: 'nwse-resize',
  n: 'ns-resize',
  s: 'ns-resize',
  e: 'ew-resize',
  w: 'ew-resize',
};

const MIN_ZOOM = 0.4;
const MAX_ZOOM = 4;

function clampZoom(value: number) {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, value));
}

function LiveBarcode({ value }: { value: string }) {
  return (
    <span className="ibilz-sticker-live-barcode" aria-hidden title={value}>
      ||||||||||||||||||||
    </span>
  );
}

function LiveQr({ value }: { value: string }) {
  const [src, setSrc] = useState('');

  useEffect(() => {
    let cancelled = false;
    void QRCode.toDataURL(value.trim() || 'SKU', {
      errorCorrectionLevel: 'M',
      margin: 0,
      width: 256,
      color: { dark: '#111111', light: '#ffffff' },
    }).then((url) => {
      if (!cancelled) setSrc(url);
    });
    return () => {
      cancelled = true;
    };
  }, [value]);

  if (!src) return <span className="ibilz-sticker-live-qr is-empty" aria-hidden />;
  return <img className="ibilz-sticker-live-qr" src={src} alt="" draggable={false} />;
}

function KindGlyph({ kind }: { kind: string }) {
  if (kind === 'barcode') {
    return (
      <svg viewBox="0 0 16 16" className="ibilz-sticker__glyph" aria-hidden>
        <rect x="1" y="3" width="1.4" height="10" />
        <rect x="3.4" y="3" width="0.8" height="10" />
        <rect x="5.2" y="3" width="2" height="10" />
        <rect x="8" y="3" width="0.8" height="10" />
        <rect x="9.6" y="3" width="1.6" height="10" />
        <rect x="12.2" y="3" width="0.8" height="10" />
        <rect x="13.8" y="3" width="1.6" height="10" />
      </svg>
    );
  }
  if (kind === 'line') {
    return (
      <svg viewBox="0 0 16 16" className="ibilz-sticker__glyph" aria-hidden>
        <path d="M2 8h12" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    );
  }
  if (kind === 'text') {
    return (
      <svg viewBox="0 0 16 16" className="ibilz-sticker__glyph" aria-hidden>
        <path d="M3.5 4.2h9M8 4.2v8" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    );
  }
  if (kind === 'qr') {
    return (
      <svg viewBox="0 0 16 16" className="ibilz-sticker__glyph" aria-hidden>
        <rect x="1.5" y="1.5" width="5" height="5" fill="none" stroke="currentColor" strokeWidth="1.4" />
        <rect x="3" y="3" width="2" height="2" />
        <rect x="9.5" y="1.5" width="5" height="5" fill="none" stroke="currentColor" strokeWidth="1.4" />
        <rect x="11" y="3" width="2" height="2" />
        <rect x="1.5" y="9.5" width="5" height="5" fill="none" stroke="currentColor" strokeWidth="1.4" />
        <rect x="3" y="11" width="2" height="2" />
        <rect x="9.5" y="9.5" width="2" height="2" />
        <rect x="12.5" y="9.5" width="2" height="2" />
        <rect x="9.5" y="12.5" width="2" height="2" />
        <rect x="13" y="13" width="1.5" height="1.5" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 16 16" className="ibilz-sticker__glyph" aria-hidden>
      <path d="M2.5 4.2h11M2.5 8h8.5M2.5 11.8h6" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

function AlignIcon({ align }: { align: StickerTextAlign }) {
  const widths = align === 'left' ? [11, 8, 10] : align === 'right' ? [8, 11, 7] : [11, 8, 11];
  const x = align === 'right' ? [3, 6, 4] : align === 'center' ? [2.5, 4, 2.5] : [2.5, 2.5, 2.5];
  return (
    <svg viewBox="0 0 16 16" className="ibilz-sticker__glyph" aria-hidden>
      <path
        d={`M${x[0]} 4.2h${widths[0]}M${x[1]} 8h${widths[1]}M${x[2]} 11.8h${widths[2]}`}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

function ParameterLayoutIcon({ layout }: { layout: StickerParameterLayout }) {
  if (layout === 'inline') {
    return (
      <svg viewBox="0 0 16 16" className="ibilz-sticker__glyph" aria-hidden>
        <path d="M1.6 8h4.6M9.8 8h4.6" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        <circle cx="8" cy="6.3" r="0.85" />
        <circle cx="8" cy="9.7" r="0.85" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 16 16" className="ibilz-sticker__glyph" aria-hidden>
      <path d="M3 5h10M3 11h7" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function TextFormatBar({
  disabled,
  style,
  freeText,
  textMaxLength = 120,
  parameterLayout,
  onChange,
}: {
  disabled?: boolean;
  style: { fontSize: number; fontWeight: StickerFontWeight; textAlign: StickerTextAlign };
  freeText?: string;
  textMaxLength?: number;
  parameterLayout?: StickerParameterLayout;
  onChange: (
    patch: Partial<
      Pick<LabelElement, 'fontSize' | 'fontWeight' | 'textAlign' | 'text' | 'parameterLayout'>
    >,
  ) => void;
}) {
  const currentIndex = STICKER_FONT_SIZES.reduce((best, size, index) => {
    const bestSize = STICKER_FONT_SIZES[best] ?? STICKER_FONT_SIZES[0];
    return Math.abs(size - style.fontSize) < Math.abs(bestSize - style.fontSize) ? index : best;
  }, 0);
  const sizeOptions = STICKER_FONT_SIZES.includes(style.fontSize as (typeof STICKER_FONT_SIZES)[number])
    ? STICKER_FONT_SIZES
    : [...STICKER_FONT_SIZES, style.fontSize].sort((left, right) => left - right);

  return (
    <div className="ibilz-sticker__format" role="toolbar" aria-label="Text style">
      {parameterLayout ? (
        <>
          <div className="ibilz-sticker__format-group" role="group" aria-label="Parameter layout">
            {(
              [
                ['inline', 'Label : value'],
                ['stacked', 'Label then value'],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                disabled={disabled}
                title={label}
                aria-label={label}
                aria-pressed={parameterLayout === value}
                className={cn('ibilz-sticker__format-icon', parameterLayout === value && 'is-active')}
                onClick={() => onChange({ parameterLayout: value })}
              >
                <ParameterLayoutIcon layout={value} />
              </button>
            ))}
          </div>
          <span className="ibilz-sticker__format-split" aria-hidden />
        </>
      ) : null}
      {freeText != null ? (
        <>
          <input
            className="ibilz-sticker__format-text"
            value={freeText}
            disabled={disabled}
            maxLength={textMaxLength}
            placeholder="Type text"
            aria-label="Custom text"
            onChange={(event) => onChange({ text: event.target.value })}
          />
          <span className="ibilz-sticker__format-split" aria-hidden />
        </>
      ) : null}
      <div className="ibilz-sticker__format-group">
        <button
          type="button"
          className="ibilz-sticker__format-step"
          disabled={disabled || currentIndex <= 0}
          aria-label="Smaller text"
          onClick={() => onChange({ fontSize: STICKER_FONT_SIZES[currentIndex - 1] })}
        >
          −
        </button>
        <select
          className="ibilz-sticker__format-size"
          disabled={disabled}
          aria-label="Font size"
          value={style.fontSize}
          onChange={(event) => onChange({ fontSize: Number(event.target.value) })}
        >
          {sizeOptions.map((size) => (
            <option key={size} value={size}>
              {size}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="ibilz-sticker__format-step"
          disabled={disabled || currentIndex >= STICKER_FONT_SIZES.length - 1}
          aria-label="Larger text"
          onClick={() => onChange({ fontSize: STICKER_FONT_SIZES[currentIndex + 1] })}
        >
          +
        </button>
      </div>
      <span className="ibilz-sticker__format-split" aria-hidden />
      <div className="ibilz-sticker__format-group">
        {([
          ['regular', 'Regular'],
          ['medium', 'Medium'],
          ['bold', 'Bold'],
        ] as const).map(([weight, label]) => (
          <button
            key={weight}
            type="button"
            disabled={disabled}
            aria-pressed={style.fontWeight === weight}
            className={cn('ibilz-sticker__format-btn', style.fontWeight === weight && 'is-active')}
            onClick={() => onChange({ fontWeight: weight as StickerFontWeight })}
          >
            {label}
          </button>
        ))}
      </div>
      <span className="ibilz-sticker__format-split" aria-hidden />
      <div className="ibilz-sticker__format-group">
        {(['left', 'center', 'right'] as const).map((align) => (
          <button
            key={align}
            type="button"
            disabled={disabled}
            aria-label={`Align ${align}`}
            aria-pressed={style.textAlign === align}
            className={cn('ibilz-sticker__format-icon', style.textAlign === align && 'is-active')}
            onClick={() => onChange({ textAlign: align })}
          >
            <AlignIcon align={align} />
          </button>
        ))}
      </div>
    </div>
  );
}

function fontCssSize(pt: number, widthIn: number) {
  return `calc(${pt} * ${100 / widthIn}cqw / 72)`;
}

function LabelElementText({
  kind,
  text,
  fontSize,
  fontWeight,
  textAlign,
  widthIn,
  parameterLayout,
}: {
  kind: string;
  text: string;
  fontSize: number;
  fontWeight: StickerFontWeight;
  textAlign: StickerTextAlign;
  widthIn: number;
  parameterLayout?: StickerParameterLayout;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const [renderSize, setRenderSize] = useState(fontSize);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;

    const stacked = kind === 'parameter' && resolveParameterLayout({ parameterLayout }) === 'stacked';
    const apply = (pt: number) => {
      el.style.fontSize = fontCssSize(pt, widthIn);
    };

    const run = () => {
      if (el.clientWidth <= 0) return;
      el.classList.toggle('is-wrap', stacked);
      el.classList.toggle('is-parameter', stacked);
      const next = fitFontSizeToWidth({
        preferredPt: fontSize,
        measureWidth: (pt) => {
          apply(pt);
          return el.scrollWidth;
        },
        maxWidth: el.clientWidth,
      });
      apply(next);
      if (el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1) {
        setRenderSize(next);
        return;
      }

      el.classList.add('is-wrap');
      let low = STICKER_NAME_MIN_FONT_PT;
      let high = Math.max(STICKER_NAME_MIN_FONT_PT, fontSize);
      let best = low;
      for (let i = 0; i < 14; i += 1) {
        const mid = (low + high) / 2;
        apply(mid);
        if (el.scrollHeight <= el.clientHeight + 1) {
          best = mid;
          low = mid;
        } else {
          high = mid;
        }
      }
      apply(best);
      setRenderSize(best);
    };

    run();
    const parent = el.parentElement;
    if (!parent || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(run);
    observer.observe(parent);
    return () => observer.disconnect();
  }, [kind, fontSize, fontWeight, text, widthIn, parameterLayout]);

  const stacked = kind === 'parameter' && resolveParameterLayout({ parameterLayout }) === 'stacked';
  const preserveLines = stacked || kind === 'company' || kind === 'customer';

  return (
    <span
      ref={ref}
      className={cn('ibilz-sticker__el-text is-fit is-wrap', stacked && 'is-parameter', preserveLines && 'is-lines')}
      style={{
        fontSize: fontCssSize(renderSize, widthIn),
        fontWeight: fontWeight === 'bold' ? 700 : fontWeight === 'medium' ? 550 : 450,
        textAlign: stacked ? 'left' : textAlign,
      }}
    >
      {text}
    </span>
  );
}

const LINE_STROKE_PX = 2;

function percentFromPoint(canvas: HTMLDivElement, clientX: number, clientY: number) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((clientX - rect.left) / rect.width) * 100,
    y: ((clientY - rect.top) / rect.height) * 100,
  };
}

function trackPercent(value: number) {
  return Math.round(value * 100) / 100;
}

function placeElementNode(
  node: HTMLElement,
  box: Pick<LabelElement, 'x' | 'y' | 'w' | 'h'>,
  line: boolean,
  vertical: boolean,
) {
  if (line) {
    const style = lineElementStyle({ ...box, rotate: vertical ? 'vertical' : 'horizontal' });
    node.style.left = String(style.left);
    node.style.top = String(style.top);
    node.style.width = String(style.width);
    node.style.height = String(style.height);
    return;
  }
  node.style.left = `${box.x}%`;
  node.style.top = `${box.y}%`;
  node.style.width = `${box.w}%`;
  node.style.height = `${box.h}%`;
}

function lineElementStyle(element: Pick<LabelElement, 'x' | 'y' | 'w' | 'h' | 'rotate'>): CSSProperties {
  const vertical = resolveLineRotate(element) === 'vertical';
  return {
    left: vertical ? `calc(${element.x}% + ${element.w / 2}%)` : `${element.x}%`,
    top: vertical ? `${element.y}%` : `calc(${element.y}% + ${element.h / 2}%)`,
    width: vertical ? LINE_STROKE_PX : `${element.w}%`,
    height: vertical ? `${element.h}%` : LINE_STROKE_PX,
    transform: vertical ? 'translateX(-50%)' : 'translateY(-50%)',
  };
}

function applyResize(
  origin: Pick<LabelElement, 'x' | 'y' | 'w' | 'h'>,
  mode: Exclude<DragMode, 'move'>,
  dx: number,
  dy: number,
) {
  if (mode === 'e') return { x: origin.x, y: origin.y, w: origin.w + dx, h: origin.h };
  if (mode === 'w') return { x: origin.x + dx, y: origin.y, w: origin.w - dx, h: origin.h };
  if (mode === 's') return { x: origin.x, y: origin.y, w: origin.w, h: origin.h + dy };
  if (mode === 'n') return { x: origin.x, y: origin.y + dy, w: origin.w, h: origin.h - dy };
  if (mode === 'se') return { x: origin.x, y: origin.y, w: origin.w + dx, h: origin.h + dy };
  if (mode === 'sw') return { x: origin.x + dx, y: origin.y, w: origin.w - dx, h: origin.h + dy };
  if (mode === 'ne') return { x: origin.x, y: origin.y + dy, w: origin.w + dx, h: origin.h - dy };
  return { x: origin.x + dx, y: origin.y + dy, w: origin.w - dx, h: origin.h - dy };
}

function LineFormatBar({
  rotate,
  disabled,
  onRotate,
}: {
  rotate: StickerLineRotate;
  disabled?: boolean;
  onRotate: (next: StickerLineRotate) => void;
}) {
  return (
    <div className="ibilz-sticker__format" role="toolbar" aria-label="Line direction">
      <div className="ibilz-sticker__format-group">
        {(
          [
            ['horizontal', 'Horizontal'],
            ['vertical', 'Vertical'],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            disabled={disabled}
            aria-pressed={rotate === value}
            className={cn('ibilz-sticker__format-btn', rotate === value && 'is-active')}
            onClick={() => onRotate(value)}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}

export type LabelDesignerProps<TDesign extends LabelDesign> = {
  design: TDesign;
  onChange: (next: TDesign) => void;
  disabled?: boolean;
  kinds: string[];
  kindLabel: Record<string, string>;
  extraFields?: Array<{ id: string; label: string }>;
  elementDockLabel?: (element: LabelElement) => string | undefined;
  previewText: (element: LabelElement) => string;
  graphicValue: string;
  isTextKind: (kind: string) => boolean;
  getDefault: () => TDesign;
  setPage: (design: TDesign, size: StickerPagePatch) => TDesign;
  addElement: (design: TDesign, kind: string, position?: { x: number; y: number }) => TDesign;
  addExtraField?: (design: TDesign, id: string, position?: { x: number; y: number }) => TDesign;
  updateElement: (
    design: TDesign,
    id: string,
    patch: Partial<
      Pick<
        LabelElement,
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
  ) => TDesign;
  removeElement: (design: TDesign, id: string) => TDesign;
  resolveSize: (design: TDesign) => { widthIn: number; heightIn: number };
  resolveTextStyle: (element: LabelElement) => {
    fontSize: number;
    fontWeight: StickerFontWeight;
    textAlign: StickerTextAlign;
  };
  disabledMessage: string;
  toolbarLabel: string;
  sizePresets?: ReadonlyArray<{ id: string; label: string; widthIn: number; heightIn: number }>;
  sizeDialogLabel?: string;
  className?: string;
  barActions?: ReactNode;
  /** Faint page image drawn behind the artboard. Not part of the saved design. */
  underlaySrc?: string | null;
  /** Kinds whose wording can be edited in the text bar. `text` is always editable. */
  editableTextKinds?: string[];
  textMaxLength?: number;
  renderElement?: (element: LabelElement) => ReactNode | null;
  inspector?: (element: LabelElement) => ReactNode | null;
  /** `rail` places the inspector in a panel to the right of the artboard. */
  inspectorPlacement?: 'overlay' | 'rail';
};

export function LabelDesigner<TDesign extends LabelDesign>({
  design,
  onChange,
  disabled,
  kinds,
  kindLabel,
  extraFields,
  elementDockLabel,
  previewText,
  graphicValue,
  isTextKind,
  getDefault,
  setPage,
  addElement,
  addExtraField,
  updateElement,
  removeElement,
  resolveSize,
  resolveTextStyle,
  disabledMessage,
  toolbarLabel,
  sizePresets,
  sizeDialogLabel,
  className,
  barActions,
  underlaySrc,
  editableTextKinds,
  textMaxLength = 120,
  renderElement,
  inspector,
  inspectorPlacement = 'overlay',
}: LabelDesignerProps<TDesign>) {
  const canvasRef = useRef<HTMLDivElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [view, setView] = useState({ zoom: 1, x: 0, y: 0 });
  const [panning, setPanning] = useState(false);
  const dragRef = useRef<DragState | null>(null);
  const viewRef = useRef(view);
  const panRef = useRef<{ startX: number; startY: number; originX: number; originY: number } | null>(
    null,
  );

  const commitView = useCallback((next: { zoom: number; x: number; y: number }) => {
    viewRef.current = next;
    setView(next);
  }, []);

  const resetView = useCallback(() => commitView({ zoom: 1, x: 0, y: 0 }), [commitView]);

  const zoomBy = (factor: number) => {
    commitView({ ...viewRef.current, zoom: clampZoom(viewRef.current.zoom * factor) });
  };

  const used = new Set(design.elements.map((item) => item.kind));
  const unused = kinds.filter((kind) => !isRepeatableKind(kind) && !used.has(kind));
  const unusedExtra = (extraFields ?? []).filter(
    (field) => !design.elements.some((item) => item.id === field.id),
  );
  const drawTools = kinds.filter((kind) => isRepeatableKind(kind));
  const selected = design.elements.find((item) => item.id === selectedId) ?? null;
  const page = resolveSize(design);
  const pad = stickerInnerPadPct(page.widthIn, page.heightIn, resolveDesignPadding(design));
  const designRef = useRef(design);
  designRef.current = design;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const removeElementRef = useRef(removeElement);
  removeElementRef.current = removeElement;
  const updateElementRef = useRef(updateElement);
  updateElementRef.current = updateElement;
  const selectedIdRef = useRef(selectedId);
  selectedIdRef.current = selectedId;
  const historyRef = useRef<{ undo: TDesign[]; redo: TDesign[] }>({ undo: [], redo: [] });
  const historyLock = useRef(false);
  const clipboardRef = useRef<LabelElement | null>(null);
  const changeDesign = useCallback((next: TDesign) => {
    if (!historyLock.current) {
      historyRef.current.undo.push(designRef.current);
      if (historyRef.current.undo.length > 50) historyRef.current.undo.shift();
      historyRef.current.redo = [];
    }
    onChangeRef.current(next);
  }, []);
  const restoreDesign = useCallback((next: TDesign) => {
    historyLock.current = true;
    onChangeRef.current(next);
    historyLock.current = false;
  }, []);

  useEffect(() => {
    if (disabled) return undefined;
    const typingTarget = (target: HTMLElement | null) =>
      Boolean(
        target &&
          (target.tagName === 'INPUT' ||
            target.tagName === 'TEXTAREA' ||
            target.tagName === 'SELECT' ||
            target.isContentEditable),
      );
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (typingTarget(target)) return;
      const currentId = selectedIdRef.current;
      const current = designRef.current.elements.find((item) => item.id === currentId) ?? null;
      const mod = event.ctrlKey || event.metaKey;
      if (mod && !event.altKey) {
        const key = event.key.toLowerCase();
        if (key === 'z') {
          event.preventDefault();
          if (event.shiftKey) {
            const next = historyRef.current.redo.pop();
            if (!next) return;
            historyRef.current.undo.push(designRef.current);
            restoreDesign(next);
            return;
          }
          const previous = historyRef.current.undo.pop();
          if (!previous) return;
          historyRef.current.redo.push(designRef.current);
          restoreDesign(previous);
          return;
        }
        if (key === 'y') {
          event.preventDefault();
          const next = historyRef.current.redo.pop();
          if (!next) return;
          historyRef.current.undo.push(designRef.current);
          restoreDesign(next);
          return;
        }
        if (key === 'c' && current) {
          event.preventDefault();
          clipboardRef.current = { ...current };
          return;
        }
        if (key === 'x' && current) {
          event.preventDefault();
          clipboardRef.current = { ...current };
          changeDesign(removeElementRef.current(designRef.current, current.id));
          setSelectedId(null);
          return;
        }
        if (key === 'v') {
          event.preventDefault();
          const source = clipboardRef.current;
          if (!source) return;
          const copy = pastedElement(source, designRef.current.elements);
          if (!copy) return;
          changeDesign({
            ...designRef.current,
            elements: [...designRef.current.elements, copy],
          } as TDesign);
          setSelectedId(copy.id);
          return;
        }
      }
      if (
        target?.closest('.ibilz-sticker__side, .ibilz-sticker__dock, .ibilz-invoice-design__inspector')
      ) {
        return;
      }
      if (!current) return;
      if (event.key === 'Delete' || event.key === 'Backspace') {
        event.preventDefault();
        changeDesign(removeElementRef.current(designRef.current, current.id));
        setSelectedId(null);
        return;
      }
      const nudge = (
        {
          ArrowLeft: { dx: -1, dy: 0 },
          ArrowRight: { dx: 1, dy: 0 },
          ArrowUp: { dx: 0, dy: -1 },
          ArrowDown: { dx: 0, dy: 1 },
        } as const
      )[event.key];
      if (!nudge) return;
      event.preventDefault();
      const step = event.shiftKey ? 5 : 1;
      changeDesign(
        updateElementRef.current(designRef.current, current.id, {
          x: current.x + nudge.dx * step,
          y: current.y + nudge.dy * step,
        }),
      );
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [changeDesign, disabled, restoreDesign]);

  useEffect(() => {
    resetView();
  }, [page.widthIn, page.heightIn, resetView]);

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame || disabled) return undefined;
    const onWheel = (event: WheelEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('.ibilz-sticker__side, .ibilz-invoice-design__inspector, .ibilz-sticker__dock')) {
        return;
      }
      event.preventDefault();
      const current = viewRef.current;
      const nextZoom = clampZoom(current.zoom * Math.exp(-event.deltaY * 0.0016));
      if (nextZoom === current.zoom) return;
      const rect = frame.getBoundingClientRect();
      const centerX = rect.left + rect.width / 2;
      const centerY = rect.top + rect.height / 2;
      const localX = (event.clientX - centerX - current.x) / current.zoom;
      const localY = (event.clientY - centerY - current.y) / current.zoom;
      commitView({
        zoom: nextZoom,
        x: event.clientX - centerX - localX * nextZoom,
        y: event.clientY - centerY - localY * nextZoom,
      });
    };
    frame.addEventListener('wheel', onWheel, { passive: false });
    return () => frame.removeEventListener('wheel', onWheel);
  }, [commitView, disabled]);

  const interactionRef = useRef({ design, onChange: changeDesign, updateElement });
  interactionRef.current = { design, onChange: changeDesign, updateElement };

  const moveDrag = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    const drag = dragRef.current;
    if (!canvas || !drag) return;
    const point = percentFromPoint(canvas, clientX, clientY);
    const dx = point.x - drag.startX;
    const dy = point.y - drag.startY;
    const resized = drag.mode === 'move' ? null : applyResize(drag.origin, drag.mode, dx, dy);
    const next = resized
      ? {
          x: trackPercent(resized.x),
          y: trackPercent(resized.y),
          w: trackPercent(resized.w),
          h: trackPercent(resized.h),
        }
      : {
          x: trackPercent(drag.origin.x + dx),
          y: trackPercent(drag.origin.y + dy),
          w: drag.origin.w,
          h: drag.origin.h,
        };
    drag.pending = next;
    placeElementNode(drag.node, next, drag.line, drag.vertical);
  };

  useEffect(() => {
    const onMove = (event: PointerEvent) => {
      const pan = panRef.current;
      if (pan) {
        commitView({
          zoom: viewRef.current.zoom,
          x: pan.originX + (event.clientX - pan.startX),
          y: pan.originY + (event.clientY - pan.startY),
        });
        return;
      }
      if (!dragRef.current) return;
      moveDrag(event.clientX, event.clientY);
    };
    const onUp = () => {
      const drag = dragRef.current;
      dragRef.current = null;
      if (drag) {
        drag.node.classList.remove('is-dragging');
        if (drag.pending) {
          const live = interactionRef.current;
          live.onChange(
            live.updateElement(live.design, drag.id, {
              x: drag.pending.x,
              y: drag.pending.y,
              ...(drag.mode === 'move' ? {} : { w: drag.pending.w, h: drag.pending.h }),
            }),
          );
        }
      }
      if (panRef.current) {
        panRef.current = null;
        setPanning(false);
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  });

  const startPan = (event: ReactPointerEvent) => {
    if (disabled || event.button !== 0) return;
    if (
      (event.target as HTMLElement | null)?.closest(
        '.ibilz-sticker__el, .ibilz-sticker__ruler-corner, .ibilz-sticker__format, .ibilz-sticker__dock, .ibilz-sticker__side, .ibilz-invoice-design__inspector',
      )
    ) {
      return;
    }
    setSelectedId(null);
    panRef.current = {
      startX: event.clientX,
      startY: event.clientY,
      originX: viewRef.current.x,
      originY: viewRef.current.y,
    };
    setPanning(true);
  };

  const startDrag = (event: ReactPointerEvent, element: LabelElement, mode: DragMode) => {
    event.preventDefault();
    event.stopPropagation();
    const canvas = canvasRef.current;
    if (!canvas || disabled) return;
    const point = percentFromPoint(canvas, event.clientX, event.clientY);
    const node = (event.currentTarget as HTMLElement).closest('.ibilz-sticker__el');
    if (!(node instanceof HTMLElement)) return;
    node.classList.add('is-dragging');
    setSelectedId(element.id);
    dragRef.current = {
      mode,
      id: element.id,
      startX: point.x,
      startY: point.y,
      origin: { x: element.x, y: element.y, w: element.w, h: element.h },
      node,
      line: element.kind === 'line',
      vertical: resolveLineRotate(element) === 'vertical',
    };
  };

  const commitAdded = (next: TDesign, fallbackId: string) => {
    changeDesign(next);
    const added = next.elements.find(
      (item) => !design.elements.some((existing) => existing.id === item.id),
    );
    setSelectedId(added?.id ?? fallbackId);
  };

  const addKind = (kind: string, position?: { x: number; y: number }) => {
    commitAdded(addElement(design, kind, position), kind);
  };

  const addExtra = (id: string, position?: { x: number; y: number }) => {
    if (!addExtraField) return;
    commitAdded(addExtraField(design, id, position), id);
  };

  const dockLabel = (element: LabelElement) =>
    elementDockLabel?.(element) ?? kindLabel[element.kind] ?? element.kind;
  const inspectorNode = selected && inspector ? inspector(selected) : null;
  const inspectorInRail = inspectorPlacement === 'rail' && inspectorNode != null;

  return (
    <div className={cn('ibilz-sticker', className, disabled && 'is-disabled')}>
      {disabled ? <p className="ibilz-sticker__disabled-msg">{disabledMessage}</p> : null}

      <div className="ibilz-sticker__studio">
        <header className="ibilz-sticker__bar">
          <div className="ibilz-sticker__bar-meta">
            <span className="ibilz-sticker__badge">Artboard</span>
            <StickerSizePopover
              widthIn={page.widthIn}
              heightIn={page.heightIn}
              pad={{
                top: pad.top,
                right: pad.right,
                bottom: pad.bottom,
                left: pad.left,
              }}
              disabled={disabled}
              presets={sizePresets}
              dialogLabel={sizeDialogLabel}
              onChange={(size) => changeDesign(setPage(design, size))}
            />
          </div>
          <div className="ibilz-sticker__zoom" role="group" aria-label="Artboard zoom">
            <button
              type="button"
              className="ibilz-sticker__zoom-step"
              disabled={disabled || view.zoom <= MIN_ZOOM}
              aria-label="Zoom out"
              onClick={() => zoomBy(1 / 1.15)}
            >
              −
            </button>
            <button
              type="button"
              className="ibilz-sticker__zoom-value"
              disabled={disabled}
              title="Reset view"
              onClick={resetView}
            >
              {Math.round(view.zoom * 100)}%
            </button>
            <button
              type="button"
              className="ibilz-sticker__zoom-step"
              disabled={disabled || view.zoom >= MAX_ZOOM}
              aria-label="Zoom in"
              onClick={() => zoomBy(1.15)}
            >
              +
            </button>
          </div>
          <div className="ibilz-sticker__bar-actions">
            {barActions}
            <button
              type="button"
              className="ibilz-sticker__reset"
              disabled={disabled}
              onClick={() => {
                changeDesign(getDefault());
                setSelectedId(null);
                resetView();
              }}
            >
              Reset layout
            </button>
          </div>
        </header>

        <div className="ibilz-sticker__body">
          <div className="ibilz-sticker__stage">
            <div className="ibilz-sticker__dock" role="toolbar" aria-label={toolbarLabel}>
              {design.elements.map((element) => (
                <div
                  key={element.id}
                  className={cn('ibilz-sticker__pill', element.id === selectedId && 'is-active')}
                >
                  <button
                    type="button"
                    disabled={disabled}
                    className="ibilz-sticker__pill-btn"
                    onClick={() => setSelectedId(element.id)}
                  >
                    <KindGlyph kind={element.kind} />
                    {dockLabel(element)}
                  </button>
                  <button
                    type="button"
                    className="ibilz-sticker__pill-remove"
                    disabled={disabled}
                    aria-label={`Remove ${dockLabel(element)}`}
                    onClick={() => {
                      changeDesign(removeElement(design, element.id));
                      if (selectedId === element.id) setSelectedId(null);
                    }}
                  >
                    ×
                  </button>
                </div>
              ))}
              {unused.length > 0 || unusedExtra.length > 0 ? (
                <span className="ibilz-sticker__dock-split" aria-hidden />
              ) : null}
              {unused.map((kind) => (
                <button
                  key={kind}
                  type="button"
                  disabled={disabled}
                  draggable={!disabled}
                  className="ibilz-sticker__pill ibilz-sticker__pill--add"
                  onClick={() => addKind(kind)}
                  onDragStart={(event) => {
                    event.dataTransfer.setData('text/label-kind', kind);
                    event.dataTransfer.effectAllowed = 'copy';
                  }}
                >
                  <span className="ibilz-sticker__pill-plus">+</span>
                  <KindGlyph kind={kind} />
                  {kindLabel[kind] ?? kind}
                </button>
              ))}
              {unusedExtra.map((field) => (
                <button
                  key={field.id}
                  type="button"
                  disabled={disabled}
                  draggable={!disabled}
                  className="ibilz-sticker__pill ibilz-sticker__pill--add"
                  onClick={() => addExtra(field.id)}
                  onDragStart={(event) => {
                    event.dataTransfer.setData('text/label-field', field.id);
                    event.dataTransfer.effectAllowed = 'copy';
                  }}
                >
                  <span className="ibilz-sticker__pill-plus">+</span>
                  <KindGlyph kind="parameter" />
                  {field.label}
                </button>
              ))}
            </div>
            {drawTools.length > 0 ? (
              <div className="ibilz-sticker__tools" role="toolbar" aria-label="Drawing tools">
                {drawTools.map((kind) => (
                  <button
                    key={kind}
                    type="button"
                    disabled={disabled}
                    draggable={!disabled}
                    className="ibilz-sticker__pill ibilz-sticker__pill--add ibilz-sticker__pill--tool"
                    onClick={() => addKind(kind)}
                    onDragStart={(event) => {
                      event.dataTransfer.setData('text/label-kind', kind);
                      event.dataTransfer.effectAllowed = 'copy';
                    }}
                  >
                    <span className="ibilz-sticker__pill-plus">+</span>
                    <KindGlyph kind={kind} />
                    {kindLabel[kind] ?? kind}
                  </button>
                ))}
              </div>
            ) : null}
            <div
              ref={frameRef}
              className={cn('ibilz-sticker__frame', panning && 'is-panning')}
              style={{
                '--sticker-w': String(page.widthIn),
                '--sticker-h': String(page.heightIn),
                '--sticker-zoom': String(view.zoom),
                '--sticker-pan-x': `${view.x}px`,
                '--sticker-pan-y': `${view.y}px`,
              } as CSSProperties}
              onPointerDown={startPan}
              onDoubleClick={(event) => {
                if (
                  (event.target as HTMLElement | null)?.closest(
                    '.ibilz-sticker__el, .ibilz-sticker__ruler-corner, .ibilz-sticker__format, .ibilz-sticker__dock, .ibilz-sticker__side, .ibilz-invoice-design__inspector',
                  )
                ) {
                  return;
                }
                resetView();
              }}
            >
            {selected && isTextKind(selected.kind) && !disabled ? (
              <TextFormatBar
                disabled={disabled}
                style={resolveTextStyle(selected)}
                freeText={
                  selected.kind === 'text' || editableTextKinds?.includes(selected.kind)
                    ? (selected.text ?? '')
                    : undefined
                }
                textMaxLength={textMaxLength}
                parameterLayout={
                  selected.kind === 'parameter' ? resolveParameterLayout(selected) : undefined
                }
                onChange={(patch) => changeDesign(updateElement(design, selected.id, patch))}
              />
            ) : null}
            {inspectorPlacement === 'overlay' ? inspectorNode : null}
            {selected && selected.kind === 'line' && !disabled ? (
              <LineFormatBar
                disabled={disabled}
                rotate={resolveLineRotate(selected)}
                onRotate={(next) => changeDesign(updateElement(design, selected.id, rotateLineBox(selected, next)))}
              />
            ) : null}
            <div
              ref={pageRef}
              className="ibilz-sticker__canvas"
              style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})` }}
            >
              {underlaySrc ? <img className="ibilz-sticker__underlay" src={underlaySrc} alt="" /> : null}
              <div
                ref={canvasRef}
                className="ibilz-sticker__artboard"
                style={{
                  left: `${pad.leftPct}%`,
                  top: `${pad.topPct}%`,
                  width: `${100 - pad.leftPct - pad.rightPct}%`,
                  height: `${100 - pad.topPct - pad.bottomPct}%`,
                }}
                onDragOver={(event) => {
                  if (disabled) return;
                  event.preventDefault();
                }}
                onDrop={(event) => {
                  if (disabled) return;
                  event.preventDefault();
                  const extraId = event.dataTransfer.getData('text/label-field');
                  const kind = event.dataTransfer.getData('text/label-kind');
                  if (!canvasRef.current) return;
                  const point = percentFromPoint(canvasRef.current, event.clientX, event.clientY);
                  const position = { x: snapPercent(point.x - 10), y: snapPercent(point.y - 8) };
                  if (extraId && extraFields?.some((field) => field.id === extraId)) {
                    addExtra(extraId, position);
                    return;
                  }
                  if (!kinds.includes(kind)) return;
                  addKind(kind, position);
                }}
              >
              {design.elements.map((element) => {
                const isSelected = element.id === selectedId;
                const textStyle = isTextKind(element.kind) ? resolveTextStyle(element) : null;
                const custom = renderElement?.(element) ?? null;
                return (
                  <div
                    key={element.id}
                    role="button"
                    tabIndex={disabled ? -1 : 0}
                    className={cn(
                      'ibilz-sticker__el',
                      element.kind === 'line' && 'is-line',
                      custom && 'is-block',
                      isTextKind(element.kind) && 'is-text',
                      (element.kind === 'barcode' ||
                        element.kind === 'qr' ||
                        element.kind === 'codeGraphic') &&
                        'is-graphic',
                      isSelected && 'is-selected',
                    )}
                    style={
                      element.kind === 'line'
                        ? lineElementStyle(element)
                        : {
                            left: `${element.x}%`,
                            top: `${element.y}%`,
                            width: `${element.w}%`,
                            height: `${element.h}%`,
                          }
                    }
                    onPointerDown={(event) => startDrag(event, element, 'move')}
                  >
                    {custom ? (
                      custom
                    ) : element.kind === 'barcode' || (element.kind === 'codeGraphic' && design.codeType !== 'qr') ? (
                      <LiveBarcode value={graphicValue} />
                    ) : element.kind === 'qr' || element.kind === 'codeGraphic' ? (
                      <LiveQr value={graphicValue} />
                    ) : element.kind === 'line' ? (
                      <span
                        className={cn(
                          'ibilz-sticker__el-line',
                          resolveLineRotate(element) === 'vertical' ? 'is-v' : 'is-h',
                        )}
                        aria-hidden
                      />
                    ) : textStyle ? (
                      <LabelElementText
                        kind={element.kind}
                        text={previewText(element)}
                        fontSize={textStyle.fontSize}
                        fontWeight={textStyle.fontWeight}
                        textAlign={textStyle.textAlign}
                        widthIn={page.widthIn}
                        parameterLayout={element.parameterLayout}
                      />
                    ) : null}
                    {isSelected && !disabled ? (
                      <>
                        {(element.kind === 'line'
                          ? resolveLineRotate(element) === 'vertical'
                            ? (['n', 's'] as const)
                            : (['e', 'w'] as const)
                          : (['nw', 'ne', 'sw', 'se'] as const)
                        ).map((handle) => (
                          <span
                            key={handle}
                            className={cn('ibilz-sticker__handle', `ibilz-sticker__handle--${handle}`)}
                            style={{ cursor: HANDLE_CURSORS[handle] }}
                            onPointerDown={(event) => startDrag(event, element, handle)}
                          />
                        ))}
                      </>
                    ) : null}
                  </div>
                );
              })}
              </div>
            </div>
            <ArtboardRulers
              frameRef={frameRef}
              widthIn={page.widthIn}
              heightIn={page.heightIn}
              pad={pad}
              selected={selected}
              view={view}
            />
            </div>
            {inspectorInRail ? (
              <aside className="ibilz-sticker__side" aria-label="Selection settings">
                {inspectorNode}
              </aside>
            ) : null}
            <p className="ibilz-sticker__hint">
              Scroll to zoom · drag empty area to pan · arrows to nudge · Shift+arrows for larger steps · Delete to remove
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
