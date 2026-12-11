// Prices in the language's own money: lira in Turkish, dollars in English. Stores
// answer in dollars (Steam sells to Turkey in dollars too); a price is turned into
// lira with the European Central Bank's rates, which the Rust side keeps for half a day.
import { t, lang, locale } from './i18n';

/** how many of each currency make one dollar */
let perUsd: Record<string, number> = {};

export function setRates(v: unknown) {
  const r = (v as { rates?: Record<string, number> } | null)?.rates;
  if (r && typeof r === 'object') perUsd = { ...r, USD: 1 };
}

/** the currency prices are shown in */
export const shown = (): string => (lang === 'en' ? 'USD' : 'TRY');

const rate = (cur: string) => (cur === 'USD' ? 1 : perUsd[cur]);

/** an amount in the shown currency; null when there is no rate for it yet */
export function toShown(amount: number, from: string): number | null {
  const to = shown();
  if (from === to) return amount;
  const a = rate(from), b = rate(to);
  return a && b ? (amount / a) * b : null;
}

/** an amount in the shown currency back in the store's own (for a price to wait for) */
export function fromShown(amount: number, to: string): number | null {
  const from = shown();
  if (from === to) return amount;
  const a = rate(from), b = rate(to);
  return a && b ? (amount / a) * b : null;
}

function format(amount: number, currency: string) {
  // lira reads best without kuruş once it is a few hundred
  const whole = amount % 1 === 0 || (currency === 'TRY' && amount >= 100);
  try {
    return new Intl.NumberFormat(locale, { style: 'currency', currency, maximumFractionDigits: whole ? 0 : 2, minimumFractionDigits: whole ? 0 : 2 }).format(amount);
  } catch {
    return `${amount.toFixed(2)} ${currency}`;
  }
}

/** a price as text, in the shown currency (as the store gave it until the rates are in) */
export function money(amount: number, currency: string) {
  if (amount === 0) return t('Ücretsiz');
  const v = toShown(amount, currency);
  return v == null ? format(amount, currency) : format(v, shown());
}

/** the currency Steam wrote a price in ("$9.99", "₺199,00", "9,99€") */
export function guessCurrency(formatted: string | null | undefined) {
  const s = formatted ?? '';
  if (s.includes('₺') || s.includes('TL')) return 'TRY';
  if (s.includes('€')) return 'EUR';
  if (s.includes('£')) return 'GBP';
  return 'USD';
}

/** a Steam price in cents, shown; Steam's own text when there is no number */
export function steamMoney(cents: number | null | undefined, currency: string | null | undefined, formatted?: string | null) {
  if (cents == null) return formatted ?? null;
  return money(cents / 100, currency ?? guessCurrency(formatted));
}
