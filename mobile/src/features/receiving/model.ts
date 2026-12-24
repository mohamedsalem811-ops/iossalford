/**
 * The page استلام بضاعة (M4): what is typed for each piece of a delivery, its costs in the
 * currency of the supplier's invoice, and what is saved from it.
 */
import type { DeliveryInput } from '@/domain/deliveries';
import type { Product } from '@/domain/products';
import { parseHundredths, parseThousandths } from '@/lib/digits';
import {
  editableDinars,
  editableUsd,
  formatDinars,
  formatLyd,
  formatUsd,
  lydToUsd,
  usdToLyd,
} from '@/lib/money';
import { matchesSearch } from '@/lib/search';

export type Row = { productId: number; quantity: number; cost: string };

export type DeliveryForm = {
  supplier: string;
  invoiceNo: string;
  currency: 'LYD' | 'USD';
  rows: Row[];
};

export const EMPTY_DELIVERY: DeliveryForm = {
  supplier: '',
  invoiceNo: '',
  currency: 'LYD',
  rows: [],
};

type Costed = Pick<Product, 'cost' | 'costUsd'>;

/** A piece's cost as it is now, as typed in the delivery's currency. */
export function costNow(p: Costed, currency: 'LYD' | 'USD', rate: number): string {
  if (currency === 'LYD') return editableDinars(p.cost);
  return editableUsd(p.costUsd ?? lydToUsd(p.cost, rate));
}

/** One more of a piece: a new row with its cost, or one added to its row. The newest is first. */
export function addPiece(f: DeliveryForm, p: Costed & { id: number }, rate: number): DeliveryForm {
  const had = f.rows.find((r) => r.productId === p.id);
  const row = had
    ? { ...had, quantity: had.quantity + 1 }
    : { productId: p.id, quantity: 1, cost: costNow(p, f.currency, rate) };
  return {
    ...f,
    rows: had ? f.rows.map((r) => (r.productId === p.id ? row : r)) : [row, ...f.rows],
  };
}

export const setRow = (f: DeliveryForm, productId: number, patch: Partial<Row>): DeliveryForm => ({
  ...f,
  rows: f.rows.map((r) => (r.productId === productId ? { ...r, ...patch } : r)),
});

const typedCost = (text: string, currency: 'LYD' | 'USD') =>
  currency === 'USD' ? parseHundredths(text) : parseThousandths(text);

/**
 * What a row's cost saves: null keeps the piece's own cost (nothing typed, or a cost in dinars
 * only shown in dollars, so that the conversion doesn't change it by a dirham).
 */
export function costToSave(
  r: Row,
  p: Costed,
  currency: 'LYD' | 'USD',
  rate: number,
): number | null {
  if (currency === 'USD' && p.costUsd === null && r.cost === costNow(p, currency, rate))
    return null;
  return typedCost(r.cost, currency);
}

/** Changes the currency, with the costs typed so far converted. */
export function switchCurrency(
  f: DeliveryForm,
  currency: 'LYD' | 'USD',
  pieces: Map<number, Costed>,
  rate: number,
): DeliveryForm {
  if (currency === f.currency) return f;
  return {
    ...f,
    currency,
    rows: f.rows.map((r) => {
      const p = pieces.get(r.productId);
      // Its own cost stays its own cost.
      if (p && r.cost === costNow(p, f.currency, rate))
        return { ...r, cost: costNow(p, currency, rate) };
      const n = typedCost(r.cost, f.currency);
      if (n === null) return r;
      return {
        ...r,
        cost:
          currency === 'USD' ? editableUsd(lydToUsd(n, rate)) : editableDinars(usdToLyd(n, rate)),
      };
    }),
  };
}

/** Under a row's cost: what it was, when it changes. */
export function costNote(r: Row, p: Costed, currency: 'LYD' | 'USD', rate: number): string {
  const n = costToSave(r, p, currency, rate);
  const now = n === null ? p.cost : currency === 'USD' ? usdToLyd(n, rate) : n;
  if (now === p.cost) return p.cost > 0 ? 'مثل السابق' : 'اكتب التكلفة';
  const was = p.cost > 0 ? `كانت ${formatDinars(p.cost)}` : '';
  if (currency === 'LYD') return was || 'تكلفة جديدة';
  return [`= ${formatLyd(now)}`, was].filter(Boolean).join(' • ');
}

const rowCost = (r: Row, p: Costed, currency: 'LYD' | 'USD', rate: number) =>
  typedCost(r.cost, currency) ?? typedCost(costNow(p, currency, rate), currency) ?? 0;

/** Money of the delivery, in its own currency. */
export const formatIn = (n: number, currency: 'LYD' | 'USD') =>
  currency === 'USD' ? formatUsd(n) : formatLyd(n);

export const rowTotal = (r: Row, p: Costed, currency: 'LYD' | 'USD', rate: number) =>
  r.quantity * rowCost(r, p, currency, rate);

export function deliveryTotals(f: DeliveryForm, pieces: Map<number, Costed>, rate: number) {
  let count = 0;
  let total = 0;
  for (const r of f.rows) {
    const p = pieces.get(r.productId);
    if (!p) continue;
    count += r.quantity;
    total += rowTotal(r, p, f.currency, rate);
  }
  return { count, total };
}

/** What is saved: the rows with pieces that came. */
export function deliveryInput(
  f: DeliveryForm,
  pieces: Map<number, Costed>,
  rate: number,
): DeliveryInput {
  return {
    supplier: f.supplier,
    invoiceNo: f.invoiceNo,
    currency: f.currency,
    lines: f.rows.flatMap((r) => {
      const p = pieces.get(r.productId);
      return p && r.quantity > 0
        ? [
            {
              productId: r.productId,
              quantity: r.quantity,
              cost: costToSave(r, p, f.currency, rate),
            },
          ]
        : [];
    }),
  };
}

const MOST_FOUND = 8;
/** The pieces a search finds, for a list under its box; nothing typed finds none. */
export function findPieces(products: Product[], search: string): Product[] {
  if (!search.trim()) return [];
  return products
    .filter((p) => matchesSearch(search, [p.name, p.sku, p.barcode, p.brand, p.size, p.color]))
    .slice(0, MOST_FOUND);
}
