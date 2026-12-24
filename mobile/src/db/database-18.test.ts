/**
 * @jest-environment node
 *
 * Database 18 (M4): what was paid each way on every sale and given back each way on every return
 * (split payment), the factory barcode of a piece, and deliveries from suppliers. Old sales and
 * returns are filled from the one way they had, so no past figure changes. The owner's device
 * runs database 17.
 */
import { restoreSnapshot, writeSnapshot } from '@/backup/engine';
import type { Ctx } from '@/domain/context';
import { allBalances, balance } from '@/domain/debts';
import { daySummary } from '@/domain/day-summary';
import { breakdown } from '@/domain/reports';
import { getReturn, getSale } from '@/domain/sales';
import { OWNER } from '@/staff/model';

import { migrate } from './migrate';
import { migrations } from './schema';
import { openFileDb, openMemoryDb } from './testing/node-db';
import { tempDir } from './testing/temp-files';
import type { Db } from './types';

const upTo = (version: number) => migrations.filter((m) => m.version <= version);
const ctxOf = (db: Db): Ctx => ({
  db,
  system: 'jewelry',
  now: () => new Date(2026, 10, 17, 12),
  actor: OWNER,
});
const METHODS = ['cash', 'card', 'transfer', 'credit'] as const;

/** One sale of 200 each way (50 of it a deposit, 10 points on the cash one), each half returned. */
function fill(db: Db) {
  db.run(
    "INSERT INTO customers (name, phone, created_at) VALUES ('هدى', '0912222222', '2026-11-01')",
  );
  METHODS.forEach((method, i) => {
    db.run(
      `INSERT INTO sales (id, created_at, month, payment_method, customer_id, rate, total, total_cost, deposit_used, points_paid)
       VALUES (?, '2026-11-02T10:00:00', '2026-11', ?, 1, 7000, 200000, 100000, 50000, ?)`,
      [i + 1, method, method === 'cash' ? 10_000 : 0],
    );
    db.run(
      `INSERT INTO sale_lines (id, sale_id, product_id, name, sku, quantity, unit_cost, list_price, unit_price, line_total, line_cost)
       VALUES (?, ?, 1, 'خاتم', 'R-1', 2, 50000, 100000, 100000, 200000, 100000)`,
      [i + 1, i + 1],
    );
    db.run(
      `INSERT INTO returns (id, sale_line_id, product_id, name, quantity, refund, cost, created_at, month, refund_method)
       VALUES (?, ?, 1, 'خاتم', 1, 100000, 50000, '2026-11-02T11:00:00', '2026-11', ?)`,
      [i + 1, i + 1, ['cash', 'card', 'balance', 'debt'][i]],
    );
  });
}

const PAID = [
  { cash: 140_000, card: 0, transfer: 0, credit: 0 },
  { cash: 0, card: 150_000, transfer: 0, credit: 0 },
  { cash: 0, card: 0, transfer: 150_000, credit: 0 },
  { cash: 0, card: 0, transfer: 0, credit: 150_000 },
];
const BACK = [
  { cash: 100_000, card: 0, transfer: 0, balance: 0, debt: 0 },
  { cash: 0, card: 100_000, transfer: 0, balance: 0, debt: 0 },
  { cash: 0, card: 0, transfer: 0, balance: 100_000, debt: 0 },
  { cash: 0, card: 0, transfer: 0, balance: 0, debt: 100_000 },
];

function expectFilled(db: Db) {
  const ctx = ctxOf(db);
  expect([1, 2, 3, 4].map((id) => getSale(ctx, id)!.paid)).toEqual(PAID);
  expect([1, 2, 3, 4].map((id) => getReturn(ctx, id)!.back)).toEqual(BACK);
  // 150 on credit less 100 off the debt and 100 put on the balance.
  expect(balance(ctx, 1)).toBe(-50_000);
  expect(allBalances(ctx).get(1)).toBe(-50_000);
  const day = daySummary(ctx, '2026-11-02');
  expect(day.byMethod).toEqual({
    cash: 140_000,
    card: 150_000,
    transfer: 150_000,
    credit: 150_000,
  });
  expect(day.refundsBy).toEqual({
    cash: 100_000,
    card: 100_000,
    transfer: 0,
    balance: 100_000,
    debt: 100_000,
  });
  expect(
    breakdown(ctx, ['2026-11'], 'payment')
      .map((r) => [r.key, r.total, r.quantity, r.profit])
      .sort(),
  ).toEqual(METHODS.map((m) => [m, 200_000, 2, 100_000]).sort());
}

it('fills the old sales and returns from the way they had, and keeps every figure', () => {
  const db = openMemoryDb();
  migrate(db, upTo(17));
  fill(db);
  const before = {
    sales: db.all('SELECT * FROM sales'),
    returns: db.all('SELECT * FROM returns'),
  };
  migrate(db, migrations);
  expect(db.all('SELECT * FROM sales')).toMatchObject(before.sales as object[]);
  expect(db.all('SELECT * FROM returns')).toMatchObject(before.returns as object[]);
  expectFilled(db);
  expect(db.all('PRAGMA foreign_key_check')).toEqual([]);
});

it('fills a sale and a return saved with one way only', () => {
  const db = openMemoryDb();
  migrate(db, migrations);
  fill(db);
  expectFilled(db);
});

it('restores a backup from database 17 with the ways filled', () => {
  const dir = tempDir();
  try {
    const old = openFileDb(dir.at('old-live.db'));
    migrate(old, upTo(17));
    fill(old);
    writeSnapshot(old, openFileDb, dir.at('old.db'), { system: 'jewelry', madeAt: 'x' });
    old.close();
    const live = openFileDb(dir.at('jewelry.db'));
    migrate(live, migrations);
    restoreSnapshot(live, openFileDb, dir.at('old.db'));
    expectFilled(live);
    live.close();
  } finally {
    dir.remove();
  }
});

it('gives a piece one factory barcode, never the same for two', () => {
  const db = openMemoryDb();
  migrate(db, migrations);
  const add = (sku: string, barcode: string | null) =>
    db.run(
      `INSERT INTO products (sku, name, category, price, cost, stock, barcode, created_at, updated_at)
       VALUES (?, 'خاتم', 'خواتم', 1000, 500, 1, ?, '2026-11-01', '2026-11-01')`,
      [sku, barcode],
    );
  add('RNG-1', null);
  add('RNG-2', null);
  add('RNG-3', '6291041500213');
  expect(() => add('RNG-4', '6291041500213')).toThrow();
  expect(() => add('RNG-5', '')).toThrow();
});

it('keeps the invoices from before open to staff, and a delivery with its lines', () => {
  const db = openMemoryDb();
  migrate(db, upTo(17));
  db.run(
    "INSERT INTO original_invoices (file, kind, created_at) VALUES ('invoice-aaaaaa.jpg', 'image', '2026-11-01')",
  );
  migrate(db, migrations);
  expect(db.get('SELECT owner_only FROM original_invoices')).toEqual({ owner_only: 0 });
  const id = db.run(
    `INSERT INTO deliveries (currency, pieces, total, created_at, month) VALUES ('LYD', 6, 1920000, '2026-12-01T10:00:00', '2026-12')`,
  ).lastInsertRowId;
  db.run(
    `INSERT INTO delivery_lines (delivery_id, name, sku, quantity, cost, old_cost) VALUES (?, 'خاتم', 'RNG-1', 6, 320000, 0)`,
    [id],
  );
  expect(db.get('SELECT uid IS NOT NULL AS u FROM deliveries')).toEqual({ u: 1 });
  expect(() =>
    db.run(
      `INSERT INTO delivery_lines (delivery_id, name, sku, quantity, cost, old_cost) VALUES (?, 'خاتم', 'RNG-1', 0, 1, 0)`,
      [id],
    ),
  ).toThrow();
  db.run('DELETE FROM deliveries');
  expect(db.get('SELECT count(*) n FROM delivery_lines')).toEqual({ n: 0 });
});
