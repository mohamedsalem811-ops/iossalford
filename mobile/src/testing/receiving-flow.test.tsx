/**
 * Receiving stock, scanning and labels (M4) on the real screens and a real (in-memory) database:
 * a delivery scanned and typed, a factory barcode linked, the labels of what came, a sale by scan.
 */
import { fireEvent, renderRouter, screen, act, waitFor } from 'expo-router/testing-library';
import { Alert } from 'react-native';

import RootLayout from '@/app/_layout';
import SystemLayout from '@/app/[system]/_layout';
import TabsLayout from '@/app/[system]/(tabs)/_layout';
import ProductsLayout from '@/app/[system]/(tabs)/products/_layout';
import LabelsRoute from '@/app/[system]/(tabs)/products/labels';
import ReceiveRoute from '@/app/[system]/(tabs)/products/receive';
import SaleLayout from '@/app/[system]/(tabs)/sale/_layout';
import SaleRoute from '@/app/[system]/(tabs)/sale/index';
import ProductRoute from '@/app/[system]/product/[id]';
import { pieceByCode } from '@/domain/barcodes';
import type { Ctx } from '@/domain/context';
import { getProduct, saveProduct } from '@/domain/products';
import { runScan } from '@/lib/scanner';
import { OWNER } from '@/staff/model';
import { getCart, putCart } from '@/state/cart';
import { setActor } from '@/state/session';
import { keepDelivery } from '@/state/receiving';
import { EMPTY_DELIVERY } from '@/features/receiving/model';
import { routeStubs } from '@/testing/route-stubs';
jest.mock('expo-haptics', () => ({
  selectionAsync: jest.fn(() => Promise.resolve()),
  impactAsync: jest.fn(() => Promise.resolve()),
  notificationAsync: jest.fn(() => Promise.resolve()),
  ImpactFeedbackStyle: { Light: 'light' },
  NotificationFeedbackType: { Success: 'success', Error: 'error' },
}));
jest.mock('expo-symbols', () => ({ SymbolView: () => null }));
jest.mock('react-native-webview', () => ({ WebView: () => null }));
const mockPrintToFile = jest.fn((_o: unknown) => Promise.resolve({ uri: 'file:///labels.pdf' }));
jest.mock('expo-print', () => ({
  printToFileAsync: (o: unknown) => mockPrintToFile(o),
  printAsync: jest.fn(() => Promise.resolve()),
}));
jest.mock('expo-sharing', () => ({ shareAsync: jest.fn() }));
jest.mock('expo-router/native-tabs', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- jest.mock factories cannot use imports
  const { Slot } = require('expo-router');
  const Trigger = Object.assign(() => null, {
    Label: () => null,
    Icon: () => null,
    Badge: () => null,
  });
  const BottomAccessory = Object.assign(() => null, { usePlacement: () => 'regular' });
  return { NativeTabs: Object.assign(() => <Slot />, { Trigger, BottomAccessory }) };
});
// The native segmented control is replaced by plain buttons so the test can switch it.
jest.mock('@expo/ui/community/segmented-control', () => ({
  __esModule: true,
  default: ({
    values,
    onChange,
  }: {
    values: string[];
    onChange: (e: { nativeEvent: { selectedSegmentIndex: number; value: string } }) => void;
  }) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- jest.mock factories cannot use imports
    const { Pressable, Text: RNText, View } = require('react-native');
    return (
      <View>
        {values.map((v, i) => (
          <Pressable
            key={v}
            accessibilityRole="button"
            onPress={() => onChange({ nativeEvent: { selectedSegmentIndex: i, value: v } })}>
            <RNText>{v}</RNText>
          </Pressable>
        ))}
      </View>
    );
  },
}));
jest.mock('@/hooks/use-layout', () => ({
  ...jest.requireActual('@/hooks/use-layout'),
  useLayout: () => ({ split: true, cartBeside: true, layoutClass: 'wide' }),
}));
jest.mock('@/state/lock', () => ({
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- jest.mock factories cannot use imports
  openOutside: (url: string) => require('react-native').Linking.openURL(url),
  LockProvider: ({ children }: { children: React.ReactNode }) => children,
  useLock: () => ({ unlocked: 'jewelry', unlock: () => {}, lock: () => {}, active: true }),
}));
jest.mock('@/db/manager', () => {
  /* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories cannot use imports */
  const { openMemoryDb } = require('@/db/testing/node-db');
  const { migrate } = require('@/db/migrate');
  /* eslint-enable @typescript-eslint/no-require-imports */
  const dbs = new Map();
  const open = (system: string) => {
    if (!dbs.has(system)) {
      const db = openMemoryDb();
      migrate(db);
      dbs.set(system, db);
    }
    return { status: 'ok', db: dbs.get(system) };
  };
  return { openSystemDb: open, setAsideUnreadable: jest.fn() };
});

jest.mock('expo-camera', () => ({
  CameraView: () => null,
  useCameraPermissions: () => [{ granted: true, canAskAgain: true }, jest.fn()],
}));
jest.mock('@/receipts/fonts', () => ({
  cardFontCss: () => Promise.resolve(''),
  logoFontCss: () => Promise.resolve(''),
}));

// Whole pages in one test: slower when every suite runs at once.
jest.setTimeout(30_000);

let ctx: Ctx;
let ring: number;
let chain: number;
const FACTORY = '5700302834512';
const tap = async (id: string) => fireEvent.press(await screen.findByTestId(id));
const type = async (id: string, text: string) =>
  fireEvent.changeText(await screen.findByTestId(id), text);
/** A scan; a moment passes before the hands are back on the keys. */
const scan = async (code: string, lasted = 60) => {
  await act(async () => runScan({ code, lasted }));
  await act(async () => jest.advanceTimersByTime(300));
};
const routes = {
  ...routeStubs,
  _layout: RootLayout,
  index: () => null,
  '[system]/_layout': SystemLayout,
  '[system]/(tabs)/_layout': TabsLayout,
  '[system]/(tabs)/index': () => null,
  '[system]/(tabs)/products/_layout': ProductsLayout,
  '[system]/(tabs)/products/index': () => null,
  '[system]/(tabs)/products/receive': ReceiveRoute,
  '[system]/(tabs)/products/labels': LabelsRoute,
  '[system]/(tabs)/sale/_layout': SaleLayout,
  '[system]/(tabs)/sale/index': SaleRoute,
  '[system]/product/[id]': ProductRoute,
};
const open = (initialUrl: string) => renderRouter(routes, { initialUrl });

beforeEach(() => {
  ctx = {
    db: jest.requireMock('@/db/manager').openSystemDb('jewelry').db,
    system: 'jewelry',
    now: () => new Date(),
    actor: OWNER,
  };
  for (const t of ['delivery_lines', 'deliveries', 'products']) ctx.db.run(`DELETE FROM ${t}`);
  ring = saveProduct(ctx, {
    name: 'خاتم زركون',
    category: 'خواتم',
    price: 600_000,
    cost: 320_000,
    stock: 3,
  });
  chain = saveProduct(ctx, {
    name: 'سلسلة ذهب',
    category: 'قلادات',
    price: 500_000,
    cost: 280_000,
    stock: 1,
  });
  putCart('jewelry', []);
  keepDelivery('jewelry', EMPTY_DELIVERY);
  mockPrintToFile.mockClear();
});

it('receives a delivery: scanned, linked, typed, then saved at once with its labels', async () => {
  await open('/jewelry/products/receive');
  await scan(getProduct(ctx, ring)!.sku);
  await scan(getProduct(ctx, ring)!.sku);
  expect(screen.getByTestId(`receive-count-${ring}`)).toHaveProp('value', '2');
  expect(screen.getByTestId(`receive-stock-${ring}`)).toHaveTextContent(/المخزون 3 ← 5/);
  await type(`receive-cost-${ring}`, '340');
  expect(screen.getByText('كانت 320')).toBeOnTheScreen();

  // A person takes a moment between typing and the next scan.
  await act(async () => jest.advanceTimersByTime(300));
  // A factory's barcode nobody linked yet: to a piece found by name, once.
  await scan(FACTORY);
  expect(screen.getByTestId('receive-unknown')).toHaveTextContent(new RegExp(FACTORY));
  await tap('receive-link');
  await type('piece-search', 'سلسله');
  await tap(`piece-found-${chain}`);
  expect(screen.queryByTestId('receive-unknown')).toBeNull();
  expect(pieceByCode(ctx, FACTORY)?.id).toBe(chain);
  await scan(FACTORY);
  await type(`receive-count-${chain}`, '6');
  await type('receive-supplier', 'شركة النور');
  expect(screen.getByTestId('receive-total')).toHaveTextContent('2,360 د.ل');

  await tap('receive-save');
  expect(await screen.findByTestId('receive-done')).toBeOnTheScreen();
  expect(getProduct(ctx, ring)).toMatchObject({ stock: 5, cost: 340_000 });
  expect(getProduct(ctx, chain)).toMatchObject({ stock: 7, cost: 280_000 });
  await tap('receive-labels');
  expect(await screen.findByTestId('label-total')).toHaveTextContent('8');
  expect(screen.getByTestId(`label-count-${chain}`)).toHaveProp('value', '6');
  await tap(`label-count-${chain}-minus`);
  await tap('label-print');
  await waitFor(() => expect(mockPrintToFile).toHaveBeenCalledTimes(1));
  const doc = mockPrintToFile.mock.calls[0][0] as { html: string; width: number };
  expect(doc.width).toBe(595);
  expect(doc.html.split('class="l"')).toHaveLength(1 + 7);
});

it('takes back what a scan typed into the cost in use', async () => {
  await open('/jewelry/products/receive');
  await scan(getProduct(ctx, ring)!.sku);
  await type(`receive-cost-${ring}`, '3205700302834512');
  await scan(FACTORY, 100);
  expect(screen.getByTestId(`receive-cost-${ring}`)).toHaveProp('value', '320');
});

it('adds a new piece from its form, with the barcode it was scanned for and no stock yet', async () => {
  await open('/jewelry/products/receive');
  await scan(FACTORY);
  await tap('receive-link-new');
  await type('product-name', 'خاتم جديد');
  await type('product-price', '500');
  await type('product-cost', '200');
  expect(screen.queryByTestId('product-stock')).toBeNull();
  await tap('product-save');
  const p = pieceByCode(ctx, FACTORY)!;
  expect(p).toMatchObject({ name: 'خاتم جديد', stock: 0 });
  await tap('receive-save');
  await screen.findByTestId('receive-done');
  expect(getProduct(ctx, p.id)).toMatchObject({ stock: 1, cost: 200_000 });
});

it('keeps the delivery when the page is left, and shows employees nothing of it', async () => {
  await open('/jewelry/products/receive');
  await scan(getProduct(ctx, ring)!.sku);
  await screen.unmount();
  await open('/jewelry/products/receive');
  expect(screen.getByTestId(`receive-row-${ring}`)).toBeOnTheScreen();
  await tap(`receive-remove-${ring}`);
  expect(screen.queryByTestId(`receive-row-${ring}`)).toBeNull();
  expect(screen.getByTestId('receive-save')).toBeDisabled();
  await screen.unmount();
  setActor({ kind: 'employee', id: 'e1', name: 'سارة' });
  await open('/jewelry/products/receive');
  expect(screen.queryByTestId('receive-save')).toBeNull();
});

it('adds a piece scanned during checkout, and keeps its code out of the note being written', async () => {
  await open('/jewelry/sale');
  await scan(getProduct(ctx, ring)!.sku);
  await tap('cart-checkout');
  await tap('checkout-more');
  await type('checkout-note', 'هدية');
  await act(async () => jest.advanceTimersByTime(300));
  await type('checkout-note', 'هديةNCK-0001');
  await scan(getProduct(ctx, chain)!.sku);
  // As a tapped piece does, it shows the cart again; the checkout is kept.
  await tap('cart-checkout');
  await tap('checkout-more');
  expect(await screen.findByTestId('checkout-note')).toHaveProp('value', 'هدية');
  expect(getCart('jewelry')).toHaveLength(2);
});

it('sells by scan, and says when a barcode is nobody’s', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  await open('/jewelry/sale');
  await scan(getProduct(ctx, ring)!.sku);
  await scan(getProduct(ctx, ring)!.sku);
  expect(getCart('jewelry')).toEqual([
    expect.objectContaining({ productId: ring, quantity: 2, unitPrice: 600_000 }),
  ]);
  await scan('999999');
  expect(alert).toHaveBeenCalledWith('باركود غير معروف', expect.any(String), expect.anything());
  expect(getCart('jewelry')).toHaveLength(1);
});
