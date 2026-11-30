import type { LiveSearchItem } from '@imake/shared';

export type StudioUom = {
  code: string;
  name: string;
};

const STORAGE_KEY = 'imake.studio.uom-catalog';

const DEFAULT_UOMS: StudioUom[] = [
  { code: 'KG', name: 'Kilogram' },
  { code: 'G', name: 'Gram' },
  { code: 'LB', name: 'Pound' },
  { code: 'PCS', name: 'Pieces' },
  { code: 'M', name: 'Metre' },
  { code: 'MM', name: 'Millimetre' },
  { code: 'L', name: 'Litre' },
  { code: 'ML', name: 'Millilitre' },
];

export function loadUomCatalog(): StudioUom[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(DEFAULT_UOMS));
      return [...DEFAULT_UOMS];
    }
    const parsed = JSON.parse(raw) as StudioUom[];
    if (!Array.isArray(parsed) || parsed.length === 0) return [...DEFAULT_UOMS];
    return parsed.map((item) => ({
      code: String(item.code ?? '').toUpperCase(),
      name: String(item.name ?? item.code ?? ''),
    }));
  } catch {
    return [...DEFAULT_UOMS];
  }
}

export function saveUomCatalog(items: StudioUom[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
}

export function upsertUom(uom: StudioUom): StudioUom[] {
  const code = uom.code.trim().toUpperCase();
  const name = uom.name.trim() || code;
  const current = loadUomCatalog();
  const next = current.some((item) => item.code === code)
    ? current.map((item) => (item.code === code ? { code, name } : item))
    : [...current, { code, name }];
  saveUomCatalog(next);
  return next;
}

export function searchUoms(query: string): LiveSearchItem[] {
  const needle = query.trim().toLowerCase();
  const items = loadUomCatalog();
  const filtered = !needle || needle === '%'
    ? items
    : items.filter(
        (item) =>
          item.code.toLowerCase().includes(needle) || item.name.toLowerCase().includes(needle),
      );
  return filtered.slice(0, 40).map((item) => ({
    id: item.code,
    label: item.code,
    secondary: item.name,
  }));
}

export function uomItem(code: string): LiveSearchItem | null {
  const found = loadUomCatalog().find((item) => item.code === code.toUpperCase());
  if (!found) {
    if (!code.trim()) return null;
    return { id: code.toUpperCase(), label: code.toUpperCase(), secondary: code.toUpperCase() };
  }
  return { id: found.code, label: found.code, secondary: found.name };
}
