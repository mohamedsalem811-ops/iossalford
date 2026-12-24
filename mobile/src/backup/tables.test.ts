/**
 * @jest-environment node
 *
 * A restore brings back every table. The list was missing the tables of database 16 (the repair
 * services, the services ticked on a repair, the original invoices): a restore emptied them.
 */
import { migrate } from '@/db/migrate';
import { openFileDb, openMemoryDb } from '@/db/testing/node-db';
import { tempDir } from '@/db/testing/temp-files';
import { TABLES } from '@/domain/backup';

import { restoreSnapshot, writeSnapshot } from './engine';

it('names every table of the database', () => {
  const db = openMemoryDb();
  migrate(db);
  const all = db
    .all<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'",
    )
    .map((t) => t.name);
  expect([...TABLES].sort()).toEqual(all.sort());
});

it('brings back the repair services, the invoices and the deliveries', () => {
  const dir = tempDir();
  try {
    const old = openFileDb(dir.at('old.db'));
    migrate(old);
    old.exec(`
      INSERT INTO customers (id, name, created_at) VALUES (1, 'هدى', '2026-11-01');
      INSERT INTO products (id, sku, name, category, price, cost, stock, created_at, updated_at)
        VALUES (1, 'RNG-1', 'خاتم', 'خواتم', 1000, 500, 1, '2026-11-01', '2026-11-01');
      INSERT INTO repairs (id, ticket_no, customer_id, description, work, price, ready_by, created_at, month)
        VALUES (1, 'R-1', 1, 'خاتم', 'polish', 1000, '2026-11-08', '2026-11-01T10:00:00', '2026-11');
      INSERT INTO repair_services (id, name, price, created_at) VALUES (1, 'تلميع', 1000, '2026-11-01');
      INSERT INTO repair_lines (repair_id, service_id, name, price) VALUES (1, 1, 'تلميع', 1000);
      INSERT INTO original_invoices (id, file, kind, created_at)
        VALUES (1, 'invoice-aaaaaa.jpg', 'image', '2026-11-01');
      INSERT INTO original_invoice_products VALUES (1, 1);
      INSERT INTO deliveries (id, currency, pieces, total, invoice_id, created_at, month)
        VALUES (1, 'LYD', 1, 500, 1, '2026-11-01T10:00:00', '2026-11');
      INSERT INTO delivery_lines (delivery_id, product_id, name, sku, quantity, cost, old_cost)
        VALUES (1, 1, 'خاتم', 'RNG-1', 1, 500, 0);
    `);
    writeSnapshot(old, openFileDb, dir.at('backup.db'), { system: 'jewelry', madeAt: 'x' });
    const live = openFileDb(dir.at('live.db'));
    migrate(live);
    restoreSnapshot(live, openFileDb, dir.at('backup.db'));
    for (const t of TABLES.filter((t) => t !== 'settings'))
      expect([t, live.all(`SELECT * FROM ${t}`)]).toEqual([t, old.all(`SELECT * FROM ${t}`)]);
    old.close();
    live.close();
  } finally {
    dir.remove();
  }
});
