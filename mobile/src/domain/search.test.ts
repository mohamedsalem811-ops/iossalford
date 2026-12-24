import { checkout } from './checkout';
import { addToCart, type CartLine } from './cart';
import { customerSuggestions, listCustomers, saveCustomer } from './customers';
import { getProduct, listProducts, saveProduct } from './products';
import { listReceipts } from './receipts';
import { listSales, salesSummary } from './sales';
import { makeCtx } from './testing/ctx';

/** One sale of «خاتم ذهب زركون» to «فاطمة الزهراء» in «سوق الجمعة». */
function shop() {
  const ctx = makeCtx();
  saveCustomer(ctx, { name: 'فاطمة الزهراء', phone: '0912345678', area: 'سوق الجمعة' });
  saveCustomer(ctx, { name: 'منى', phone: '0923334444' });
  const id = saveProduct(ctx, {
    name: 'خاتم ذهب زركون',
    sku: 'RNG-0001',
    brand: 'Pandora',
    category: 'خواتم',
    cost: 100_000,
    price: 350_000,
    stock: 3,
    lowStock: 1,
  });
  const p = getProduct(ctx, id)!;
  checkout(ctx, {
    cart: (addToCart([], p, p.name, 1) as { cart: CartLine[] }).cart,
    paymentMethod: 'cash',
    customer: { name: 'فاطمة الزهراء', phone: '0912345678' },
  });
  return ctx;
}

describe('every search in the database (M1)', () => {
  it.each(['خاتم زركون', 'زركون خاتم', 'pandora خاتم', 'rng-0001'])('finds the piece: %s', (s) => {
    const ctx = shop();
    expect(listProducts(ctx, { search: s })).toHaveLength(1);
    expect(listSales(ctx, { search: s })).toHaveLength(1);
    expect(listReceipts(ctx, { search: s })).toHaveLength(1);
  });
  it('finds her however the name is written, with the piece or without', () => {
    const ctx = shop();
    for (const s of ['فاطمه', 'الزهراء فاطمة', 'فاطمه زركون'])
      expect(salesSummary(ctx, { search: s }).count).toBe(1);
    expect(salesSummary(ctx, { search: 'فاطمة لؤلؤ' }).count).toBe(0);
    expect(listCustomers(ctx, 'فاطمه').map((c) => c.name)).toEqual(['فاطمة الزهراء']);
    expect(listCustomers(ctx, 'الجمعه سوق')).toHaveLength(1);
    expect(listCustomers(ctx, '0912')).toHaveLength(1);
    expect(customerSuggestions(ctx, 'زهراء فاطمه')).toHaveLength(1);
  });
  it('a number typed in small groups finds nobody for someone who may not see the phones', () => {
    const ctx = makeCtx();
    saveCustomer(ctx, { name: 'زبون 0912345678', phone: '0912345678' });
    expect(listCustomers(ctx, '09 12 34', false)).toHaveLength(0);
    expect(listCustomers(ctx, '0912345678', false)).toHaveLength(1);
  });
});
