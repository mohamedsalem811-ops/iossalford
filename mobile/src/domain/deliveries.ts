/**
 * Receiving stock (M4): a whole delivery from a supplier in one step. Every piece's quantity is
 * added, and a new cost becomes the cost of all its pieces (the owner's choice, not an average).
 * The supplier's invoice is kept among the original invoices, for the owner alone: it shows costs.
 */
import { formatLyd, usdToLyd } from '@/lib/money';

import { logAction } from './activity';
import { allow, allowView, clean, nowMonth, nowStamp, RuleError, who, type Ctx } from './context';
import { addOriginalInvoice, type InvoiceKind } from './original-invoices';
import { displayName, getProduct, receiveStock } from './products';
import { refuseIfOrdered } from './reserved';
import { getRate } from './settings';

export type DeliveryInput = {
  supplier?: string;
  invoiceNo?: string;
  /** The currency of the costs: dirhams, or US cents converted at today's rate. */
  currency: 'LYD' | 'USD';
  /** `cost` per piece; null: the cost it already has. */
  lines: { productId: number; quantity: number; cost: number | null }[];
  /** The photo of the supplier's invoice, already saved in the private folder (jewelry). */
  invoice?: { file: string; kind: InvoiceKind };
};

export type DeliveryDone = { id: number; pieces: number; total: number };

export function receiveDelivery(ctx: Ctx, input: DeliveryInput): DeliveryDone {
  allow(ctx, 'stock.adjust');
  allow(ctx, 'products.edit');
  const supplier = clean(input.supplier);
  const invoiceNo = clean(input.invoiceNo);
  if ((supplier?.length ?? 0) > 60) throw new RuleError('اسم المورد طويل (60 حرفاً على الأكثر)');
  if ((invoiceNo?.length ?? 0) > 40) throw new RuleError('رقم الفاتورة طويل (40 حرفاً على الأكثر)');
  if (!input.lines.length) throw new RuleError('أضف قطعة واحدة على الأقل');
  if (new Set(input.lines.map((l) => l.productId)).size !== input.lines.length)
    throw new RuleError('كل قطعة تُضاف مرة واحدة فقط');
  const usd = input.currency === 'USD';

  return ctx.db.transaction(() => {
    const rate = getRate(ctx);
    const lines = input.lines.map((l) => {
      const p = getProduct(ctx, l.productId);
      if (!p) throw new RuleError('قطعة في القائمة لم تعد موجودة في المخزون');
      const name = displayName(ctx, p);
      if (p.archived) throw new RuleError(`«${name}» مؤرشفة. استعدها أولاً من المؤرشفة.`);
      refuseIfOrdered(ctx, p.id);
      if (!Number.isInteger(l.quantity) || l.quantity < 1 || l.quantity > 100_000)
        throw new RuleError(`أدخل كمية «${name}»`);
      if (l.cost !== null && (!Number.isInteger(l.cost) || l.cost < 0))
        throw new RuleError(`تكلفة «${name}» غير صحيحة`);
      const costUsd = usd ? l.cost : null;
      const cost = l.cost === null ? p.cost : usd ? usdToLyd(l.cost, rate) : l.cost;
      // The same cost in dinars leaves the dollar cost it was made from.
      const changes = l.cost !== null && (usd || cost !== p.cost);
      return { p, name, quantity: l.quantity, cost, costUsd, changes };
    });
    const pieces = lines.reduce((n, l) => n + l.quantity, 0);
    const total = lines.reduce((n, l) => n + l.quantity * l.cost, 0);

    const title = [supplier, invoiceNo && `فاتورة ${invoiceNo}`].filter(Boolean).join(' • ');
    const invoiceId = input.invoice
      ? addOriginalInvoice(ctx, {
          ...input.invoice,
          title: (title || 'فاتورة مورد').slice(0, 80),
          productIds: lines.map((l) => l.p.id),
          ownerOnly: true,
        })
      : null;
    const id = ctx.db.run(
      `INSERT INTO deliveries (supplier, invoice_no, currency, rate, pieces, total, invoice_id, created_at, month, by, by_name)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        supplier,
        invoiceNo,
        input.currency,
        usd ? rate : null,
        pieces,
        total,
        invoiceId,
        nowStamp(ctx),
        nowMonth(ctx),
        ...who(ctx),
      ],
    ).lastInsertRowId;
    for (const l of lines) {
      const lineId = ctx.db.run(
        `INSERT INTO delivery_lines (delivery_id, product_id, name, sku, quantity, cost, cost_usd, old_cost)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, l.p.id, l.name, l.p.sku, l.quantity, l.cost, l.costUsd, l.p.cost],
      ).lastInsertRowId;
      receiveStock(
        ctx,
        l.p.id,
        l.quantity,
        lineId,
        title ? `استلام بضاعة: ${title}` : 'استلام بضاعة',
      );
      if (l.changes)
        ctx.db.run('UPDATE products SET cost = ?, cost_usd = ?, cost_rate = ? WHERE id = ?', [
          l.cost,
          l.costUsd,
          usd ? rate : null,
          l.p.id,
        ]);
    }
    logAction(
      ctx,
      'delivery.add',
      `استلام بضاعة${supplier ? ` من «${supplier}»` : ''}: ${pieces} قطعة بتكلفة ${formatLyd(total)}`,
      { deliveryId: id, products: lines.map((l) => ({ id: l.p.id, quantity: l.quantity })) },
    );
    return { id, pieces, total };
  });
}

/** The supplier names used before, the latest first, to choose from. */
export function recentSuppliers(ctx: Ctx): string[] {
  allowView(ctx, 'stock.adjust');
  return ctx.db
    .all<{ supplier: string }>(
      `SELECT supplier FROM deliveries WHERE supplier IS NOT NULL
        GROUP BY supplier ORDER BY max(id) DESC LIMIT 6`,
    )
    .map((r) => r.supplier);
}
