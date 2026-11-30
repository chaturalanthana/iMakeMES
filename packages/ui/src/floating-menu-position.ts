export type FloatingMenuPosition = {
  top: number;
  left: number;
  width: number;
  minWidth?: number;
  maxWidth?: number;
  maxHeight: number;
};

type MeasureOptions = {
  preferredMaxHeight?: number;
  preferredMinWidth?: number;
  gap?: number;
  viewportPadding?: number;
  menu?: HTMLElement | null;
  widthForMenu?: boolean;
};

export function resolveFloatingMenuAnchor(root: HTMLElement): HTMLElement {
  return root.querySelector('input, button, textarea, select') ?? root;
}

export function measureFloatingMenuPosition(
  anchor: HTMLElement,
  options: MeasureOptions = {},
): FloatingMenuPosition {
  const viewportPadding = options.viewportPadding ?? 8;
  const gap = options.gap ?? 2;
  const preferredMaxHeight = options.preferredMaxHeight ?? 224;
  const menu = options.menu ?? null;
  const rect = anchor.getBoundingClientRect();
  const spaceBelow = window.innerHeight - rect.bottom - viewportPadding;
  const spaceAbove = rect.top - viewportPadding;
  const inputWidth = Math.ceil(rect.width);
  const viewportMax = Math.max(inputWidth, window.innerWidth - viewportPadding * 2);
  const contentWidth = menu
    ? Math.ceil(Math.max(menu.scrollWidth, menu.getBoundingClientRect().width))
    : 0;
  const minWidth = options.widthForMenu
    ? Math.min(viewportMax, Math.max(inputWidth, options.preferredMinWidth ?? 0))
    : undefined;
  const maxWidth = options.widthForMenu ? viewportMax : undefined;
  const width = options.widthForMenu
    ? Math.min(maxWidth!, Math.max(minWidth!, contentWidth))
    : inputWidth;

  let left = rect.left;
  if (options.widthForMenu && left + width > window.innerWidth - viewportPadding) {
    left = Math.max(viewportPadding, window.innerWidth - viewportPadding - width);
  }

  if (spaceBelow >= 120 || spaceBelow >= spaceAbove) {
    return {
      top: rect.bottom + gap,
      left,
      width,
      minWidth,
      maxWidth,
      maxHeight: Math.max(96, Math.min(preferredMaxHeight, spaceBelow - gap)),
    };
  }

  const maxHeight = Math.max(96, Math.min(preferredMaxHeight, spaceAbove - gap));
  const menuHeight = menu
    ? Math.min(maxHeight, Math.max(menu.offsetHeight, menu.getBoundingClientRect().height))
    : maxHeight;

  return {
    top: Math.max(viewportPadding, rect.top - gap - menuHeight),
    left,
    width,
    minWidth,
    maxWidth,
    maxHeight,
  };
}
