export const DEFAULT_BASE_CURRENCY = 'LKR' as const;

export type BaseCurrencyCode = 'LKR' | 'USD' | 'EUR' | 'GBP' | 'INR';

export type BaseCurrency = {
  code: BaseCurrencyCode;
  name: string;
  symbol: string;
  locale: string;
  countries: string[];
};

export type CurrencyCountryOption = {
  code: string;
  country: string;
  name: string;
  label: string;
};

const CURRENCIES: BaseCurrency[] = [
  { code: 'LKR', name: 'Sri Lankan Rupee', symbol: 'Rs', locale: 'en-LK', countries: ['Sri Lanka'] },
  { code: 'USD', name: 'US Dollar', symbol: '$', locale: 'en-US', countries: ['United States'] },
  { code: 'EUR', name: 'Euro', symbol: '€', locale: 'de-DE', countries: ['Germany'] },
  { code: 'GBP', name: 'Pound Sterling', symbol: '£', locale: 'en-GB', countries: ['United Kingdom'] },
  { code: 'INR', name: 'Indian Rupee', symbol: '₹', locale: 'en-IN', countries: ['India'] },
];

const CURRENCY_MAP = new Map(CURRENCIES.map((item) => [item.code, item]));

export const CURRENCY_COUNTRY_OPTIONS: CurrencyCountryOption[] = CURRENCIES.flatMap((def) =>
  def.countries.map((country) => ({
    code: def.code,
    country,
    name: def.name,
    label: `${country} — ${def.code}`,
  })),
);

export function resolveBaseCurrency(value?: string | null): BaseCurrency {
  const found = value ? CURRENCY_MAP.get(value as BaseCurrencyCode) : undefined;
  return found ?? CURRENCY_MAP.get(DEFAULT_BASE_CURRENCY)!;
}

export function localeForCurrency(value?: string | null): string {
  return resolveBaseCurrency(value).locale;
}

export function currencyClosedLabel(value?: string | null): string {
  const meta = resolveBaseCurrency(value);
  if (meta.countries.length === 1) return `${meta.countries[0]} — ${meta.code}`;
  return `${meta.code} — ${meta.name}`;
}

export function searchCurrencyOptions(query: string): CurrencyCountryOption[] {
  const needle = query.trim().toLowerCase();
  if (!needle || needle === '%' || needle === '*') return CURRENCY_COUNTRY_OPTIONS;
  return CURRENCY_COUNTRY_OPTIONS.filter(
    (item) =>
      item.country.toLowerCase().includes(needle) ||
      item.code.toLowerCase().includes(needle) ||
      item.name.toLowerCase().includes(needle) ||
      item.label.toLowerCase().includes(needle),
  );
}

let activeBaseCurrency: string = DEFAULT_BASE_CURRENCY;

export function setActiveBaseCurrency(value?: string | null) {
  activeBaseCurrency = resolveBaseCurrency(value).code;
}

export function formatCurrencyAmount(value: number, currency?: string | null): string {
  const meta = resolveBaseCurrency(currency ?? activeBaseCurrency);
  const amount = Number.isFinite(value) ? value : 0;
  const formatted = amount.toLocaleString(meta.locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${meta.symbol} ${formatted}`;
}
