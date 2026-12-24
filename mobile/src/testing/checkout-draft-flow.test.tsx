/** The checkout given back after the app locks (M1): for the same cart, and only that one. */
import { Stack } from 'expo-router';
import { fireEvent, renderRouter, screen } from 'expo-router/testing-library';

import { addToCart, type CartLine } from '@/domain/cart';
import { getProduct, saveProduct } from '@/domain/products';
import { makeCtx } from '@/domain/testing/ctx';
import { CheckoutView } from '@/features/sale/checkout-view';
import { putCart } from '@/state/cart';
import { setActor } from '@/state/session';
import { ThemeProvider } from '@/theme';

jest.mock('expo-file-system', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- jest.mock factories cannot use imports
  return require('@/testing/memory-fs').memoryFs();
});
jest.mock('expo-haptics', () => ({ selectionAsync: jest.fn(() => Promise.resolve()) }));
jest.mock('expo-symbols', () => ({ SymbolView: () => null }));
jest.mock('@/lib/photos', () => ({ pickPhoto: jest.fn(), photoUri: () => null }));
jest.mock('@expo/ui/community/segmented-control', () => ({
  __esModule: true,
  default: () => null,
}));

const ctx = makeCtx();
const id = saveProduct(ctx, {
  name: 'Ring',
  category: 'خواتم',
  price: 350_000,
  cost: 200_000,
  stock: 5,
});
const newCart = () => {
  const cart = (addToCart([], getProduct(ctx, id)!, 'Ring', 1) as { cart: CartLine[] }).cart;
  putCart('jewelry', cart);
};
const open = () =>
  renderRouter({
    _layout: () => (
      <ThemeProvider system="jewelry">
        <Stack />
      </ThemeProvider>
    ),
    index: () => <CheckoutView ctx={ctx} onCancel={() => {}} onSold={() => {}} />,
  });
async function lock() {
  setActor(null);
  await screen.unmount();
  setActor({ kind: 'owner' });
}

it('gives back the customer and the note for the same cart, not for another', async () => {
  setActor({ kind: 'owner' });
  newCart();
  await open();
  await fireEvent.changeText(screen.getByTestId('checkout-name'), 'منى');
  await lock();

  await open();
  expect(screen.getByTestId('draft-notice')).toBeOnTheScreen();
  expect(screen.getByTestId('checkout-name')).toHaveDisplayValue('منى');
  await lock();

  // The cart was emptied and another customer's sale begun.
  newCart();
  await open();
  expect(screen.queryByTestId('draft-notice')).toBeNull();
  expect(screen.getByTestId('checkout-name')).toHaveDisplayValue('');
});
