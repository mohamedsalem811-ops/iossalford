/**
 * Split payment (M4): the money due on a sale, by the way it is paid (كاش، بطاقة، تحويل، آجل), and
 * the money of a return, by the way it goes back. Pure sums and words, for the rules and screens.
 */
import { formatDinars, formatLyd } from '@/lib/money';

export const PAYMENT_METHODS = ['cash', 'card', 'transfer', 'credit'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
export const PAYMENT_LABELS: Record<PaymentMethod, string> = {
  cash: 'كاش',
  card: 'بطاقة',
  transfer: 'تحويل',
  credit: 'آجل',
};

/** How the money of a return went back (J2). Only 'cash' leaves the drawer. */
export const REFUND_METHODS = ['cash', 'card', 'transfer', 'balance', 'debt'] as const;
export type RefundMethod = (typeof REFUND_METHODS)[number];
export const REFUND_METHOD_LABELS: Record<RefundMethod, string> = {
  cash: 'كاش',
  card: 'بطاقة',
  transfer: 'تحويل',
  balance: 'رصيد للزبون',
  debt: 'خصم من الدين',
};

/** What is paid each way, in dirhams. */
export type PaidParts = Record<PaymentMethod, number>;
/** What goes back each way, in dirhams. */
export type BackParts = Record<RefundMethod, number>;

export const noPaid = (): PaidParts => ({ cash: 0, card: 0, transfer: 0, credit: 0 });
export const noBack = (): BackParts => ({ cash: 0, card: 0, transfer: 0, balance: 0, debt: 0 });

/** For a query on sales: what was paid each way in all, one row of PaidParts. */
export const PAID_SUMS = PAYMENT_METHODS.map((m) => `coalesce(sum(paid_${m}), 0) ${m}`).join(', ');
/** For a query on returns: what went back each way in all, one row of BackParts. */
export const BACK_SUMS = REFUND_METHODS.map((m) => `coalesce(sum(back_${m}), 0) ${m}`).join(', ');

/** The ways with money in them, in their fixed order. */
export const paidWays = (p: PaidParts) => PAYMENT_METHODS.filter((m) => p[m] > 0);
export const backWays = (b: BackParts) => REFUND_METHODS.filter((m) => b[m] > 0);

/** Paid more than one way. */
export const isSplit = (p: PaidParts) => paidWays(p).length > 1;

export const partsSum = (p: PaidParts) => p.cash + p.card + p.transfer + p.credit;

/** The main way of a split: the money way with the most in it (آجل only when it is the only one). */
export function mainWay(p: PaidParts): PaymentMethod {
  const money = (['cash', 'card', 'transfer'] as const).filter((m) => p[m] > 0);
  if (!money.length) return p.credit > 0 ? 'credit' : 'cash';
  return money.reduce((best, m) => (p[m] > p[best] ? m : best));
}

type Paid = { paymentMethod: PaymentMethod; paid: PaidParts };

/** How a sale was paid, short: «كاش», «كاش + بطاقة». */
export const paidLabel = (s: Paid) =>
  isSplit(s.paid)
    ? paidWays(s.paid)
        .map((m) => PAYMENT_LABELS[m])
        .join(' + ')
    : PAYMENT_LABELS[s.paymentMethod];

/** «كاش 500 + بطاقة 350». */
export const partsText = (p: PaidParts) =>
  paidWays(p)
    .map((m) => `${PAYMENT_LABELS[m]} ${formatDinars(p[m])}`)
    .join(' + ');

/** How a sale was paid, with the sums when there is more than one way. */
export const paidText = (s: Paid) =>
  isSplit(s.paid) ? partsText(s.paid) : PAYMENT_LABELS[s.paymentMethod];

/** How the money of a return went back: «كاش», or «خصم من الدين 350 + كاش 100». */
export function backText(r: { refundMethod: RefundMethod; back: BackParts }): string {
  const ways = (['debt', 'cash', 'card', 'transfer', 'balance'] as const).filter(
    (m) => r.back[m] > 0,
  );
  if (ways.length < 2) return REFUND_METHOD_LABELS[r.refundMethod];
  return ways.map((m) => `${REFUND_METHOD_LABELS[m]} ${formatDinars(r.back[m])}`).join(' + ');
}

/** Why these parts can't pay what is due, or null. */
export function partsProblem(p: PaidParts, due: number): string | null {
  if (PAYMENT_METHODS.some((m) => !Number.isInteger(p[m]) || p[m] < 0))
    return 'مبالغ التقسيم غير صحيحة';
  const sum = partsSum(p);
  if (sum === due) return null;
  return sum < due
    ? `تقسيم الدفع ناقص ${formatLyd(due - sum)}`
    : `تقسيم الدفع زائد ${formatLyd(sum - due)}`;
}

/**
 * How `refund` goes back for a sale paid more than one way: the آجل part comes off the debt first,
 * then each money way up to what is left of it (cash, card, transfer); what the deposit had paid
 * goes back the main way. With `restTo`, everything after the debt goes that one way instead.
 */
export function splitRefund(
  refund: number,
  left: PaidParts,
  main: PaymentMethod,
  restTo?: 'cash' | 'card' | 'transfer' | 'balance',
): BackParts {
  const back = noBack();
  let rest = refund;
  const take = (way: RefundMethod, most: number) => {
    const n = Math.min(rest, Math.max(0, most));
    back[way] += n;
    rest -= n;
  };
  take('debt', left.credit);
  if (restTo) take(restTo, rest);
  else for (const m of ['cash', 'card', 'transfer'] as const) take(m, left[m]);
  take(main === 'credit' ? 'debt' : main, rest);
  return back;
}

/** The main way of a refund: the way with the most in it. */
export function mainBack(b: BackParts): RefundMethod {
  return REFUND_METHODS.reduce((best, m) => (b[m] > b[best] ? m : best));
}
