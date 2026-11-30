import { createContext, useContext, useEffect, type ReactNode } from 'react';
import {
  DEFAULT_BASE_CURRENCY,
  formatCurrencyAmount,
  localeForCurrency,
  resolveBaseCurrency,
  setActiveBaseCurrency,
  type BaseCurrencyCode,
} from '@imake/shared';

const CurrencyContext = createContext<{ currency: BaseCurrencyCode; locale: string }>({
  currency: DEFAULT_BASE_CURRENCY,
  locale: localeForCurrency(DEFAULT_BASE_CURRENCY),
});

let defaultCurrency: BaseCurrencyCode = DEFAULT_BASE_CURRENCY;

export function setDefaultMoneyFormat(currency?: string | null) {
  const meta = resolveBaseCurrency(currency);
  defaultCurrency = meta.code;
  setActiveBaseCurrency(meta.code);
}

export function CurrencyProvider({
  currency,
  locale,
  children,
}: {
  currency?: string | null;
  locale?: string | null;
  children: ReactNode;
}) {
  const meta = resolveBaseCurrency(currency);
  const resolvedLocale = locale || meta.locale;
  useEffect(() => {
    setDefaultMoneyFormat(meta.code);
  }, [meta.code]);
  return (
    <CurrencyContext.Provider value={{ currency: meta.code, locale: resolvedLocale }}>
      {children}
    </CurrencyContext.Provider>
  );
}

export function useMoneyFormat() {
  return useContext(CurrencyContext);
}

function parseMoneyValue(value: string | number): number {
  const num =
    typeof value === 'string' ? Number(value.replace(/,/g, '').trim()) : value;
  return Number.isFinite(num) ? num : Number.NaN;
}

function formatCompactDigits(value: number): string {
  const abs = Math.abs(value);
  const fractionDigits = abs >= 100 ? 0 : 1;
  if (fractionDigits === 0) {
    return String(Math.round(value));
  }
  const rounded = Number(value.toFixed(fractionDigits));
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(fractionDigits);
}

export function formatCompactNumber(value: string | number): string {
  const num = parseMoneyValue(value);
  if (!Number.isFinite(num)) return String(value);

  const abs = Math.abs(num);
  if (abs >= 1_000_000_000) return `${formatCompactDigits(num / 1_000_000_000)}B`;
  if (abs >= 1_000_000) return `${formatCompactDigits(num / 1_000_000)}M`;
  if (abs >= 1_000) return `${formatCompactDigits(num / 1_000)}K`;
  return String(Math.round(num));
}

export function formatMoney(value: string, currency: string = defaultCurrency): string {
  const num = parseMoneyValue(value);
  return formatCurrencyAmount(Number.isFinite(num) ? num : 0, currency);
}

export function formatRs(value: string): string {
  return formatMoney(value);
}

export function formatCompactMoney(value: string | number, currency: string = defaultCurrency): string {
  const num = parseMoneyValue(value);
  if (!Number.isFinite(num)) return formatMoney(String(value), currency);
  if (Math.abs(num) < 1_000) return formatMoney(String(num), currency);

  const symbol = resolveBaseCurrency(currency).symbol;
  return `${symbol} ${formatCompactNumber(num)}`;
}

export function formatDateTime(iso: string, timeZone = 'Asia/Colombo', locale = 'en-LK'): string {
  return new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone,
  }).format(new Date(iso));
}

export function formatLedgerDate(iso: string, timeZone = 'Asia/Colombo', locale = 'en-LK'): string {
  return new Intl.DateTimeFormat(locale, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone,
  }).format(new Date(iso));
}

export function MoneyText({ value, currency }: { value: string; currency?: string }) {
  const format = useMoneyFormat();
  return (
    <span className="whitespace-nowrap tabular-nums">
      {formatMoney(value, currency ?? format.currency)}
    </span>
  );
}

export function CompactMoneyText({ value, currency }: { value: string; currency?: string }) {
  const format = useMoneyFormat();
  return (
    <span className="whitespace-nowrap tabular-nums">
      {formatCompactMoney(value, currency ?? format.currency)}
    </span>
  );
}

export function DateTimeText({ value }: { value: string }) {
  return <span className="whitespace-nowrap">{formatDateTime(value)}</span>;
}

export function LedgerDateText({ value }: { value: string }) {
  return <span className="whitespace-nowrap">{formatLedgerDate(value)}</span>;
}
