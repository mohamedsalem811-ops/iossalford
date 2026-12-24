/**
 * Splitting a payment (M4) on the number pad: an amount for each way, as typed. Tapping a way with
 * nothing in it gives it what is left, so two ways take one amount typed and one tap.
 */
import { formatDinars, formatLyd } from '@/lib/money';
import {
  noPaid,
  PAYMENT_METHODS,
  type PaidParts,
  type PaymentMethod,
} from '@/domain/payment-parts';

export type SplitDraft = {
  texts: Record<PaymentMethod, string>;
  selected: PaymentMethod | null;
  /** The next key starts the amount again (the way was just tapped). */
  fresh: boolean;
};

const DIRHAMS = 1000;
/** Dirhams as the pad types them: "350", "12.5". */
const asText = (n: number) => (n > 0 ? formatDinars(n).replace(/,/g, '') : '');
const amountOf = (text: string) => Math.round(Number(text || 0) * DIRHAMS);

export const startSplit = (parts: PaidParts | null): SplitDraft => {
  const p = parts ?? noPaid();
  return {
    texts: {
      cash: asText(p.cash),
      card: asText(p.card),
      transfer: asText(p.transfer),
      credit: asText(p.credit),
    },
    selected: null,
    fresh: true,
  };
};

export const partsOf = (d: SplitDraft): PaidParts => ({
  cash: amountOf(d.texts.cash),
  card: amountOf(d.texts.card),
  transfer: amountOf(d.texts.transfer),
  credit: amountOf(d.texts.credit),
});

/** What is left to share (less than zero: too much was typed). */
export const leftOf = (d: SplitDraft, due: number) =>
  PAYMENT_METHODS.reduce((left, m) => left - amountOf(d.texts[m]), due);

/** Chooses a way to type; an empty one takes what is left. */
export function pickWay(d: SplitDraft, m: PaymentMethod, due: number): SplitDraft {
  const left = leftOf(d, due);
  const fill = amountOf(d.texts[m]) === 0 && left > 0;
  return {
    texts: fill ? { ...d.texts, [m]: asText(left) } : d.texts,
    selected: m,
    fresh: true,
  };
}

/** A key of the pad: a digit, the point, or 'del'. Up to 999,999 dinars and 3 decimals. */
export function pressKey(d: SplitDraft, key: string): SplitDraft {
  const m = d.selected ?? 'cash';
  const now = d.fresh ? '' : d.texts[m];
  const next = key === 'del' ? now.slice(0, -1) : key === '.' && !now ? '0.' : now + key;
  if (!/^\d{0,6}(\.\d{0,3})?$/.test(next)) return d;
  return {
    texts: { ...d.texts, [m]: next.replace(/^0+(?=\d)/, '') },
    selected: m,
    fresh: false,
  };
}

/** Under the total: what is left, what is too much, or null when the parts add up. */
export const leftText = (left: number) =>
  left === 0 ? null : left > 0 ? `بقي ${formatLyd(left)}` : `زيادة ${formatLyd(-left)}`;
