import { formatDinars, formatLyd } from '@/lib/money';

import { allow, clean, nowMonth, nowStamp, RuleError, type Ctx, who } from './context';
import { customersById, getCustomer, type Customer } from './customers';
import { logAction } from './activity';
import { payReferral } from './marketing';
import { earnOnPayment, pointsBalance } from './loyalty';
import { shiftFor } from './shifts';

/**
 * What a customer still owes: what their sales put on credit (آجل: a whole sale less its deposit,
 * or the آجل part of a split one, M4), minus refunds taken off the debt or put on her balance (J2:
 * returns of credit sales, and refunds «رصيد للزبون» of any sale), minus payments received (a deposit moved to her balance is a
 * payment with method 'order'), plus what the shop paid back to them. Negative means the shop
 * owes the customer ("له رصيد").
 */
export function balance(ctx: Ctx, customerId: number): number {
  const r = ctx.db.get<{
    owed: number;
    refunded: number;
    repairs: number;
    paid: number;
    paid_back: number;
  }>(
    `SELECT
       coalesce((SELECT sum(paid_credit) FROM sales WHERE customer_id = ?1 AND paid_credit > 0), 0) AS owed,
       coalesce((SELECT sum(r.back_debt + r.back_balance) FROM returns r JOIN sale_lines l ON l.id = r.sale_line_id
                  JOIN sales s ON s.id = l.sale_id
                 WHERE s.customer_id = ?1), 0) AS refunded,
       coalesce((SELECT sum(p.amount) FROM repair_payments p JOIN repairs x ON x.id = p.repair_id
                 WHERE x.customer_id = ?1 AND p.method = 'credit'), 0) AS repairs,
       coalesce((SELECT sum(amount) FROM payments WHERE customer_id = ?1), 0) AS paid,
       coalesce((SELECT sum(amount) FROM payouts WHERE customer_id = ?1), 0) AS paid_back`,
    [customerId],
  )!;
  return r.owed + r.repairs - r.refunded - r.paid + r.paid_back;
}

export type Debtor = { customer: Customer; balance: number };

/**
 * Every customer's balance (the same rule as `balance`) in one query, for lists: the time stays
 * the same however many customers and years of sales there are. Customers with no balance are
 * left out.
 */
export function allBalances(ctx: Ctx): Map<number, number> {
  const rows = ctx.db.all<{ id: number; balance: number }>(
    `SELECT c.id,
            coalesce(o.owed, 0) + coalesce(x.owed, 0) - coalesce(r.refunded, 0) - coalesce(p.paid, 0)
              + coalesce(b.back, 0)
              AS balance
       FROM customers c
       LEFT JOIN (SELECT customer_id, sum(paid_credit) AS owed FROM sales
                   WHERE paid_credit > 0 AND customer_id IS NOT NULL
                   GROUP BY customer_id) o ON o.customer_id = c.id
       LEFT JOIN (SELECT s.customer_id, sum(r.back_debt + r.back_balance) AS refunded FROM returns r
                    JOIN sale_lines l ON l.id = r.sale_line_id JOIN sales s ON s.id = l.sale_id
                   WHERE r.back_debt + r.back_balance > 0 AND s.customer_id IS NOT NULL
                   GROUP BY s.customer_id) r ON r.customer_id = c.id
       LEFT JOIN (SELECT x.customer_id, sum(p.amount) AS owed FROM repair_payments p
                    JOIN repairs x ON x.id = p.repair_id WHERE p.method = 'credit'
                   GROUP BY x.customer_id) x ON x.customer_id = c.id
       LEFT JOIN (SELECT customer_id, sum(amount) AS paid FROM payments GROUP BY customer_id) p
              ON p.customer_id = c.id
       LEFT JOIN (SELECT customer_id, sum(amount) AS back FROM payouts GROUP BY customer_id) b
              ON b.customer_id = c.id
      WHERE o.owed IS NOT NULL OR x.owed IS NOT NULL OR r.refunded IS NOT NULL OR p.paid IS NOT NULL OR b.back IS NOT NULL`,
  );
  return new Map(rows.filter((r) => r.balance !== 0).map((r) => [r.id, r.balance]));
}

const withBalances = (ctx: Ctx, keep: (b: number) => boolean): Debtor[] => {
  const kept = [...allBalances(ctx)].filter(([, b]) => keep(b));
  const people = customersById(
    ctx,
    kept.map(([id]) => id),
  );
  return kept.flatMap(([id, balance]) => {
    const customer = people.get(id);
    return customer ? [{ customer, balance }] : [];
  });
};

/** Customers who owe money, largest balance first. */
export function debtors(ctx: Ctx): Debtor[] {
  return withBalances(ctx, (b) => b > 0).sort((a, b) => b.balance - a.balance);
}

export const totalOutstanding = (ctx: Ctx) => debtors(ctx).reduce((t, d) => t + d.balance, 0);

/** Customers the shop owes money to (they paid more than they owe after returns). */
export function creditBalances(ctx: Ctx): Debtor[] {
  return withBalances(ctx, (b) => b < 0).sort((a, b) => a.balance - b.balance);
}

export type Payment = {
  id: number;
  customerId: number;
  amount: number;
  method: string;
  note: string | null;
  createdAt: string;
  month: string;
};

/** Records money received from a customer; it can't be more than they owe. */
export function recordPayment(
  ctx: Ctx,
  input: { customerId: number; amount: number; method: string; note?: string },
): number {
  const actor = allow(ctx, 'payments.create');
  if (!getCustomer(ctx, input.customerId)) throw new RuleError('الزبون غير موجود');
  if (!Number.isInteger(input.amount) || input.amount <= 0)
    throw new RuleError('يرجى إدخال مبلغ الدفعة');
  const owed = balance(ctx, input.customerId);
  if (input.amount > owed)
    throw new RuleError(
      `المبلغ أكبر من المستحق على الزبون (${formatDinars(Math.max(0, owed))} د.ل)`,
    );
  return ctx.db.transaction(() => {
    const shiftId = shiftFor(ctx, actor);
    const id = ctx.db.run(
      'INSERT INTO payments (customer_id, amount, method, note, created_at, month, by, by_name, shift_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [
        input.customerId,
        input.amount,
        input.method,
        clean(input.note),
        nowStamp(ctx),
        nowMonth(ctx),
        ...who(ctx),
        shiftId,
      ],
    ).lastInsertRowId;
    logAction(
      ctx,
      'payment.add',
      `دفعة ${formatLyd(input.amount)} من «${getCustomer(ctx, input.customerId)?.name}»`,
      { paymentId: id, customerId: input.customerId, amount: input.amount },
    );
    // A credit sale earns its points as it is paid (F3).
    earnOnPayment(ctx, { id, customerId: input.customerId, amount: input.amount });
    // A friend's first purchase on credit: her sender's points wait until she owes nothing (I4).
    payReferral(ctx, input.customerId, balance(ctx, input.customerId) <= 0);
    return id;
  });
}

export function deletePayment(ctx: Ctx, id: number) {
  allow(ctx, 'payments.delete');
  ctx.db.transaction(() => {
    const p = ctx.db.get<{ amount: number; name: string | null; method: string }>(
      'SELECT p.amount, p.method, c.name FROM payments p LEFT JOIN customers c ON c.id = p.customer_id WHERE p.id = ?',
      [id],
    );
    if (!p) return;
    // A deposit moved to her balance is the record of a cancelled order (I1), not a payment.
    if (p.method === 'order')
      throw new RuleError('هذا رصيد من عربون طلب مُلغى: لا يُحذف. يُرد لها من «رد رصيد».');
    ctx.db.run('DELETE FROM payments WHERE id = ?', [id]);
    logAction(ctx, 'payment.delete', `حذف دفعة ${formatLyd(p.amount)} من «${p.name ?? '—'}»`, {
      paymentId: id,
    });
  });
}

/**
 * Pays back to a customer money the shop owes them ("له رصيد", audit F-4): out of the drawer in
 * cash (counted in the shift), or by card or transfer. It can't be more than the shop owes. The
 * owner only (money out); using the credit on a new sale is a credit (آجل) sale, which takes it
 * off what the shop owes.
 */
export function recordPayout(
  ctx: Ctx,
  input: { customerId: number; amount: number; method: string; note?: string },
): number {
  const actor = allow(ctx, 'payouts.create');
  if (!getCustomer(ctx, input.customerId)) throw new RuleError('الزبون غير موجود');
  if (!Number.isInteger(input.amount) || input.amount <= 0)
    throw new RuleError('يرجى إدخال المبلغ المردود');
  const owedToThem = -balance(ctx, input.customerId);
  if (input.amount > owedToThem)
    throw new RuleError(
      `المبلغ أكبر من رصيد الزبون (${formatDinars(Math.max(0, owedToThem))} د.ل)`,
    );
  return ctx.db.transaction(() => {
    const shiftId = shiftFor(ctx, actor);
    const id = ctx.db.run(
      'INSERT INTO payouts (customer_id, amount, method, note, created_at, month, by, by_name, shift_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [
        input.customerId,
        input.amount,
        input.method,
        clean(input.note),
        nowStamp(ctx),
        nowMonth(ctx),
        ...who(ctx),
        shiftId,
      ],
    ).lastInsertRowId;
    logAction(
      ctx,
      'payout.add',
      `رد ${formatLyd(input.amount)} من رصيد «${getCustomer(ctx, input.customerId)?.name}»`,
      { payoutId: id, customerId: input.customerId, amount: input.amount },
    );
    return id;
  });
}

/** Undoes a payout recorded by mistake (the shop owes the customer that money again). */
export function deletePayout(ctx: Ctx, id: number) {
  allow(ctx, 'payments.delete');
  ctx.db.transaction(() => {
    const p = ctx.db.get<{ amount: number; name: string | null }>(
      'SELECT p.amount, c.name FROM payouts p LEFT JOIN customers c ON c.id = p.customer_id WHERE p.id = ?',
      [id],
    );
    if (!p) return;
    ctx.db.run('DELETE FROM payouts WHERE id = ?', [id]);
    logAction(ctx, 'payout.delete', `حذف رد ${formatLyd(p.amount)} لـ «${p.name ?? '—'}»`, {
      payoutId: id,
    });
  });
}

export function payments(ctx: Ctx, customerId: number): Payment[] {
  return ctx.db
    .all<{
      id: number;
      customer_id: number;
      amount: number;
      method: string;
      note: string | null;
      created_at: string;
      month: string;
    }>('SELECT * FROM payments WHERE customer_id = ? ORDER BY id DESC', [customerId])
    .map((p) => ({
      id: p.id,
      customerId: p.customer_id,
      amount: p.amount,
      method: p.method,
      note: p.note,
      createdAt: p.created_at,
      month: p.month,
    }));
}

/**
 * Deletes a customer. Refused while they owe money or are owed money, and while they have credit
 * sales or payments on record (deleting them would lose who owes what). Their cash sales keep
 * the customer's name.
 */
export function deleteCustomer(ctx: Ctx, id: number) {
  allow(ctx, 'customers.delete');
  ctx.db.transaction(() => {
    const c = getCustomer(ctx, id);
    if (!c) return;
    const b = balance(ctx, id);
    if (b > 0) throw new RuleError(`لا يمكن حذف «${c.name}»: عليه ${formatDinars(b)} د.ل`);
    if (b < 0) throw new RuleError(`لا يمكن حذف «${c.name}»: له رصيد ${formatDinars(-b)} د.ل`);
    const credit = ctx.db.get(
      `SELECT 1 FROM sales WHERE customer_id = ?1 AND (payment_method = 'credit' OR paid_credit > 0) UNION ALL SELECT 1 FROM payments WHERE customer_id = ?1 UNION ALL SELECT 1 FROM payouts WHERE customer_id = ?1 LIMIT 1`,
      [id],
    );
    if (credit) throw new RuleError(`لا يمكن حذف «${c.name}»: له تعاملات آجلة مسجلة`);
    if (ctx.db.get('SELECT 1 FROM orders WHERE customer_id = ? LIMIT 1', [id]))
      throw new RuleError(`لا يمكن حذف «${c.name}»: لها طلبات بعربون مسجلة`);
    if (ctx.db.get('SELECT 1 FROM repairs WHERE customer_id = ? LIMIT 1', [id]))
      throw new RuleError(`لا يمكن حذف «${c.name}»: لها صيانة مسجلة`);
    const points = pointsBalance(ctx, id);
    if (points > 0) throw new RuleError(`لا يمكن حذف «${c.name}»: له ${points} نقطة ولاء`);
    // No points left: their history goes with them.
    ctx.db.run('DELETE FROM loyalty_moves WHERE customer_id = ?', [id]);
    ctx.db.run('DELETE FROM customers WHERE id = ?', [id]);
    logAction(ctx, 'customer.delete', `حذف الزبون «${c.name}»`, { customerId: id });
  });
}

export type StatementLine = {
  kind: 'sale' | 'refund' | 'payment' | 'payout' | 'repair';
  /** The sale, return, payment, payout or repair id. */
  id: number;
  saleId: number | null;
  createdAt: string;
  /** What it adds to (positive) or takes off (negative) what the customer owes. */
  amount: number;
  /** What the customer owes after this line. */
  balance: number;
  note: string | null;
};

/**
 * The customer's statement: credit sales, refunds on returns of those sales, payments, and money
 * paid back to them, oldest first, with what they owe after each. Ends at balance().
 */
export function statement(ctx: Ctx, customerId: number): StatementLine[] {
  const rows = ctx.db.all<{
    kind: StatementLine['kind'];
    id: number;
    sale_id: number | null;
    created_at: string;
    amount: number;
    note: string | null;
  }>(
    `SELECT 'sale' AS kind, id, id AS sale_id, created_at, paid_credit AS amount, note
       FROM sales WHERE customer_id = ?1 AND (payment_method = 'credit' OR paid_credit > 0)
     UNION ALL
     SELECT 'refund', r.id, s.id, r.created_at, -(r.back_debt + r.back_balance), r.reason
       FROM returns r JOIN sale_lines l ON l.id = r.sale_line_id JOIN sales s ON s.id = l.sale_id
      WHERE s.customer_id = ?1 AND (r.refund_method IN ('debt', 'balance') OR r.back_debt + r.back_balance > 0)
     UNION ALL
     SELECT 'repair', x.id, NULL, p.created_at, p.amount, 'صيانة ' || x.ticket_no
       FROM repair_payments p JOIN repairs x ON x.id = p.repair_id
      WHERE x.customer_id = ?1 AND p.method = 'credit'
     UNION ALL
     SELECT 'payment', id, NULL, created_at, -amount, coalesce(note, method)
       FROM payments WHERE customer_id = ?1
     UNION ALL
     SELECT 'payout', id, NULL, created_at, amount, coalesce(note, method)
       FROM payouts WHERE customer_id = ?1
     ORDER BY created_at, kind DESC, id`,
    [customerId],
  );
  let running = 0;
  return rows.map((r) => {
    running += r.amount;
    return {
      kind: r.kind,
      id: r.id,
      saleId: r.sale_id,
      createdAt: r.created_at,
      amount: r.amount,
      balance: running,
      note: r.note,
    };
  });
}
