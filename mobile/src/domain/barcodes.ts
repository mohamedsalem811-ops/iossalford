/**
 * Barcodes (M4): what a scan means. A piece is found by the barcode its factory printed on it,
 * linked to it once by the owner, or by the shop's own code (RNG-0007), printed on its label.
 */
import { latinDigits } from '@/lib/digits';

import { logAction } from './activity';
import { allow, nowStamp, RuleError, type Ctx } from './context';
import { displayName, getProduct, type Product } from './products';

/**
 * A scanned code as it is saved and compared. The camera reads a 12-digit American barcode as 13
 * digits with a 0 first, a Bluetooth scanner as 12: both become the 12.
 */
export function cleanBarcode(raw: string): string {
  const code = latinDigits(raw)
    .toUpperCase()
    .replace(/[^A-Z0-9./ -]/g, '')
    .trim();
  return /^0\d{12}$/.test(code) ? code.slice(1) : code;
}

/** The piece a scan names, archived ones included (the screen says so), or undefined. */
export function pieceByCode(ctx: Ctx, raw: string): Product | undefined {
  const code = cleanBarcode(raw);
  if (!code) return undefined;
  const r =
    ctx.db.get<{ id: number }>('SELECT id FROM products WHERE barcode = ?', [code]) ??
    ctx.db.get<{ id: number }>('SELECT id FROM products WHERE sku = ? COLLATE NOCASE', [code]);
  return r ? getProduct(ctx, r.id) : undefined;
}

/** Links the factory's barcode to a piece, in place of one it had. */
export function linkBarcode(ctx: Ctx, productId: number, raw: string) {
  allow(ctx, 'products.edit');
  const code = cleanBarcode(raw);
  if (code.length < 4 || code.length > 64) throw new RuleError('الباركود غير صالح');
  ctx.db.transaction(() => {
    const p = getProduct(ctx, productId);
    if (!p) throw new RuleError('القطعة غير موجودة في المخزون');
    const other = pieceByCode(ctx, code);
    if (other && other.id !== productId)
      throw new RuleError(`الباركود ${code} للقطعة «${displayName(ctx, other)}»`);
    if (p.barcode === code) return;
    ctx.db.run('UPDATE products SET barcode = ?, updated_at = ? WHERE id = ?', [
      code,
      nowStamp(ctx),
      productId,
    ]);
    logAction(ctx, 'product.barcode', `ربط باركود بالقطعة «${displayName(ctx, p)}»`, {
      productId,
      from: p.barcode,
      to: code,
    });
  });
}

/** Takes the factory's barcode off a piece (linked by mistake). */
export function unlinkBarcode(ctx: Ctx, productId: number) {
  allow(ctx, 'products.edit');
  ctx.db.transaction(() => {
    const p = getProduct(ctx, productId);
    if (!p) throw new RuleError('القطعة غير موجودة في المخزون');
    if (!p.barcode) return;
    ctx.db.run('UPDATE products SET barcode = NULL, updated_at = ? WHERE id = ?', [
      nowStamp(ctx),
      productId,
    ]);
    logAction(ctx, 'product.barcode', `إزالة الباركود من القطعة «${displayName(ctx, p)}»`, {
      productId,
      from: p.barcode,
      to: null,
    });
  });
}
