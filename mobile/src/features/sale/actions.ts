import { Alert } from 'react-native';

import { addSet, addToCart, problemMessage, type CartProblem, type Result } from '@/domain/cart';
import { cleanBarcode, pieceByCode } from '@/domain/barcodes';
import type { Ctx } from '@/domain/context';
import { displayName, getProduct, type Product } from '@/domain/products';
import { forSale } from '@/domain/reserved';
import { getSet, setForCart } from '@/domain/sets';
import { getCart, putCart } from '@/state/cart';
import { haptic } from '@/lib/haptics';
import { formatLyd } from '@/lib/money';

/** Says why the cart did not change, with the piece's name (and size for scarves). */
export function showCartProblem(problem: CartProblem) {
  haptic.error();
  Alert.alert('لم تتم الإضافة', problemMessage(problem), [{ text: 'حسناً' }]);
}

function apply(ctx: Ctx, result: Result): boolean {
  if ('problem' in result) {
    showCartProblem(result.problem);
    return false;
  }
  putCart(ctx.system, result.cart);
  haptic.light();
  return true;
}

/**
 * Adds pieces to the system's cart, checked against the stock saved now (not the stock the
 * grid showed when it was drawn). False, with a message, when it can't be added.
 */
export function addPiece(ctx: Ctx, product: Product, quantity = 1, unitPrice?: number): boolean {
  const current = getProduct(ctx, product.id);
  const name = displayName(ctx, current ?? product);
  if (!current) {
    showCartProblem({ kind: 'missing', name });
    return false;
  }
  // Pieces held for customers by a deposit are not free to sell (I2).
  return apply(
    ctx,
    addToCart(getCart(ctx.system), forSale(ctx, current), name, quantity, unitPrice),
  );
}

/**
 * A scan while selling (M4): the piece goes in the cart, as a tap on it does. What to say in the
 * camera window, or null when nothing was added (a message says why).
 */
export function addScanned(ctx: Ctx, code: string): string | null {
  const p = pieceByCode(ctx, code);
  if (!p || p.archived) {
    haptic.error();
    Alert.alert(
      p ? 'القطعة مؤرشفة' : 'باركود غير معروف',
      p
        ? `«${displayName(ctx, p)}» مؤرشفة ولا تُباع حتى يستعيدها المالك.`
        : `لا توجد قطعة بالرمز ${cleanBarcode(code)}. يربطه المالك بقطعته من «استلام بضاعة».`,
      [{ text: 'حسناً' }],
    );
    return null;
  }
  return addPiece(ctx, p) ? `أُضيفت: ${displayName(ctx, p)} • ${formatLyd(p.price)}` : null;
}

/** Adds one whole set, its discount spread over its pieces. */
export function addWholeSet(ctx: Ctx, setId: number): boolean {
  const set = getSet(ctx, setId);
  if (!set) {
    showCartProblem({ kind: 'missing', name: 'الطقم' });
    return false;
  }
  return apply(ctx, addSet(getCart(ctx.system), setForCart(ctx, set)));
}
