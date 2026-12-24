/**
 * @jest-environment node
 *
 * Split payment (M4): one sale paid more than one way. The parts add up to what is due; the آجل
 * part alone becomes a debt and only the cash part goes in the drawer; a return takes the debt
 * down first, then gives back the ways it was paid, never more than each way paid.
 */
import { dayKey } from '@/lib/dates';
import { OWNER } from '@/staff/model';

import { listActivity } from './activity';
import { addToCart, type CartLine } from './cart';
import { checkout, CreditCodeNeeded, type CheckoutInput } from './checkout';
import { daySummary } from './day-summary';
import {
  allBalances,
  balance,
  deleteCustomer,
  recordPayment,
  recordPayout,
  statement,
} from './debts';
import { exchange } from './exchange';
import { getLoyalty, pointsBalance, setLoyalty } from './loyalty';
import { backText, paidLabel, paidText, type PaidParts } from './payment-parts';
import { getProduct, saveProduct } from './products';
import { breakdown, today } from './reports';
import {
  addReturn,
  getReturn,
  getSale,
  listReturns,
  listSales,
  refundChoicesForLine,
  refundPreview,
  returnsSummary,
  salesSummary,
} from './sales';
import { getShift, openShift, shiftTotals } from './shifts';
import { CREDIT_OK, EMPLOYEE, makeCtx, passing, type TestCtx } from './testing/ctx';

let ctx: TestCtx;
let ring: number;
let watch: number;
const HUDA = { name: 'هدى', phone: '0912345678' };
beforeEach(() => {
  ctx = makeCtx('jewelry', undefined, { autoShift: false });
  ring = saveProduct(ctx, {
    name: 'خاتم',
    category: 'خواتم',
    price: 425_000,
    cost: 200_000,
    stock: 20,
  });
  watch = saveProduct(ctx, {
    name: 'ساعة',
    category: 'ساعات',
    price: 1_000_000,
    cost: 1,
    stock: 9,
  });
});
afterEach(() => ctx.close());

const cartOf = (id: number, n: number): CartLine[] =>
  (addToCart([], getProduct(ctx, id)!, 'قطعة', n) as { cart: CartLine[] }).cart;
/** Two rings: 850. */
const sell = (parts: Partial<PaidParts>, extra: Partial<CheckoutInput> = {}) =>
  checkout(ctx, {
    cart: cartOf(ring, 2),
    paymentMethod: 'cash',
    parts,
    creditApproval: CREDIT_OK,
    ...extra,
  }).saleId;
const lineOf = (saleId: number) => getSale(ctx, saleId)!.lines[0].id;
const giveBack = (
  saleId: number,
  quantity = 1,
  refundMethod?: Parameters<typeof addReturn>[1]['refundMethod'],
) => addReturn(ctx, { ...passing(ctx), saleLineId: lineOf(saleId), quantity, refundMethod });
const backOf = (id: number) => {
  const { cash, card, transfer, balance, debt } = getReturn(ctx, id)!.back;
  return [debt, cash, card, transfer, balance];
};

describe('selling', () => {
  it('keeps what was paid each way, and says it', () => {
    const sale = getSale(ctx, sell({ cash: 500_000, card: 350_000 }))!;
    expect(sale.paid).toEqual({ cash: 500_000, card: 350_000, transfer: 0, credit: 0 });
    expect(sale.paymentMethod).toBe('cash');
    expect(paidLabel(sale)).toBe('كاش + بطاقة');
    expect(paidText(sale)).toBe('كاش 500 + بطاقة 350');
    expect(listActivity(ctx, {})[0].summary).toContain('كاش 500 + بطاقة 350');
  });

  it('takes the way with the most money as the main one, never آجل', () => {
    expect(getSale(ctx, sell({ card: 600_000, cash: 250_000 }))!.paymentMethod).toBe('card');
    const id = sell({ credit: 800_000, transfer: 50_000 }, { customer: HUDA });
    expect(getSale(ctx, id)!.paymentMethod).toBe('transfer');
  });

  it('is a normal sale when one way takes it all', () => {
    const id = sell({ card: 850_000 });
    expect(getSale(ctx, id)!).toMatchObject({ paymentMethod: 'card', paid: { card: 850_000 } });
    expect(paidText(getSale(ctx, id)!)).toBe('بطاقة');
  });

  it('refuses parts that do not add up to what is due, and sells nothing', () => {
    expect(() => sell({ cash: 500_000, card: 300_000 })).toThrow('ناقص 50 د.ل');
    expect(() => sell({ cash: 500_000, card: 400_000 })).toThrow('زائد 50 د.ل');
    expect(() => sell({ cash: 900_000, card: -50_000 })).toThrow('غير صحيحة');
    expect(getProduct(ctx, ring)!.stock).toBe(20);
    expect(listSales(ctx)).toHaveLength(0);
  });

  it('needs a customer for the آجل part, and the owner’s code from an employee', () => {
    expect(() => sell({ cash: 500_000, credit: 350_000 })).toThrow('الزبون');
    ctx.setActor(EMPLOYEE);
    openShift(ctx, 0);
    expect(() =>
      sell({ cash: 500_000, credit: 350_000 }, { customer: HUDA, creditApproval: undefined }),
    ).toThrow(CreditCodeNeeded);
    sell({ cash: 500_000, credit: 350_000 }, { customer: HUDA });
    sell({ cash: 500_000, card: 350_000 }, { creditApproval: undefined });
  });

  it('makes only the آجل part a debt', () => {
    const id = sell({ cash: 500_000, credit: 350_000 }, { customer: HUDA });
    const c = getSale(ctx, id)!.customerId!;
    expect(balance(ctx, c)).toBe(350_000);
    expect(allBalances(ctx).get(c)).toBe(350_000);
    expect(statement(ctx, c)).toMatchObject([{ kind: 'sale', amount: 350_000, balance: 350_000 }]);
    recordPayment(ctx, { customerId: c, amount: 350_000, method: 'cash' });
    expect(balance(ctx, c)).toBe(0);
    expect(() => deleteCustomer(ctx, c)).toThrow('آجلة');
  });

  it('puts only the cash part in the drawer, and each part in its own figure', () => {
    ctx.setActor(EMPLOYEE);
    const shift = openShift(ctx, 50_000);
    sell({ cash: 300_000, card: 200_000, transfer: 100_000, credit: 250_000 }, { customer: HUDA });
    const by = { cash: 300_000, card: 200_000, transfer: 100_000, credit: 250_000 };
    const totals = shiftTotals(ctx, getShift(ctx, shift)!);
    expect(totals).toMatchObject({ byMethod: by, sales: 1, expected: 350_000 });
    ctx.setActor(OWNER);
    expect(daySummary(ctx, dayKey(ctx.now()))).toMatchObject({ byMethod: by, sales: 1 });
    expect(today(ctx)).toMatchObject({ byMethod: by, total: 850_000, sales: 1 });
    const rows = breakdown(ctx, ['2026-11'], 'payment');
    expect(rows.map((r) => [r.key, r.total])).toEqual([
      ['cash', 300_000],
      ['credit', 250_000],
      ['card', 200_000],
      ['transfer', 100_000],
    ]);
    // The profit of the sale, 450, shared with nothing lost.
    expect(rows.reduce((t, r) => t + r.profit, 0)).toBe(450_000);
  });

  it('is found under each way it was paid, with that part', () => {
    sell({ cash: 500_000, card: 350_000 });
    sell({ card: 850_000 });
    expect(listSales(ctx, { paymentMethod: 'cash' })).toHaveLength(1);
    expect(listSales(ctx, { paymentMethod: 'card' })).toHaveLength(2);
    expect(listSales(ctx, { paymentMethod: 'credit' })).toHaveLength(0);
    expect(salesSummary(ctx, { paymentMethod: 'cash' })).toEqual({ count: 1, total: 500_000 });
    expect(salesSummary(ctx, { paymentMethod: 'card' })).toEqual({ count: 2, total: 1_200_000 });
    expect(salesSummary(ctx)).toEqual({ count: 2, total: 1_700_000 });
  });

  it('earns points on the money now and on the آجل part as it is paid; none are spent on it', () => {
    setLoyalty(ctx, { ...getLoyalty(ctx), enabled: true, spendPerPoint: 10_000, minRedeem: 1 });
    const id = sell({ cash: 500_000, credit: 350_000 }, { customer: HUDA });
    const c = getSale(ctx, id)!.customerId!;
    expect(pointsBalance(ctx, c)).toBe(50);
    expect(() => sell({ cash: 500_000, credit: 349_000 }, { customer: HUDA, points: 10 })).toThrow(
      'الآجل',
    );
    recordPayment(ctx, { customerId: c, amount: 350_000, method: 'cash' });
    expect(pointsBalance(ctx, c)).toBe(85);
  });
});

describe('returning', () => {
  it('takes the آجل part off the debt first, then gives back the money', () => {
    const id = sell({ cash: 500_000, credit: 350_000 }, { customer: HUDA });
    const c = getSale(ctx, id)!.customerId!;
    // 425 back: the 350 she owes, and 75 in cash.
    const first = giveBack(id);
    expect(backOf(first)).toEqual([350_000, 75_000, 0, 0, 0]);
    expect(backText(getReturn(ctx, first)!)).toBe('خصم من الدين 350 + كاش 75');
    expect(balance(ctx, c)).toBe(0);
    expect(backOf(giveBack(id))).toEqual([0, 425_000, 0, 0, 0]);
    expect(balance(ctx, c)).toBe(0);
  });

  it('never gives back more one way than was paid that way', () => {
    const id = sell({ cash: 300_000, card: 200_000, transfer: 350_000 });
    expect(backOf(giveBack(id))).toEqual([0, 300_000, 125_000, 0, 0]);
    expect(backOf(giveBack(id))).toEqual([0, 0, 75_000, 350_000, 0]);
  });

  it('takes only the cash given back out of the drawer', () => {
    ctx.setActor(EMPLOYEE);
    const shift = openShift(ctx, 0);
    const id = sell({ cash: 300_000, card: 550_000 });
    giveBack(id);
    expect(shiftTotals(ctx, getShift(ctx, shift)!)).toMatchObject({
      refunded: 425_000,
      cashRefunds: 300_000,
      refundsBy: { cash: 300_000, card: 125_000 },
      expected: 0,
    });
    ctx.setActor(OWNER);
    expect(daySummary(ctx, dayKey(ctx.now()))).toMatchObject({
      cashRefunds: 300_000,
      refundsBy: { cash: 300_000, card: 125_000 },
    });
    expect(listReturns(ctx, undefined, undefined, 'card')).toHaveLength(1);
    expect(returnsSummary(ctx, undefined, 'card')).toEqual({ count: 1, total: 125_000 });
  });

  it('may put the money on her balance instead, the debt still first', () => {
    const id = sell({ cash: 500_000, credit: 350_000 }, { customer: HUDA });
    const c = getSale(ctx, id)!.customerId!;
    expect(refundChoicesForLine(ctx, lineOf(id))).toEqual(['paid', 'balance']);
    expect(backOf(giveBack(id, 1, 'balance'))).toEqual([350_000, 0, 0, 0, 75_000]);
    expect(balance(ctx, c)).toBe(-75_000);
    expect(statement(ctx, c).at(-1)).toMatchObject({ kind: 'refund', amount: -425_000 });
  });

  it('has no other way, and no balance without a customer', () => {
    const id = sell({ cash: 500_000, card: 350_000 });
    expect(refundChoicesForLine(ctx, lineOf(id))).toEqual(['paid']);
    expect(() => giveBack(id, 1, 'cash')).toThrow('كما دُفعت');
    expect(() => giveBack(id, 1, 'balance')).toThrow('رصيد');
  });

  it('shows how the money will go back before it is saved', () => {
    const id = sell({ cash: 500_000, credit: 350_000 }, { customer: HUDA });
    expect(refundPreview(ctx, lineOf(id), 425_000, 'paid')).toMatchObject({
      debt: 350_000,
      cash: 75_000,
    });
    expect(refundPreview(ctx, lineOf(id), 100_000, 'balance')).toMatchObject({
      debt: 100_000,
      balance: 0,
    });
  });

  it('gives a paid debt back as her balance', () => {
    const id = sell({ cash: 500_000, credit: 350_000 }, { customer: HUDA });
    const c = getSale(ctx, id)!.customerId!;
    recordPayment(ctx, { customerId: c, amount: 350_000, method: 'cash' });
    giveBack(id, 2);
    expect(balance(ctx, c)).toBe(-350_000);
    recordPayout(ctx, { customerId: c, amount: 350_000, method: 'cash' });
    expect(balance(ctx, c)).toBe(0);
  });
});

describe('exchanging', () => {
  const swap = (
    saleId: number,
    id: number,
    n: number,
    quantity = 2,
    way: 'cash' | 'card' = 'cash',
  ) =>
    exchange(ctx, {
      ret: { ...passing(ctx), saleLineId: lineOf(saleId), quantity },
      sale: { cart: cartOf(id, n), paymentMethod: way, creditApproval: CREDIT_OK },
    });

  it('moves only the difference, the chosen way', () => {
    ctx.setActor(EMPLOYEE);
    const shift = openShift(ctx, 0);
    const id = sell({ cash: 500_000, card: 350_000 });
    const r = swap(id, watch, 1);
    expect(r.difference).toBe(150_000);
    expect(backOf(r.returnId)).toEqual([0, 850_000, 0, 0, 0]);
    expect(shiftTotals(ctx, getShift(ctx, shift)!).expected).toBe(650_000);
  });

  it('keeps the debt when the new piece costs more: the difference is paid', () => {
    const id = sell({ cash: 500_000, credit: 350_000 }, { customer: HUDA });
    const c = getSale(ctx, id)!.customerId!;
    const r = swap(id, watch, 1);
    expect(getSale(ctx, r.saleId)!.paid).toMatchObject({ cash: 650_000, credit: 350_000 });
    expect(getSale(ctx, r.saleId)!.customerId).toBe(c);
    expect(balance(ctx, c)).toBe(350_000);
  });

  it('takes the difference off the debt first when the new piece costs less', () => {
    const id = sell({ cash: 500_000, credit: 350_000 }, { customer: HUDA });
    const c = getSale(ctx, id)!.customerId!;
    // 425 less: the 350 she owes, and 75 back in cash.
    const r = swap(id, ring, 1);
    expect(balance(ctx, c)).toBe(0);
    expect(backOf(r.returnId)).toEqual([350_000, 500_000, 0, 0, 0]);
    expect(getSale(ctx, r.saleId)!.paid).toMatchObject({ cash: 425_000, credit: 0 });
  });

  it('does not put a sale paid in money on credit', () => {
    const id = sell({ cash: 500_000, card: 350_000 });
    expect(() =>
      exchange(ctx, {
        ret: { ...passing(ctx), saleLineId: lineOf(id), quantity: 1 },
        sale: { cart: cartOf(ring, 1), paymentMethod: 'credit', creditApproval: CREDIT_OK },
      }),
    ).toThrow('آجل');
  });
});
