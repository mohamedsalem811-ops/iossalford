/**
 * Customers and debts on the real route files and a real (in-memory) database: the debts total, a
 * customer's statement, a payment (and deleting it), the delete rules, adding a customer and a
 * phone number that belongs to someone else.
 */
import { OWNER } from '@/staff/model';
import { router } from 'expo-router';
import { fireEvent, renderRouter, screen, act } from 'expo-router/testing-library';
import { Alert } from 'react-native';

import RootLayout from '@/app/_layout';
import SystemLayout from '@/app/[system]/_layout';
import TabsLayout from '@/app/[system]/(tabs)/_layout';
import ManagementLayout from '@/app/[system]/(tabs)/more/_layout';
import CustomerRoute from '@/app/[system]/(tabs)/more/customer/[id]';
import CustomerFormRoute from '@/app/[system]/customer-form/[id]';
import CustomersStack from '@/app/[system]/(tabs)/customers/_layout';
import CustomersTab from '@/app/[system]/(tabs)/customers/index';
import CustomerInTab from '@/app/[system]/(tabs)/customers/[id]';
import SaleInTab from '@/app/[system]/(tabs)/customers/sale/[id]';
import CustomersRoute from '@/app/[system]/(tabs)/more/customers';
import DebtsRoute from '@/app/[system]/(tabs)/more/debts';
import PaymentRoute from '@/app/[system]/payment/[id]';
import { addToCart, type CartLine } from '@/domain/cart';
import { checkout } from '@/domain/checkout';
import type { Ctx } from '@/domain/context';
import { listCustomers } from '@/domain/customers';
import { balance, payments, recordPayment } from '@/domain/debts';
import { takeOrder } from '@/domain/orders';
import { getPolicies } from '@/domain/policies';
import { addReturn, getSale, listSales } from '@/domain/sales';
import { getProduct, saveProduct } from '@/domain/products';
import { notifyDataChanged } from '@/state/data-events';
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
  useLayout: () => ({ split: false, cartBeside: false }),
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

const ctx = (): Ctx => ({
  db: jest.requireMock('@/db/manager').openSystemDb('jewelry').db,
  system: 'jewelry',
  now: () => new Date(),
  actor: OWNER,
});

const routes = {
  ...routeStubs,
  _layout: RootLayout,
  index: () => null,
  '[system]/_layout': SystemLayout,
  '[system]/(tabs)/_layout': TabsLayout,
  '[system]/(tabs)/more/_layout': ManagementLayout,
  '[system]/(tabs)/index': () => null,
  '[system]/(tabs)/customers/_layout': CustomersStack,
  '[system]/(tabs)/customers/index': CustomersTab,
  '[system]/(tabs)/customers/[id]': CustomerInTab,
  '[system]/(tabs)/customers/sale/[id]': SaleInTab,
  '[system]/(tabs)/more/customers': CustomersRoute,
  '[system]/(tabs)/more/customer/[id]': CustomerRoute,
  '[system]/customer-form/[id]': CustomerFormRoute,
  '[system]/(tabs)/more/debts': DebtsRoute,
  '[system]/payment/[id]': PaymentRoute,
};

async function answer(alert: jest.SpyInstance, text: string) {
  const buttons = alert.mock.lastCall![2] as { text: string; onPress?: () => void }[];
  await act(async () => buttons.find((b) => b.text === text)!.onPress!());
}

let sara = 0;
beforeAll(() => {
  const ring = saveProduct(ctx(), { name: 'Ring', category: 'خواتم', price: 350_000, stock: 5 });
  const r = addToCart([], getProduct(ctx(), ring)!, 'Ring', 1);
  checkout(ctx(), {
    cart: (r as { cart: CartLine[] }).cart,
    paymentMethod: 'credit',
    customer: { name: 'سارة', phone: '0912345678' },
  });
  sara = listCustomers(ctx())[0].id;
});
afterEach(() => jest.restoreAllMocks());

it('shows the debts total, the statement, and takes a payment', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  const app = await renderRouter(routes, { initialUrl: '/jewelry/more/debts' });
  expect(await screen.findByTestId('debts-total')).toHaveTextContent('350 د.ل');
  await fireEvent.press(screen.getByTestId('customer-سارة'));
  expect(app.getPathname()).toBe(`/jewelry/more/customer/${sara}`);
  expect(await screen.findByTestId('customer-balance')).toHaveTextContent('عليه 350 د.ل');
  expect(screen.getByText('بيع آجل رقم 1')).toBeOnTheScreen();

  await fireEvent.press(screen.getByTestId('customer-pay'));
  // Starts at the whole balance; more than owed is refused.
  expect(await screen.findByDisplayValue('350')).toBeOnTheScreen();
  await fireEvent.changeText(screen.getByTestId('payment-amount'), '400');
  await fireEvent.press(screen.getByTestId('payment-save'));
  expect(alert).toHaveBeenLastCalledWith(
    'لم يتم الحفظ',
    'المبلغ أكبر من المستحق على الزبون (350 د.ل)',
  );
  await fireEvent.changeText(screen.getByTestId('payment-amount'), '100');
  await fireEvent.press(screen.getByTestId('payment-save'));
  expect(balance(ctx(), sara)).toBe(250_000);
  expect(await screen.findByTestId('customer-balance')).toHaveTextContent('عليه 250 د.ل');
  expect(screen.getByText('الرصيد 250 د.ل')).toBeOnTheScreen();

  // Deleting a customer with a debt is refused with the reason.
  await fireEvent.press(screen.getByTestId('customer-delete'));
  await answer(alert, 'حذف');
  expect(alert).toHaveBeenLastCalledWith('لم يتم الحفظ', 'لا يمكن حذف «سارة»: عليه 250 د.ل', [
    { text: 'حسناً' },
  ]);

  // A payment recorded by mistake can be deleted; the money is owed again.
  const [p] = payments(ctx(), sara);
  await fireEvent.press(screen.getByTestId(`payment-${p.id}`));
  await answer(alert, 'حذف');
  expect(balance(ctx(), sara)).toBe(350_000);
});

it('adds a customer, and refuses a phone number that belongs to another customer', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  await renderRouter(routes, { initialUrl: '/jewelry/customer-form/new' });
  await fireEvent.changeText(await screen.findByTestId('customer-name'), 'هند');
  await fireEvent.changeText(screen.getByTestId('customer-phone'), '+218 91 234 5678');
  await fireEvent.press(screen.getByTestId('customer-save'));
  expect(alert).toHaveBeenLastCalledWith('لم يتم الحفظ', 'رقم الهاتف مسجل مسبقاً للزبون «سارة»', [
    { text: 'حسناً' },
  ]);
  await fireEvent.changeText(screen.getByTestId('customer-phone'), '0923456789');
  await fireEvent.press(screen.getByTestId('customer-save'));
  expect(listCustomers(ctx()).map((c) => c.name)).toEqual(['سارة', 'هند']);
});

it('finds customers by name or phone, with what they owe', async () => {
  await renderRouter(routes, { initialUrl: '/jewelry/more/customers' });
  expect(await screen.findByText('2 زبون')).toBeOnTheScreen();
  expect(screen.getByText('عليه 350 د.ل')).toBeOnTheScreen();
});

it('opens a customer and their sale inside the customers tab, and comes back to the list', async () => {
  const app = await renderRouter(routes, { initialUrl: '/jewelry/customers' });
  expect(await screen.findByText('2 زبون')).toBeOnTheScreen();
  await fireEvent.press(screen.getByTestId('customer-سارة'));
  expect(app.getPathname()).toBe(`/jewelry/customers/${sara}`);
  const [sale] = listSales(ctx(), { customerId: sara });
  await fireEvent.press(await screen.findByTestId(`customer-sale-${sale!.id}`));
  expect(app.getPathname()).toBe(`/jewelry/customers/sale/${sale!.id}`);
  await act(async () => router.back());
  await act(async () => router.back());
  expect(app.getPathname()).toBe('/jewelry/customers');
});

it('pays back a customer the shop owes, in cash, from the customer’s page', async () => {
  // Huda paid a credit sale in full and returned the piece: the shop owes her 350 (audit F-4).
  const ring = saveProduct(ctx(), { name: 'Ring 2', category: 'خواتم', price: 350_000, stock: 2 });
  const r = addToCart([], getProduct(ctx(), ring)!, 'Ring 2', 1);
  const sale = checkout(ctx(), {
    cart: (r as { cart: CartLine[] }).cart,
    paymentMethod: 'credit',
    customer: { name: 'هدى', phone: '0927777777' },
  });
  const huda = listCustomers(ctx()).find((c) => c.name === 'هدى')!.id;
  recordPayment(ctx(), { customerId: huda, amount: 350_000, method: 'cash' });
  addReturn(ctx(), {
    photo: 'p.jpg',
    answers: Object.fromEntries(getPolicies(ctx()).returnConditions.map((c) => [c, true])),
    saleLineId: getSale(ctx(), sale.saleId)!.lines[0].id,
    quantity: 1,
  });
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  await renderRouter(routes, { initialUrl: `/jewelry/more/customer/${huda}` });
  expect(await screen.findByTestId('customer-balance')).toHaveTextContent('له رصيد 350 د.ل');
  expect(screen.queryByTestId('customer-pay')).not.toBeOnTheScreen();
  await fireEvent.press(screen.getByTestId('customer-payout'));
  expect(await screen.findByDisplayValue('350')).toBeOnTheScreen();
  await fireEvent.changeText(screen.getByTestId('payment-amount'), '400');
  await fireEvent.press(screen.getByTestId('payment-save'));
  expect(alert).toHaveBeenLastCalledWith('لم يتم الحفظ', 'المبلغ أكبر من رصيد الزبون (350 د.ل)');
  await fireEvent.changeText(screen.getByTestId('payment-amount'), '350');
  await fireEvent.press(screen.getByTestId('payment-save'));
  expect(balance(ctx(), huda)).toBe(0);
  expect(await screen.findByTestId('customer-balance')).toHaveTextContent('لا ديون');
  expect(screen.getByText('رد من رصيده')).toBeOnTheScreen();
});

// The tests are built with the React Compiler, like the app (babel.config.js). Run 65 on the
// simulator: a wanted piece was saved, but «قطع يطلبها» still said (0) until the page was opened
// again, because the compiler kept the list read while drawing.
it('shows at once what was just saved on the customer’s page', async () => {
  jest.spyOn(Alert, 'prompt').mockImplementation((_title, _message, buttons) => {
    const save = (buttons as { text: string; onPress?: (text?: string) => void }[]).find(
      (b) => b.text === 'حفظ',
    )!;
    save.onPress!('سوار ذهب');
  });
  await renderRouter(routes, { initialUrl: `/jewelry/more/customer/${sara}` });
  expect(await screen.findByText('قطع يطلبها (0)')).toBeOnTheScreen();
  await fireEvent.press(screen.getByTestId('wanted-add'));
  expect(await screen.findByText('سوار ذهب')).toBeOnTheScreen();
  expect(screen.getByText('قطع يطلبها (1)')).toBeOnTheScreen();

  // A deposit taken on the order form shows on her page as soon as the data changes.
  expect(screen.getByText('الطلبات بعربون (0)')).toBeOnTheScreen();
  await act(async () => {
    takeOrder(ctx(), {
      kind: 'order',
      customer: { name: 'سارة', phone: '0912345678' },
      description: 'خاتم ألماس',
      unitPrice: 900_000,
      deposit: { amount: 450_000, method: 'cash' },
    });
    notifyDataChanged();
  });
  expect(await screen.findByText('الطلبات بعربون (1)')).toBeOnTheScreen();
});
