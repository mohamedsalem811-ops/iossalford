import { latinDigits } from '@/lib/digits';
import { nextDayKey, quarterKey, quarterOf, quarterTitle } from '@/lib/dates';
import { divRound, formatDinars, formatLyd } from '@/lib/money';
import { searchWhere } from '@/lib/search';

import {
  allow,
  clean,
  nowMonth,
  nowStamp,
  pageSql,
  allowView,
  ownerSays,
  RuleError,
  visibleTo,
  type Ctx,
  type Page,
  who,
} from './context';
import {
  BACK_SUMS,
  backText,
  backWays,
  isSplit,
  mainBack,
  noBack,
  PAYMENT_METHODS,
  REFUND_METHOD_LABELS,
  REFUND_METHODS,
  splitRefund,
  type BackParts,
  type PaidParts,
  type PaymentMethod,
  type RefundMethod,
} from './payment-parts';
import { getProduct, moveStock } from './products';
import { undeliver } from './orders';
import { logAction } from './activity';
import { reverseOnReturn } from './loyalty';
import { freeOffer, reverseReferral } from './marketing';
import { getPolicies, type Policies } from './policies';
import { shiftFor } from './shifts';

export { REFUND_METHOD_LABELS, REFUND_METHODS };
export type { RefundMethod };

export type SaleLine = {
  id: number;
  saleId: number;
  productId: number;
  name: string;
  sku: string;
  brand: string | null;
  category: string | null;
  size: string | null;
  color: string | null;
  quantity: number;
  unitCost: number;
  listPrice: number;
  unitPrice: number;
  lineTotal: number;
  lineCost: number;
  setName: string | null;
  /** Pieces of this line already returned. */
  returned: number;
  /** The sale's part paid with points, and its total (a refund gives that share back as points). */
  salePointsPaid?: number;
  saleTotal?: number;
};

export type Sale = {
  id: number;
  createdAt: string;
  month: string;
  /** How it was paid; the main way of a split sale (M4). */
  paymentMethod: PaymentMethod;
  /** What was paid each way: together, the total less a deposit and points. */
  paid: PaidParts;
  customerId: number | null;
  customerName: string | null;
  note: string | null;
  rate: number;
  total: number;
  totalCost: number;
  /** Who sold it: "owner" or "emp-<id>" (sales before staff were all the owner's). */
  seller: string;
  /** A copy of their name at the time. */
  sellerName: string;
  /** Taken off the list prices (sets excluded), with its reason and the owner's approval. */
  discount: number;
  discountReason: string | null;
  approvedBy: string | null;
  /** Paid with loyalty points (F3), in dirhams: the rest was paid in money. */
  pointsPaid: number;
  /** The visit reward taken off its prices (G2), in dirhams. */
  rewardOff: number;
  /** The birthday discount taken off its prices (H1), in dirhams. */
  birthdayOff: number;
  /** The deposit paid before, when the sale delivered a deposit order (I1). */
  depositUsed: number;
  /** The bring-a-friend and we-miss-you discounts (I4). */
  friendOff: number;
  offerOff: number;
  lines: SaleLine[];
};

type LineRow = {
  id: number;
  sale_id: number;
  product_id: number;
  name: string;
  sku: string;
  brand: string | null;
  category: string | null;
  size: string | null;
  color: string | null;
  quantity: number;
  unit_cost: number;
  list_price: number;
  unit_price: number;
  line_total: number;
  line_cost: number;
  set_name: string | null;
  returned: number;
  sale_points_paid: number | null;
  sale_total: number | null;
};

const LINE_SELECT = `SELECT l.*, coalesce((SELECT sum(quantity) FROM returns r WHERE r.sale_line_id = l.id), 0) AS returned,
  s.points_paid AS sale_points_paid, s.total AS sale_total
  FROM sale_lines l JOIN sales s ON s.id = l.sale_id`;

const toLine = (r: LineRow): SaleLine => ({
  id: r.id,
  saleId: r.sale_id,
  productId: r.product_id,
  name: r.name,
  sku: r.sku,
  brand: r.brand,
  category: r.category,
  size: r.size,
  color: r.color,
  quantity: r.quantity,
  unitCost: r.unit_cost,
  listPrice: r.list_price,
  unitPrice: r.unit_price,
  lineTotal: r.line_total,
  lineCost: r.line_cost,
  setName: r.set_name,
  returned: r.returned,
  salePointsPaid: r.sale_points_paid ?? 0,
  saleTotal: r.sale_total ?? 0,
});

type SaleRow = {
  id: number;
  created_at: string;
  month: string;
  payment_method: PaymentMethod;
  paid_cash: number;
  paid_card: number;
  paid_transfer: number;
  paid_credit: number;
  customer_id: number | null;
  customer_name: string | null;
  note: string | null;
  rate: number;
  total: number;
  total_cost: number;
  seller: string | null;
  seller_name: string | null;
  discount: number;
  discount_reason: string | null;
  approved_by: string | null;
  points_paid?: number | null;
  reward_off?: number | null;
  birthday_off?: number | null;
  deposit_used?: number | null;
  friend_off?: number | null;
  offer_off?: number | null;
};

/** The lines of several sales in one query (in chunks, well under SQLite's parameter limit). */
function linesOf(ctx: Ctx, saleIds: number[]): Map<number, SaleLine[]> {
  const bySale = new Map<number, SaleLine[]>(saleIds.map((id) => [id, []]));
  for (let i = 0; i < saleIds.length; i += 500) {
    const ids = saleIds.slice(i, i + 500);
    const rows = ctx.db.all<LineRow>(
      `${LINE_SELECT} WHERE l.sale_id IN (${ids.map(() => '?').join(', ')}) ORDER BY l.id`,
      ids,
    );
    for (const r of rows) bySale.get(r.sale_id)?.push(toLine(r));
  }
  return bySale;
}

const paidOf = (
  r: Pick<SaleRow, 'paid_cash' | 'paid_card' | 'paid_transfer' | 'paid_credit'>,
): PaidParts => ({
  cash: r.paid_cash,
  card: r.paid_card,
  transfer: r.paid_transfer,
  credit: r.paid_credit,
});

function toSale(r: SaleRow, lines: SaleLine[]): Sale {
  return {
    id: r.id,
    createdAt: r.created_at,
    month: r.month,
    paymentMethod: r.payment_method,
    paid: paidOf(r),
    customerId: r.customer_id,
    customerName: r.customer_name,
    note: r.note,
    rate: r.rate,
    total: r.total,
    totalCost: r.total_cost,
    seller: r.seller ?? 'owner',
    sellerName: r.seller_name ?? 'المالك',
    discount: r.discount ?? 0,
    discountReason: r.discount_reason ?? null,
    approvedBy: r.approved_by ?? null,
    pointsPaid: r.points_paid ?? 0,
    rewardOff: r.reward_off ?? 0,
    birthdayOff: r.birthday_off ?? 0,
    depositUsed: r.deposit_used ?? 0,
    friendOff: r.friend_off ?? 0,
    offerOff: r.offer_off ?? 0,
    lines,
  };
}

const withLines = (ctx: Ctx, rows: SaleRow[]): Sale[] => {
  const lines = linesOf(
    ctx,
    rows.map((r) => r.id),
  );
  return rows.map((r) => toSale(r, lines.get(r.id) ?? []));
};

const visible = (ctx: Ctx) => visibleTo(ctx, 's.seller');

export function getSale(ctx: Ctx, id: number): Sale | undefined {
  const v = visible(ctx);
  const r = ctx.db.get<SaleRow>(`SELECT s.* FROM sales s WHERE s.id = ? AND ${v.sql}`, [
    id,
    ...v.params,
  ]);
  return r ? withLines(ctx, [r])[0] : undefined;
}

export function getSaleLine(ctx: Ctx, lineId: number): SaleLine | undefined {
  const r = ctx.db.get<LineRow>(`${LINE_SELECT} WHERE l.id = ?`, [lineId]);
  return r ? toLine(r) : undefined;
}

export type SaleQuery = {
  month?: string;
  /** One day, "2026-11-12". */
  day?: string;
  paymentMethod?: PaymentMethod;
  customerId?: number;
  search?: string;
};

/** A payment method as part of a column name: one of the four, whatever was asked. */
const wayOf = (m: PaymentMethod): PaymentMethod => (PAYMENT_METHODS.includes(m) ? m : 'cash');

function saleFilter(ctx: Ctx, q: SaleQuery) {
  const v = visible(ctx);
  const where: string[] = [v.sql];
  const params: (string | number)[] = [...v.params];
  if (q.month) {
    where.push('s.month = ?');
    params.push(q.month);
  }
  if (q.day) {
    // A time range, read with the index (J1).
    where.push('s.created_at >= ? AND s.created_at < ?');
    params.push(q.day, nextDayKey(q.day));
  }
  if (q.paymentMethod) {
    // A split sale (M4) is found under each way it was paid.
    where.push(`(s.payment_method = ? OR s.paid_${wayOf(q.paymentMethod)} > 0)`);
    params.push(q.paymentMethod);
  }
  if (q.customerId) {
    where.push('s.customer_id = ?');
    params.push(q.customerId);
  }
  const found = searchWhere(q.search, [
    's.customer_name GLOB ?',
    ...['name', 'sku', 'brand'].map(
      (c) => `EXISTS (SELECT 1 FROM sale_lines l WHERE l.sale_id = s.id AND l.${c} GLOB ?)`,
    ),
  ]);
  if (found) {
    where.push(found.sql);
    params.push(...found.params);
  }
  return { where: where.length ? `WHERE ${where.join(' AND ')}` : '', params };
}

/**
 * Sales history, newest first: by month, payment method, customer, or search (item, code,
 * customer). Long lists ask for one page at a time; each page reads its lines in one query.
 */
export function listSales(ctx: Ctx, q: SaleQuery = {}, page?: Page): Sale[] {
  const f = saleFilter(ctx, q);
  return withLines(
    ctx,
    ctx.db.all<SaleRow>(
      `SELECT s.* FROM sales s ${f.where} ORDER BY s.id DESC${pageSql(page)}`,
      f.params,
    ),
  );
}

/**
 * How many sales match and their total, without reading them. For one way of paying, the part of
 * each sale paid that way (its main way keeps what points or a deposit paid), as in the reports.
 */
export function salesSummary(ctx: Ctx, q: SaleQuery = {}): { count: number; total: number } {
  const f = saleFilter(ctx, q);
  const way = q.paymentMethod && wayOf(q.paymentMethod);
  const amount = way
    ? `CASE WHEN s.payment_method = '${way}'
         THEN s.total - s.paid_cash - s.paid_card - s.paid_transfer - s.paid_credit ELSE 0 END + s.paid_${way}`
    : 's.total';
  const r = ctx.db.get<{ n: number; t: number }>(
    `SELECT count(*) n, coalesce(sum(${amount}), 0) t FROM sales s ${f.where}`,
    f.params,
  );
  return { count: r?.n ?? 0, total: r?.t ?? 0 };
}

/** Months that have sales, newest first ("2026-11"), from the month index. */
export function saleMonths(ctx: Ctx): string[] {
  const v = visible(ctx);
  return ctx.db
    .all<{ month: string }>(
      `SELECT DISTINCT month FROM sales s WHERE ${v.sql} ORDER BY month DESC`,
      v.params,
    )
    .map((r) => r.month);
}

/**
 * Deletes a sale entered by mistake. Its returns go with it, and only pieces that had not already
 * come back through a return go back into stock. Its receipt stays (unlinked) with its number.
 */
/**
 * A record of a closed period can't be removed (audit F-2): a closed quarter's snapshot and a
 * closed shift's cash count must keep agreeing with what is recorded.
 */
function refuseIfClosed(
  ctx: Ctx,
  what: string,
  r: { month: string; shiftId: number | null },
  instead: string,
) {
  const q = quarterOf(r.month);
  if (q && ctx.db.get('SELECT 1 FROM closings WHERE period_key = ?', [quarterKey(q)]))
    throw new RuleError(
      `لا يمكن حذف ${what}: ${quarterTitle(q)} مُقفل. احذف إقفاله أولاً من الإقفال الربعي إن كان الحذف ضرورياً.`,
    );
  if (
    r.shiftId !== null &&
    ctx.db.get('SELECT 1 FROM shifts WHERE id = ? AND closed_at IS NOT NULL', [r.shiftId])
  )
    throw new RuleError(`لا يمكن حذف ${what}: ورديتها أُغلقت وعُدّ نقدها. ${instead}`);
}

/** Pieces of a sale already returned, and whether it has a receipt, for the delete question. */
export function saleDeleteCheck(ctx: Ctx, saleId: number): string | null {
  const row = ctx.db.get<{ month: string; shift_id: number | null }>(
    'SELECT month, shift_id FROM sales WHERE id = ?',
    [saleId],
  );
  if (!row) return 'البيعة غير موجودة';
  if (
    ctx.db.get(
      'SELECT 1 FROM returns r JOIN sale_lines l ON l.id = r.sale_line_id WHERE l.sale_id = ?',
      [saleId],
    )
  )
    return 'لهذه البيعة مرتجعات. ألغِ مرتجعاتها أولاً، ثم احذف البيعة، حتى لا يختفي مبلغ رُدّ للزبون من التقارير.';
  try {
    refuseIfClosed(
      ctx,
      'البيعة',
      { month: row.month, shiftId: row.shift_id },
      'سجّل مرتجعاً بدلاً من الحذف.',
    );
  } catch (error) {
    if (error instanceof RuleError) return error.message;
    throw error;
  }
  return null;
}

/**
 * Deletes a sale recorded by mistake: its pieces go back to stock. Refused when it has returns
 * (undo them first, so no refund paid out disappears), or when its quarter or shift is closed.
 * Its receipt is deleted too when `deleteReceipt`, otherwise kept with its number.
 */
export function deleteSale(ctx: Ctx, saleId: number, opts: { deleteReceipt?: boolean } = {}) {
  allow(ctx, 'sales.delete');
  ctx.db.transaction(() => {
    const sale = getSale(ctx, saleId);
    if (!sale) throw new RuleError('البيعة غير موجودة');
    const refused = saleDeleteCheck(ctx, saleId);
    if (refused) throw new RuleError(refused);
    for (const line of sale.lines) {
      const back = line.quantity - line.returned;
      if (back > 0 && getProduct(ctx, line.productId))
        moveStock(ctx, line.productId, back, 'sale_deleted', line.id);
    }
    const receipts = opts.deleteReceipt
      ? ctx.db.all<{ id: number; receipt_no: string }>(
          'SELECT id, receipt_no FROM receipts WHERE sale_id = ?',
          [saleId],
        )
      : [];
    for (const r of receipts) ctx.db.run('DELETE FROM receipts WHERE id = ?', [r.id]);
    // A sale that delivered a deposit order: the order waits for her again, with its deposit.
    undeliver(ctx, saleId);
    // Marketing (I4): her "we miss you" offer comes back; the friend's points go back off.
    freeOffer(ctx, saleId);
    reverseReferral(ctx, saleId, 'deleted');
    // A gift remembered with this sale goes with it (the owner's choice).
    ctx.db.run('DELETE FROM gifts WHERE sale_id = ?', [saleId]);
    ctx.db.run('DELETE FROM sales WHERE id = ?', [saleId]);
    logAction(
      ctx,
      'sale.delete',
      `حذف البيعة رقم ${saleId} (${formatLyd(sale.total)})${receipts.length ? ` وإيصالها ${receipts.map((r) => r.receipt_no).join('، ')}` : ''}`,
      { saleId, total: sale.total, seller: sale.sellerName, receipts: receipts.map((r) => r.id) },
    );
  });
}

// ---------- Returns ----------

/** How a return is paid back: one way, or «كما دُفعت» for a sale paid more than one way (M4). */
export type RefundChoice = RefundMethod | 'paid';
export const REFUND_CHOICE_LABELS: Record<RefundChoice, string> = {
  ...REFUND_METHOD_LABELS,
  paid: 'كما دُفعت',
};

type PaidBy = { paymentMethod: PaymentMethod; customerId: number | null; paid?: PaidParts };

/**
 * The ways a return of this sale can be paid back, the first being where it starts: how the sale
 * was paid. A sale on credit only lowers the debt; a split sale (M4) goes back as it was paid;
 * «رصيد للزبون» needs a customer on the sale.
 */
export function refundChoices(sale: PaidBy | null): RefundChoice[] {
  const balance = sale?.customerId ? ['balance' as const] : [];
  if (sale?.paid && isSplit(sale.paid)) return ['paid', ...balance];
  if (sale?.paymentMethod === 'credit') return ['debt'];
  const first: RefundMethod = sale?.paymentMethod ?? 'cash';
  const all: RefundMethod[] = ['cash', 'card', 'transfer', ...balance];
  return [first, ...all.filter((m) => m !== first)];
}

/** Refuses a way this sale cannot be paid back, with why. */
function checkRefundMethod(sale: PaidBy | null, method: RefundChoice) {
  if (method !== 'paid' && !REFUND_METHODS.includes(method))
    throw new RuleError('طريقة الاسترداد غير صحيحة');
  if (refundChoices(sale).includes(method)) return;
  if (method === 'balance') throw new RuleError('«رصيد للزبون» يحتاج زبوناً مسجلاً على البيعة.');
  if (sale?.paid && isSplit(sale.paid))
    throw new RuleError('بيعة دُفعت بأكثر من طريقة: يُعاد المبلغ كما دُفعت أو رصيداً للزبون.');
  if (sale?.paymentMethod === 'credit')
    throw new RuleError('بيعة آجل: يُخصم المرتجع من دين الزبون، دون استرداد مال.');
  if (method === 'debt') throw new RuleError('الخصم من الدين لبيعة آجل فقط.');
  throw new RuleError('طريقة الاسترداد غير صحيحة');
}

/** What is left of each way a sale was paid, after the returns before. */
function leftToGiveBack(ctx: Ctx, saleId: number, paid: PaidParts): PaidParts {
  const back =
    ctx.db.get<BackParts>(
      `SELECT ${BACK_SUMS} FROM returns r JOIN sale_lines l ON l.id = r.sale_line_id
        WHERE l.sale_id = ?`,
      [saleId],
    ) ?? noBack();
  return {
    cash: Math.max(0, paid.cash - back.cash),
    card: Math.max(0, paid.card - back.card),
    transfer: Math.max(0, paid.transfer - back.transfer),
    credit: Math.max(0, paid.credit - back.debt),
  };
}

type Money = 'cash' | 'card' | 'transfer';

/** How `refund` goes back for the chosen way: one way, or shared for a split sale (M4). */
function backParts(
  ctx: Ctx,
  sale: { id: number } & Required<PaidBy>,
  refund: number,
  method: RefundChoice,
  /** An exchange (M4): the money after the debt all goes this one way. */
  exchangeWay?: Money,
): BackParts {
  if (!isSplit(sale.paid))
    return { ...noBack(), [method === 'paid' ? sale.paymentMethod : method]: refund };
  return splitRefund(
    refund,
    leftToGiveBack(ctx, sale.id, sale.paid),
    sale.paymentMethod,
    exchangeWay ?? (method === 'balance' ? 'balance' : undefined),
  );
}

/** How the money of a return would go back, for the form to show before it is saved (M4). */
export function refundPreview(
  ctx: Ctx,
  lineId: number,
  refund: number,
  method: RefundChoice,
): BackParts {
  const s = getSaleOfLine(ctx, lineId);
  return s ? backParts(ctx, s, refund, method) : noBack();
}

/** What is still on her account from the sale of this line (a split sale, for an exchange). */
export function creditLeftOfLine(ctx: Ctx, lineId: number): number {
  const s = getSaleOfLine(ctx, lineId);
  return s ? leftToGiveBack(ctx, s.id, s.paid).credit : 0;
}

export type ReturnRecord = {
  id: number;
  saleLineId: number | null;
  productId: number;
  name: string;
  quantity: number;
  refund: number;
  cost: number;
  reason: string | null;
  createdAt: string;
  month: string;
  /** Who took it (a copy of the name). */
  byName: string;
  /** The photo of the returned piece (file name), from phase S4. */
  photo: string | null;
  /** The conditions as answered ("ملصق الضمان سليم": true). */
  conditions: Record<string, boolean> | null;
  /** Why the owner allowed it past the rules, when they did. */
  overrideReason: string | null;
  /** The sale it was exchanged for, if any. */
  exchangeSaleId: number | null;
  /** How the money went back (J2); 'cash' or 'debt' for returns made before database 14. */
  refundMethod: RefundMethod;
  /** What went back each way: together, the refund. Several for a split sale (M4). */
  back: BackParts;
};

type ReturnRow = {
  id: number;
  sale_line_id: number | null;
  product_id: number;
  name: string;
  quantity: number;
  refund: number;
  cost: number;
  reason: string | null;
  created_at: string;
  month: string;
  by_name: string | null;
  photo: string | null;
  conditions: string | null;
  override_reason: string | null;
  exchange_sale_id: number | null;
  shift_id?: number | null;
  refund_method?: string | null;
  back_cash: number;
  back_card: number;
  back_transfer: number;
  back_balance: number;
  back_debt: number;
};

const parseAnswers = (text: string | null) => {
  try {
    return text ? (JSON.parse(text) as Record<string, boolean>) : null;
  } catch {
    return null;
  }
};

const toReturn = (r: ReturnRow): ReturnRecord => ({
  id: r.id,
  saleLineId: r.sale_line_id,
  productId: r.product_id,
  name: r.name,
  quantity: r.quantity,
  refund: r.refund,
  cost: r.cost,
  reason: r.reason,
  createdAt: r.created_at,
  month: r.month,
  byName: r.by_name ?? 'المالك',
  photo: r.photo,
  conditions: parseAnswers(r.conditions),
  overrideReason: r.override_reason,
  exchangeSaleId: r.exchange_sale_id,
  refundMethod: (REFUND_METHODS as readonly string[]).includes(r.refund_method ?? '')
    ? (r.refund_method as RefundMethod)
    : 'cash',
  back: {
    cash: r.back_cash,
    card: r.back_card,
    transfer: r.back_transfer,
    balance: r.back_balance,
    debt: r.back_debt,
  },
});

export function getReturn(ctx: Ctx, id: number): ReturnRecord | undefined {
  const r = ctx.db.get<ReturnRow>('SELECT * FROM returns WHERE id = ?', [id]);
  return r ? toReturn(r) : undefined;
}

/** The most that can be refunded for `quantity` pieces of a line: what the customer paid for them. */
export function maxRefund(
  line: Pick<SaleLine, 'lineTotal' | 'quantity' | 'salePointsPaid' | 'saleTotal'>,
  quantity: number,
): number {
  const paid = divRound(line.lineTotal * quantity, line.quantity);
  // Points paid part of the sale (F3): that share comes back as points, the rest as money.
  const points = line.salePointsPaid ?? 0;
  if (points <= 0 || !line.saleTotal) return paid;
  return paid - Math.min(paid, divRound(paid * points, line.saleTotal));
}

/**
 * A return refused by the rules (past the window, a condition answered "no"). The owner may
 * still allow it, with a reason: signed in, or approving on the spot.
 */
export class ReturnRefused extends RuleError {
  constructor(public readonly problems: string[]) {
    super(`${problems.join('\n')}\nلا يُقبل المرتجع إلا بموافقة المالك.`);
    this.name = 'ReturnRefused';
  }
}

/** The sale of a line, for the return rules (whoever sold it). */
export function getSaleOfLine(ctx: Ctx, lineId: number) {
  const r = ctx.db.get<SaleRow>(
    'SELECT s.* FROM sales s JOIN sale_lines l ON l.sale_id = s.id WHERE l.id = ?',
    [lineId],
  );
  return r
    ? {
        id: r.id,
        createdAt: r.created_at,
        paymentMethod: r.payment_method,
        customerId: r.customer_id,
        paid: paidOf(r),
      }
    : undefined;
}

/** For each line of a sale with returns, the ways their money went back (J2), as labels. */
export function refundWaysOfSale(ctx: Ctx, saleId: number): Map<number, string> {
  const ways = new Map<number, RefundMethod[]>();
  for (const r of ctx.db.all<ReturnRow & { sale_line_id: number }>(
    `SELECT r.* FROM returns r JOIN sale_lines l ON l.id = r.sale_line_id
      WHERE l.sale_id = ? ORDER BY r.id`,
    [saleId],
  )) {
    const { refundMethod, back } = toReturn(r);
    const known = ways.get(r.sale_line_id) ?? [];
    const now = backWays(back).length ? backWays(back) : [refundMethod];
    ways.set(r.sale_line_id, [...known, ...now.filter((m) => !known.includes(m))]);
  }
  return new Map(
    [...ways].map(([line, ms]) => [line, ms.map((m) => REFUND_METHOD_LABELS[m]).join('، ')]),
  );
}

/** The ways a return of this sale line can be paid back, the default first (J2). */
export function refundChoicesForLine(ctx: Ctx, lineId: number): RefundChoice[] {
  return refundChoices(getSaleOfLine(ctx, lineId) ?? null);
}

/** When the sale of a line was made (for the return window shown on the form). */
export function soldAtOfLine(ctx: Ctx, lineId: number): string | undefined {
  return ctx.db.get<{ created_at: string }>(
    'SELECT s.created_at FROM sales s JOIN sale_lines l ON l.sale_id = s.id WHERE l.id = ?',
    [lineId],
  )?.created_at;
}

/** Hours since a sale, from its stamp ("2026-11-09T14:05:00", local time). */
export const hoursSince = (stamp: string, now: Date) =>
  (now.getTime() - new Date(stamp).getTime()) / 3_600_000;

/**
 * What the rules say about returning from a sale made at `soldAt` (phase S4): past the window,
 * and each condition not answered "yes". Empty: the return may go ahead.
 */
export function returnProblems(
  policies: Pick<Policies, 'returnHours' | 'returnConditions'>,
  soldAt: string,
  now: Date,
  answers: Record<string, boolean> = {},
): string[] {
  const problems: string[] = [];
  if (hoursSince(soldAt, now) > policies.returnHours)
    problems.push(`مرّت أكثر من ${policies.returnHours} ساعة على البيع.`);
  for (const c of policies.returnConditions)
    if (answers[c] !== true) problems.push(`لم يتحقق الشرط: ${c}.`);
  return problems;
}

export type ReturnInput = {
  saleLineId: number;
  quantity: number;
  /** Less than what the customer paid: the owner only. */
  refund?: number;
  reason?: string;
  /** The photo of the returned piece (required). */
  photo?: string;
  /** Each return condition, answered. */
  answers?: Record<string, boolean>;
  /** Past the rules: why, and the owner's one-time approval when an employee is signed in. */
  override?: { reason: string; approval?: string };
  /** How the money goes back (J2); by default how the sale was paid (see refundChoices). */
  refundMethod?: RefundChoice;
};

/**
 * Records a return against the sale line it came from (phase S4 rules): a photo of the piece,
 * within the return window, every condition "yes". Past the rules only the owner allows it, with a
 * reason. The refund is what the customer paid; only the owner may give back less. The cost comes
 * from the sale so profit stays exact; pieces go back into stock. The money goes back the chosen
 * way (J2): only cash leaves the drawer; «رصيد للزبون» and a sale on credit change what the
 * customer owes (see debts.ts).
 */
export function addReturn(
  ctx: Ctx,
  input: ReturnInput,
  /**
   * Inside an exchange: the friend's referral moves to the new sale instead (I4), and the money of
   * a split sale after its debt goes back the way chosen for the difference (M4).
   */
  opts: { exchange?: boolean; exchangeWay?: Money } = {},
): number {
  const actor = allow(ctx, 'returns.create');
  return ctx.db.transaction(() => {
    const line = getSaleLine(ctx, input.saleLineId);
    const sale = line && getSaleOfLine(ctx, line.id);
    if (!line || !sale) throw new RuleError('البيعة غير موجودة');
    const returnable = line.quantity - line.returned;
    if (!Number.isInteger(input.quantity) || input.quantity < 1)
      throw new RuleError('الكمية يجب أن تكون 1 على الأقل');
    if (input.quantity > returnable) {
      throw new RuleError(
        returnable === 0
          ? 'كل قطع هذه البيعة مُرتجعة بالفعل'
          : `يمكن إرجاع ${returnable} قطعة فقط من هذه البيعة`,
      );
    }
    const max = maxRefund(line, input.quantity);
    const refund = input.refund ?? max;
    if (!Number.isInteger(refund) || refund < 0) throw new RuleError('مبلغ الاسترداد غير صحيح');
    if (refund > max)
      throw new RuleError(`لا يمكن أن يتجاوز الاسترداد ما دفعه الزبون (${formatDinars(max)} د.ل)`);
    if (refund !== max && actor.kind !== 'owner')
      throw new RuleError('المبلغ المُعاد هو ما دفعه الزبون، ولا يغيّره إلا المالك.');
    const photo = clean(input.photo);
    if (!photo) throw new RuleError('صوّر القطعة المرتجعة قبل الحفظ.');
    const method = input.refundMethod ?? refundChoices(sale)[0];
    checkRefundMethod(sale, method);
    const back = backParts(ctx, sale, refund, method, opts.exchangeWay);
    // Its main way; a refund of nothing keeps the way chosen.
    const main: RefundMethod =
      refund > 0
        ? mainBack(back)
        : method !== 'paid'
          ? method
          : sale.paymentMethod === 'credit'
            ? 'debt'
            : sale.paymentMethod;

    const shiftId = shiftFor(ctx, actor);
    const policies = getPolicies(ctx);
    const problems = returnProblems(policies, sale.createdAt, ctx.now(), input.answers);
    let overrideReason: string | null = null;
    let approvedBy: string | null = null;
    if (problems.length) {
      const why = clean(input.override?.reason);
      if (!why) throw new ReturnRefused(problems);
      const says = ownerSays(ctx, 'return', input.override?.approval);
      if (!says) throw new ReturnRefused(problems);
      overrideReason = why;
      approvedBy = 'owner';
    }
    const answers = Object.fromEntries(
      policies.returnConditions.map((c) => [c, input.answers?.[c] === true]),
    );
    const id = ctx.db.run(
      `INSERT INTO returns (sale_line_id, product_id, name, quantity, refund, cost, reason, created_at, month, by, by_name,
         photo, conditions, override_reason, approved_by, shift_id, refund_method,
         back_cash, back_card, back_transfer, back_balance, back_debt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        line.id,
        line.productId,
        line.name,
        input.quantity,
        refund,
        line.unitCost * input.quantity,
        clean(input.reason),
        nowStamp(ctx),
        nowMonth(ctx),
        ...who(ctx),
        photo,
        JSON.stringify(answers),
        overrideReason,
        approvedBy,
        shiftId,
        main,
        back.cash,
        back.card,
        back.transfer,
        back.balance,
        back.debt,
      ],
    ).lastInsertRowId;
    if (getProduct(ctx, line.productId))
      moveStock(ctx, line.productId, input.quantity, 'return', id);
    // Its share of the sale's loyalty points (F3): earned ones go, spent ones come back.
    reverseOnReturn(ctx, {
      id,
      saleId: line.saleId,
      lineTotal: divRound(line.lineTotal * input.quantity, line.quantity),
    });
    // A friend's first purchase fully returned: who sent her loses its points (I4).
    const left = ctx.db.get<{ n: number }>(
      `SELECT coalesce(sum(l.quantity), 0) - coalesce((SELECT sum(r.quantity) FROM returns r
          JOIN sale_lines x ON x.id = r.sale_line_id WHERE x.sale_id = ?), 0) n
         FROM sale_lines l WHERE l.sale_id = ?`,
      [line.saleId, line.saleId],
    );
    if ((left?.n ?? 0) <= 0 && !opts.exchange) reverseReferral(ctx, line.saleId, 'returned');
    logAction(
      ctx,
      'return.create',
      `مرتجع ${input.quantity} × ${line.name} من البيعة رقم ${line.saleId}، استرداد ${formatLyd(refund)} (${backText({ refundMethod: main, back })})${
        overrideReason ? ` (بموافقة المالك: ${overrideReason})` : ''
      }`,
      {
        returnId: id,
        saleId: line.saleId,
        quantity: input.quantity,
        refund,
        refundMethod: main,
        ...(method === 'paid' ? { back } : {}),
        ...(overrideReason ? { override: overrideReason, problems } : {}),
      },
    );
    return id;
  });
}

/**
 * A piece sold before it was recorded in the app (no sale to link to): the owner only, with a
 * photo. The refund must be entered.
 */
export function addReturnWithoutSale(
  ctx: Ctx,
  input: {
    productId: number;
    quantity: number;
    refund: number;
    reason?: string;
    photo?: string;
    /** Cash (the default), card or transfer: there is no customer to hold a balance (J2). */
    refundMethod?: RefundMethod;
  },
): number {
  const actor = allow(ctx, 'returns.noSale');
  const method = input.refundMethod ?? 'cash';
  checkRefundMethod(null, method);
  if (!Number.isInteger(input.quantity) || input.quantity < 1)
    throw new RuleError('الكمية يجب أن تكون 1 على الأقل');
  if (!Number.isInteger(input.refund) || input.refund < 0)
    throw new RuleError('مبلغ الاسترداد غير صحيح');
  const photo = clean(input.photo);
  if (!photo) throw new RuleError('صوّر القطعة المرتجعة قبل الحفظ.');
  return ctx.db.transaction(() => {
    const p = getProduct(ctx, input.productId);
    if (!p) throw new RuleError('القطعة غير موجودة في المخزون');
    const id = ctx.db.run(
      `INSERT INTO returns (sale_line_id, product_id, name, quantity, refund, cost, reason, created_at, month, by, by_name, photo, shift_id, refund_method)
       VALUES (NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        p.id,
        p.name,
        input.quantity,
        input.refund,
        p.cost * input.quantity,
        clean(input.reason) ?? 'مرتجع بدون فاتورة',
        nowStamp(ctx),
        nowMonth(ctx),
        ...who(ctx),
        photo,
        shiftFor(ctx, actor),
        method,
      ],
    ).lastInsertRowId;
    moveStock(ctx, p.id, input.quantity, 'return', id);
    logAction(
      ctx,
      'return.create',
      `مرتجع بدون فاتورة ${input.quantity} × ${p.name}، استرداد ${formatLyd(input.refund)} (${REFUND_METHOD_LABELS[method]})`,
      { returnId: id, quantity: input.quantity, refund: input.refund, refundMethod: method },
    );
    return id;
  });
}

export type ReturnableSale = {
  saleId: number;
  createdAt: string;
  sellerName: string;
  receiptNo: string | null;
  /** The lines with what the customer paid (never the cost). */
  lines: { id: number; name: string; quantity: number; returned: number; lineTotal: number }[];
};

/**
 * Finds a sale to take a return from by its sale number or its receipt number, whoever sold it
 * (a customer may come back to another employee). Only what a return needs, never the cost.
 */
export function findSaleForReturn(ctx: Ctx, text: string): ReturnableSale | undefined {
  allowView(ctx, 'returns.create');
  const typed = latinDigits(text).trim().toUpperCase();
  type Found = { id: number; created_at: string; seller_name: string | null };
  // "JW-2026-0012" is a receipt number; a plain number is the sale number.
  const sale = typed.includes('-')
    ? ctx.db.get<Found>(
        `SELECT s.id, s.created_at, s.seller_name FROM receipts r JOIN sales s ON s.id = r.sale_id
          WHERE upper(r.receipt_no) = ?`,
        [typed],
      )
    : /^[0-9]+$/.test(typed)
      ? ctx.db.get<Found>('SELECT id, created_at, seller_name FROM sales WHERE id = ?', [
          Number(typed),
        ])
      : undefined;
  if (!sale) return undefined;
  const receipt = ctx.db.get<{ receipt_no: string }>(
    'SELECT receipt_no FROM receipts WHERE sale_id = ? ORDER BY id LIMIT 1',
    [sale.id],
  );
  const lines = ctx.db
    .all<LineRow>(`${LINE_SELECT} WHERE l.sale_id = ? ORDER BY l.id`, [sale.id])
    .map((r) => ({
      id: r.id,
      name: r.name,
      quantity: r.quantity,
      returned: r.returned,
      lineTotal: r.line_total,
    }));
  return {
    saleId: sale.id,
    createdAt: sale.created_at,
    sellerName: sale.seller_name ?? 'المالك',
    receiptNo: receipt?.receipt_no ?? null,
    lines,
  };
}

/** Undoes a return recorded by mistake. Refused if those pieces are no longer in stock (sold again). */
export function deleteReturn(ctx: Ctx, returnId: number) {
  allow(ctx, 'returns.delete');
  ctx.db.transaction(() => {
    const r = ctx.db.get<ReturnRow>('SELECT * FROM returns WHERE id = ?', [returnId]);
    if (!r) throw new RuleError('المرتجع غير موجود');
    refuseIfClosed(
      ctx,
      'المرتجع',
      { month: r.month, shiftId: r.shift_id ?? null },
      'يبقى المرتجع كما سُجّل.',
    );
    if (
      getProduct(ctx, r.product_id) &&
      !moveStock(ctx, r.product_id, -r.quantity, 'return_deleted', returnId)
    ) {
      throw new RuleError(
        'لا يمكن إلغاء المرتجع: القطع المرتجعة لم تعد في المخزون (ربما بيعت مرة أخرى)',
      );
    }
    ctx.db.run('DELETE FROM returns WHERE id = ?', [returnId]);
    logAction(ctx, 'return.delete', `إلغاء مرتجع ${r.quantity} × ${r.name}`, { returnId });
  });
}

/** A way back as part of a column name: one of the five, whatever was asked. */
const backOf = (m: RefundMethod): RefundMethod => (REFUND_METHODS.includes(m) ? m : 'cash');

/** A month and a way the money went back (J2), either or both. */
function returnFilter(month?: string, method?: RefundMethod) {
  const where: string[] = [];
  const params: string[] = [];
  if (month) {
    where.push('month = ?');
    params.push(month);
  }
  if (method) {
    // A split refund (M4) is found under each way it went back.
    where.push(`(refund_method = ? OR back_${backOf(method)} > 0)`);
    params.push(method);
  }
  return { sql: where.length ? `WHERE ${where.join(' AND ')}` : '', params };
}

export function listReturns(
  ctx: Ctx,
  month?: string,
  page?: Page,
  method?: RefundMethod,
): ReturnRecord[] {
  const f = returnFilter(month, method);
  return ctx.db
    .all<ReturnRow>(`SELECT * FROM returns ${f.sql} ORDER BY id DESC${pageSql(page)}`, f.params)
    .map(toReturn);
}

/**
 * How many returns (in a month, or all; one way paid back, or all) and the total refunded: for one
 * way, the part that went back that way.
 */
export function returnsSummary(
  ctx: Ctx,
  month?: string,
  method?: RefundMethod,
): { count: number; total: number } {
  const f = returnFilter(month, method);
  const r = ctx.db.get<{ n: number; t: number }>(
    `SELECT count(*) n, coalesce(sum(${method ? `back_${backOf(method)}` : 'refund'}), 0) t FROM returns ${f.sql}`,
    f.params,
  );
  return { count: r?.n ?? 0, total: r?.t ?? 0 };
}

/** Months that have returns, newest first. */
export function returnMonths(ctx: Ctx): string[] {
  return ctx.db
    .all<{ month: string }>('SELECT DISTINCT month FROM returns ORDER BY month DESC')
    .map((r) => r.month);
}
