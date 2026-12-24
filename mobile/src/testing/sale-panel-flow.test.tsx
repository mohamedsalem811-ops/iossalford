/**
 * iPad (M2): the whole sale inside the cart panel, on a real (in-memory) database: paying in cash
 * with the change, a credit sale that needs its customer, a new customer, the discounts, a piece
 * added while paying, the sold step and the next sale.
 */
import { Stack } from 'expo-router';
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';

import { addToCart, type CartLine } from '@/domain/cart';
import { listCustomers, saveCustomer } from '@/domain/customers';
import { balance } from '@/domain/debts';
import { setPolicies } from '@/domain/policies';
import { getProduct, saveProduct } from '@/domain/products';
import { getSale, listSales } from '@/domain/sales';
import { openShift } from '@/domain/shifts';
import { makeCtx } from '@/domain/testing/ctx';
import { SalePanel } from '@/features/sale/sale-panel';
import { getCart, putCart } from '@/state/cart';
import { setActor } from '@/state/session';
import { ThemeProvider } from '@/theme';

jest.mock('expo-file-system', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- jest.mock factories cannot use imports
  return require('@/testing/memory-fs').memoryFs();
});
jest.mock('expo-haptics', () => ({
  selectionAsync: jest.fn(() => Promise.resolve()),
  impactAsync: jest.fn(() => Promise.resolve()),
  notificationAsync: jest.fn(() => Promise.resolve()),
  ImpactFeedbackStyle: { Light: 'light' },
  NotificationFeedbackType: { Success: 'success', Error: 'error' },
}));
jest.mock('expo-symbols', () => ({ SymbolView: () => null }));
jest.mock('@/lib/photos', () => ({ pickPhoto: jest.fn(), photoUri: () => null }));
const mockPrint = jest.fn((_doc: unknown) => Promise.resolve());
const mockShare = jest.fn((_doc: unknown) => Promise.resolve());
jest.mock('@/receipts/output', () => ({
  printReceipt: (doc: unknown) => mockPrint(doc),
  shareReceipt: (doc: unknown) => mockShare(doc),
}));

let ctx: ReturnType<typeof makeCtx>;
let ring: number;
const onReceipt = jest.fn();

/** Puts `n` more of the 850-dinar ring in the cart, as a tap on its card does. */
const add = (n = 1) =>
  putCart(
    'jewelry',
    (addToCart(getCart('jewelry'), getProduct(ctx, ring)!, 'Ring', n) as { cart: CartLine[] }).cart,
  );
const open = () =>
  renderRouter({
    _layout: () => (
      <ThemeProvider system="jewelry">
        <Stack />
      </ThemeProvider>
    ),
    index: () => <SalePanel ctx={ctx} onReceipt={onReceipt} />,
  });
const tap = async (id: string) => fireEvent.press(await screen.findByTestId(id));
const lastSale = () => getSale(ctx, listSales(ctx)[0]!.id)!;

beforeEach(async () => {
  ctx = makeCtx();
  ring = saveProduct(ctx, {
    name: 'Ring',
    category: 'خواتم',
    price: 850_000,
    cost: 500_000,
    stock: 9,
  });
  setActor({ kind: 'owner' });
  putCart('jewelry', []);
  jest.clearAllMocks();
});

it('sells for cash: the sum received gives the change, then the receipt and the next sale', async () => {
  add();
  await open();
  await tap('cart-checkout');
  // The exact amount is taken until another sum is chosen.
  expect(screen.getByTestId('checkout-change')).toHaveTextContent('بدون باقٍ');
  await tap('checkout-cash-1000');
  expect(screen.getByTestId('checkout-change')).toHaveTextContent('الباقي له 150 د.ل');
  await tap('checkout-confirm');

  expect(await screen.findByTestId('sold-title')).toBeOnTheScreen();
  expect(screen.getByTestId('sold-total')).toHaveTextContent('850 د.ل');
  expect(screen.getByTestId('sold-change')).toHaveTextContent('الباقي له 150 د.ل');
  expect(lastSale()).toMatchObject({ total: 850_000, paymentMethod: 'cash' });
  expect(getProduct(ctx, ring)!.stock).toBe(8);

  await tap('sold-print');
  expect(mockPrint).toHaveBeenCalledTimes(1);
  await tap('sold-share');
  expect(mockShare).toHaveBeenCalledTimes(1);
  await tap('sold-show-receipt');
  expect(onReceipt).toHaveBeenCalledTimes(1);

  // The next piece tapped begins the next sale; the one just sold does not come back.
  await act(async () => add());
  expect(screen.queryByTestId('sold-title')).toBeNull();
  expect(screen.getByTestId('cart-checkout')).toBeOnTheScreen();
  await act(async () => putCart('jewelry', []));
  expect(screen.queryByTestId('sold-title')).toBeNull();
  expect(listSales(ctx)).toHaveLength(1);
});

it('asks for the customer of a credit sale, found by name, and keeps them back in the cart', async () => {
  const sara = saveCustomer(ctx, { name: 'سارة أحمد', phone: '0912345678' });
  add();
  await open();
  await tap('cart-checkout');
  await tap('checkout-method-credit');
  expect(screen.queryByTestId('checkout-confirm')).toBeNull();
  expect(screen.queryByTestId('checkout-cash')).toBeNull();
  await tap('checkout-need-customer');
  await fireEvent.changeText(screen.getByTestId('checkout-customer-search'), 'سارة');
  await tap(`checkout-customer-${sara}`);
  expect(screen.getByTestId('checkout-customer')).toHaveTextContent(/سارة أحمد/);

  // To the cart and back: the customer and the payment are still there.
  await tap('checkout-back');
  await tap('cart-checkout');
  expect(screen.getByTestId('checkout-customer')).toHaveTextContent(/سارة أحمد/);
  await tap('checkout-confirm');
  expect(await screen.findByTestId('sold-title')).toBeOnTheScreen();
  expect(screen.queryByTestId('sold-change')).toBeNull();
  expect(lastSale()).toMatchObject({ paymentMethod: 'credit', customerId: sara });
  expect(balance(ctx, sara)).toBe(850_000);
});

it('adds a new customer from what was typed, or goes on without one', async () => {
  add();
  await open();
  await tap('cart-checkout');
  await tap('checkout-customer');
  await fireEvent.changeText(screen.getByTestId('checkout-customer-search'), '٠٩١ ٧٧٧ ٦٦٥٥');
  await tap('checkout-customer-new');
  expect(screen.getByTestId('checkout-phone')).toHaveDisplayValue('0917776655');
  await fireEvent.changeText(screen.getByTestId('checkout-name'), 'منى');
  await tap('checkout-customer-done');
  expect(screen.getByTestId('checkout-customer')).toHaveTextContent(/منى/);

  // Changed their mind, then named them again.
  await tap('checkout-customer');
  await tap('checkout-customer-change');
  await tap('checkout-customer-none');
  expect(screen.getByTestId('checkout-customer')).toHaveTextContent(/إضافة زبون/);
  await tap('checkout-customer');
  await fireEvent.changeText(screen.getByTestId('checkout-customer-search'), 'منى');
  await tap('checkout-customer-new');
  expect(screen.getByTestId('checkout-name')).toHaveDisplayValue('منى');
  await tap('checkout-customer-done');
  await tap('checkout-confirm');
  await screen.findByTestId('sold-title');
  expect(listCustomers(ctx).map((c) => c.name)).toEqual(['منى']);
});

it('goes back to the cart when a piece is added while paying, and the change starts again', async () => {
  add();
  await open();
  await tap('cart-checkout');
  await tap('checkout-cash-900');
  await act(async () => add());
  expect(screen.queryByTestId('checkout-confirm')).toBeNull();
  await tap('cart-checkout');
  expect(screen.getByTestId('checkout-total')).toHaveTextContent('1,700 د.ل');
  expect(screen.getByTestId('checkout-change')).toHaveTextContent('بدون باقٍ');
});

it('takes a quick discount and keeps the note on the sale', async () => {
  setPolicies(ctx, { quickDiscounts: [10] });
  add();
  await open();
  await tap('cart-checkout');
  await tap('checkout-quick-10');
  expect(screen.getByTestId('checkout-total')).toHaveTextContent('765 د.ل');
  await tap('checkout-more');
  await fireEvent.changeText(screen.getByTestId('checkout-note'), 'تغليف هدية');
  await tap('checkout-more-done');
  expect(screen.getByTestId('checkout-more')).toHaveTextContent(/تغليف هدية/);
  await tap('checkout-confirm');
  await screen.findByTestId('sold-title');
  expect(lastSale()).toMatchObject({ total: 765_000, note: 'تغليف هدية' });
});

it('comes back to paying with what was typed after a lock', async () => {
  add();
  await open();
  await tap('cart-checkout');
  await tap('checkout-more');
  await fireEvent.changeText(screen.getByTestId('checkout-note'), 'تغليف هدية');
  await act(async () => setActor(null));
  await screen.unmount();
  setActor({ kind: 'owner' });
  await open();
  expect(screen.getByTestId('draft-notice')).toBeOnTheScreen();
  expect(screen.getByTestId('checkout-more')).toHaveTextContent(/تغليف هدية/);
});

it('hides the phone numbers from an employee who may not see them', async () => {
  const sara = saveCustomer(ctx, { name: 'سارة أحمد', phone: '0912345678' });
  const huda = { kind: 'employee', id: 'e1', name: 'هدى' } as const;
  openShift({ ...ctx, actor: huda }, 0);
  setActor(huda);
  add();
  await open();
  await tap('cart-checkout');
  await tap('checkout-customer');
  const search = screen.getByTestId('checkout-customer-search');
  // Part of a number finds nobody; the whole number does.
  await fireEvent.changeText(search, '0912');
  expect(screen.queryByTestId(`checkout-customer-${sara}`)).toBeNull();
  await fireEvent.changeText(search, '0912345678');
  expect(screen.getByTestId(`checkout-customer-${sara}`)).not.toHaveTextContent(/0912345678/);
  await tap(`checkout-customer-${sara}`);
  expect(screen.getByTestId('checkout-customer')).toHaveTextContent(/سارة أحمد/);
  expect(screen.queryByText(/0912345678/)).toBeNull();
});

it('splits the payment: an amount typed, the rest with one tap, and says it on the sale', async () => {
  add();
  await open();
  await tap('cart-checkout');
  await tap('checkout-split');
  expect(screen.getByTestId('split-use')).toBeDisabled();
  await tap('split-cash');
  expect(screen.getByTestId('split-cash')).toHaveTextContent(/850/);
  for (const k of ['5', '0', '0']) await tap(`split-key-${k}`);
  expect(screen.getByTestId('split-left')).toHaveTextContent('بقي 350 د.ل');
  expect(screen.getByTestId('split-use')).toBeDisabled();
  await tap('split-card');
  expect(screen.getByTestId('split-left')).toHaveTextContent('كاش 500 + بطاقة 350');
  await tap('split-use');
  expect(screen.getByTestId('checkout-split')).toHaveTextContent(/كاش 500 \+ بطاقة 350/);
  expect(screen.queryByTestId('checkout-cash')).toBeNull();
  await tap('checkout-confirm');
  expect(await screen.findByTestId('sold-title')).toBeOnTheScreen();
  expect(screen.getByText(/كاش 500 \+ بطاقة 350/)).toBeOnTheScreen();
  expect(lastSale().paid).toEqual({ cash: 500_000, card: 350_000, transfer: 0, credit: 0 });
});

it('asks for the customer of the آجل part, and only that part is owed', async () => {
  const sara = saveCustomer(ctx, { name: 'سارة أحمد', phone: '0912345678' });
  add();
  await open();
  await tap('cart-checkout');
  await tap('checkout-split');
  await tap('split-cash');
  for (const k of ['5', '0', '0']) await tap(`split-key-${k}`);
  await tap('split-credit');
  await tap('split-use');
  expect(screen.getByTestId('checkout-customer')).toHaveTextContent(/مطلوب للجزء الآجل/);
  expect(screen.queryByTestId('checkout-confirm')).toBeNull();
  await tap('checkout-need-customer');
  await fireEvent.changeText(screen.getByTestId('checkout-customer-search'), 'سارة');
  await tap(`checkout-customer-${sara}`);
  await tap('checkout-confirm');
  await screen.findByTestId('sold-title');
  expect(balance(ctx, sara)).toBe(350_000);
});

it('asks for the split again when the total changes, and drops it for one way', async () => {
  setPolicies(ctx, { quickDiscounts: [10] });
  add();
  await open();
  await tap('cart-checkout');
  await tap('checkout-split');
  await tap('split-cash');
  for (const k of ['5', '0', '0']) await tap(`split-key-${k}`);
  await tap('split-card');
  await tap('split-use');
  await tap('checkout-quick-10');
  expect(screen.queryByTestId('checkout-confirm')).toBeNull();
  await tap('checkout-split-again');
  // 765 now: the card part again.
  expect(screen.getByTestId('split-left')).toHaveTextContent('زيادة 85 د.ل');
  await tap('split-card');
  for (const k of ['2', '6', '5']) await tap(`split-key-${k}`);
  await tap('split-use');
  expect(screen.getByTestId('checkout-confirm')).toBeOnTheScreen();
  await tap('checkout-method-transfer');
  await tap('checkout-confirm');
  await screen.findByTestId('sold-title');
  expect(lastSale()).toMatchObject({
    paymentMethod: 'transfer',
    paid: { cash: 0, card: 0, transfer: 765_000 },
  });
});
