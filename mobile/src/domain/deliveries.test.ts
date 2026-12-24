/**
 * @jest-environment node
 *
 * Receiving stock and barcodes (M4): the new cost is every piece's cost, a scan finds a piece by
 * its factory's barcode or the shop's code, and the supplier's invoice is for the owner alone.
 */
import { OWNER } from '@/staff/model';

import { listActivity } from './activity';
import { cleanBarcode, linkBarcode, pieceByCode, unlinkBarcode } from './barcodes';
import { receiveDelivery, recentSuppliers } from './deliveries';
import {
  addOriginalInvoice,
  invoicesOf,
  listOriginalInvoices,
  openOriginalInvoice,
  setInvoiceProducts,
} from './original-invoices';
import { deleteProduct, getProduct, saveProduct, stockHistory } from './products';
import { setRate } from './settings';
import { EMPLOYEE, makeCtx, type TestCtx } from './testing/ctx';

let ctx: TestCtx;
let ring: number;
let chain: number;
beforeEach(() => {
  ctx = makeCtx('jewelry');
  setRate(ctx, 7_000);
  ring = saveProduct(ctx, {
    name: 'خاتم زركون',
    category: 'خواتم',
    price: 600_000,
    cost: 320_000,
    stock: 3,
  });
  chain = saveProduct(ctx, {
    name: 'سلسلة',
    category: 'قلادات',
    price: 500_000,
    costUsd: 4_000,
    stock: 1,
  });
});
afterEach(() => ctx.close());

const count = (table: string) => ctx.db.get<{ n: number }>(`SELECT count(*) n FROM ${table}`)!.n;

describe('receiveDelivery', () => {
  it('adds every piece at once, and the new cost is the cost of them all', () => {
    const r = receiveDelivery(ctx, {
      supplier: ' شركة النور ',
      invoiceNo: '1482',
      currency: 'LYD',
      lines: [
        { productId: ring, quantity: 2, cost: 340_000 },
        { productId: chain, quantity: 3, cost: null },
      ],
    });
    expect(r).toMatchObject({ pieces: 5, total: 2 * 340_000 + 3 * 280_000 });
    expect(getProduct(ctx, ring)).toMatchObject({ stock: 5, cost: 340_000, costUsd: null });
    // No cost typed: the one it had, with its dollars.
    expect(getProduct(ctx, chain)).toMatchObject({ stock: 4, cost: 280_000, costUsd: 4_000 });
    expect(stockHistory(ctx, ring)[0]).toMatchObject({
      delta: 2,
      kind: 'adjust',
      reason: 'استلام بضاعة: شركة النور • فاتورة 1482',
    });
    expect(
      ctx.db.all('SELECT product_id, quantity, cost, old_cost FROM delivery_lines ORDER BY id'),
    ).toEqual([
      { product_id: ring, quantity: 2, cost: 340_000, old_cost: 320_000 },
      { product_id: chain, quantity: 3, cost: 280_000, old_cost: 280_000 },
    ]);
    expect(listActivity(ctx, {})[0].summary).toContain('استلام بضاعة من «شركة النور»: 5 قطعة');
    expect(recentSuppliers(ctx)).toEqual(['شركة النور']);
  });

  it("takes dollar costs at today's rate; the same cost in dinars keeps the old dollars", () => {
    setRate(ctx, 7_500);
    receiveDelivery(ctx, {
      currency: 'LYD',
      lines: [{ productId: chain, quantity: 1, cost: 280_000 }],
    });
    expect(getProduct(ctx, chain)).toMatchObject({ costUsd: 4_000, costRate: 7_000 });
    receiveDelivery(ctx, {
      currency: 'USD',
      lines: [{ productId: chain, quantity: 1, cost: 4_000 }],
    });
    expect(getProduct(ctx, chain)).toMatchObject({
      stock: 3,
      cost: 300_000,
      costUsd: 4_000,
      costRate: 7_500,
    });
  });

  it('is the owner’s, and saves nothing when one line is wrong', () => {
    const line = { productId: ring, quantity: 1, cost: 1_000 };
    const bad = (lines: (typeof line)[]) => () => receiveDelivery(ctx, { currency: 'LYD', lines });
    expect(bad([])).toThrow('أضف قطعة');
    expect(bad([line, line])).toThrow('مرة واحدة');
    expect(bad([line, { productId: chain, quantity: 0, cost: 1 }])).toThrow('كمية «سلسلة»');
    expect(bad([line, { productId: chain, quantity: 1, cost: -1 }])).toThrow('غير صحيحة');
    expect(bad([line, { productId: 999, quantity: 1, cost: 1 }])).toThrow('لم تعد موجودة');
    ctx.setActor(EMPLOYEE);
    expect(bad([line])).toThrow();
    ctx.setActor(OWNER);
    expect(getProduct(ctx, ring)).toMatchObject({ stock: 3, cost: 320_000 });
    expect(count('deliveries')).toBe(0);
  });

  it('keeps the supplier’s invoice for the owner alone', () => {
    const many = Array.from({ length: 31 }, (_, i) =>
      saveProduct(ctx, { name: `قطعة ${i}`, category: 'أخرى', price: 1_000, stock: 0 }),
    );
    receiveDelivery(ctx, {
      supplier: 'شركة النور',
      currency: 'LYD',
      lines: [ring, ...many].map((productId) => ({ productId, quantity: 1, cost: null })),
      invoice: { file: 'invoice-abc123def456.jpg', kind: 'image' },
    });
    const [inv] = listOriginalInvoices(ctx);
    expect(inv).toMatchObject({ title: 'شركة النور', ownerOnly: true });
    expect(inv.productIds).toHaveLength(32);
    setInvoiceProducts(ctx, inv.id, [...inv.productIds, chain]);
    const gift = addOriginalInvoice(ctx, {
      file: 'invoice-fff123def456.jpg',
      kind: 'image',
      productIds: [ring],
    });
    expect(invoicesOf(ctx, ring).map((i) => i.id)).toEqual([gift, inv.id]);
    ctx.setActor(EMPLOYEE);
    ctx.approvals = { take: () => true };
    expect(invoicesOf(ctx, ring).map((i) => i.id)).toEqual([gift]);
    expect(() => openOriginalInvoice(ctx, inv.id, { approval: 'ok' })).toThrow('غير موجودة');
  });
});

describe('barcodes', () => {
  it('reads the same code the same way from the camera and a scanner', () => {
    expect(cleanBarcode(' ٥٧٠٠30\r\n')).toBe('570030');
    expect(cleanBarcode('rng-0007')).toBe('RNG-0007');
    expect(cleanBarcode('0012345678905')).toBe('012345678905');
    expect(cleanBarcode('5700302834512')).toBe('5700302834512');
  });

  it('finds a piece by its own code, and by the factory’s once linked', () => {
    const sku = getProduct(ctx, ring)!.sku;
    expect(pieceByCode(ctx, sku.toLowerCase())?.id).toBe(ring);
    expect(pieceByCode(ctx, '5700302834512')).toBeUndefined();
    expect(pieceByCode(ctx, ' ')).toBeUndefined();
    linkBarcode(ctx, ring, '5700302834512');
    expect(pieceByCode(ctx, '5700302834512')?.id).toBe(ring);
    expect(() => linkBarcode(ctx, chain, '5700302834512')).toThrow('للقطعة «خاتم زركون»');
    expect(() => linkBarcode(ctx, chain, sku)).toThrow('للقطعة «خاتم زركون»');
    expect(() => linkBarcode(ctx, chain, '12')).toThrow('غير صالح');
    // Editing the piece keeps it.
    saveProduct(ctx, { id: ring, name: 'خاتم', category: 'خواتم', price: 1_000, stock: 3 });
    expect(getProduct(ctx, ring)!.barcode).toBe('5700302834512');
    unlinkBarcode(ctx, ring);
    linkBarcode(ctx, chain, '5700302834512');
    expect(pieceByCode(ctx, '5700302834512')?.id).toBe(chain);
    ctx.setActor(EMPLOYEE);
    expect(() => linkBarcode(ctx, ring, '123456')).toThrow();
  });

  it('says a deleted piece’s code is free again', () => {
    linkBarcode(ctx, ring, '123456');
    deleteProduct(ctx, ring);
    expect(pieceByCode(ctx, '123456')).toBeUndefined();
  });
});
