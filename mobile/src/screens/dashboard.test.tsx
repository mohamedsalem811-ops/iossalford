import { fireEvent, screen } from '@testing-library/react-native';
import { ActionSheetIOS } from 'react-native';

import { addToCart, type CartLine } from '@/domain/cart';
import { checkout, type PaymentMethod } from '@/domain/checkout';
import { addExpense } from '@/domain/expenses';
import { displayName, getProduct, saveProduct } from '@/domain/products';
import { setRate } from '@/domain/settings';
import { makeCtx, type TestCtx } from '@/domain/testing/ctx';
import { readDashboard } from '@/features/dashboard/model';
import { openShift } from '@/domain/shifts';
import { OWNER } from '@/staff/model';
import { setActor } from '@/state/session';
import { renderScreen } from '@/testing/render';

import { DashboardScreen, type DashboardActions } from './dashboard';

jest.mock('expo-symbols', () => ({ SymbolView: () => null }));
jest.mock('expo-haptics', () => ({ selectionAsync: jest.fn(() => Promise.resolve()) }));
jest.mock('@expo/ui/swift-ui', () => ({ Host: () => null, Chart: () => null }));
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
let mockColumns = 1;
jest.mock('@/hooks/use-layout', () => ({
  ...jest.requireActual('@/hooks/use-layout'),
  useLayout: () => ({ dashboardColumns: mockColumns, split: mockColumns > 1 }),
}));

let ctx: TestCtx;
const actions = (): DashboardActions => ({
  onSystemMenu: jest.fn(),
  onEditRate: jest.fn(),
  onMonth: jest.fn(),
  onOpenSale: jest.fn(),
  onOpenAlert: jest.fn(),
  onOpenDebts: jest.fn(),
  onOpenBackup: jest.fn(),
  onOpenProducts: jest.fn(),
  onOpenDay: jest.fn(),
  onNewSale: jest.fn(),
  onNewReceipt: jest.fn(),
  onNewProduct: jest.fn(),
});
const noBackup = { lastCopied: null, firstBackup: null };

function sell(id: number, method: PaymentMethod, at: Date) {
  ctx.setNow(at);
  const p = getProduct(ctx, id)!;
  const cart = (addToCart([], p, displayName(ctx, p), 1) as { cart: CartLine[] }).cart;
  checkout(ctx, {
    cart,
    paymentMethod: method,
    customer: method === 'credit' ? { name: 'سارة' } : undefined,
  });
}

beforeEach(() => {
  mockColumns = 1;
  ctx = makeCtx('jewelry', new Date(2026, 10, 9, 10));
  setRate(ctx, 7_000);
  const ring = saveProduct(ctx, {
    name: 'خاتم',
    brand: 'Pandora',
    category: 'خواتم',
    price: 350_000,
    cost: 200_000,
    stock: 6,
  });
  const neck = saveProduct(ctx, {
    name: 'قلادة',
    brand: 'Swarovski',
    category: 'قلادات',
    price: 600_000,
    cost: 300_000,
    stock: 1,
  });
  sell(ring, 'cash', new Date(2026, 10, 9, 11));
  sell(neck, 'credit', new Date(2026, 10, 9, 12));
  sell(ring, 'card', new Date(2026, 10, 3, 12));
  addExpense(ctx, { description: 'إيجار', amount: 100_000, month: '2026-11' });
  ctx.setNow(new Date(2026, 10, 9, 18));
});
afterEach(() => ctx.close());

describe('the dashboard', () => {
  it("shows today, cash against credit, and the month's figures", async () => {
    await renderScreen(
      <DashboardScreen
        system="jewelry"
        data={readDashboard(ctx, '2026-11', noBackup)}
        actions={actions()}
      />,
    );
    expect(screen.getByText('الإثنين 9 نوفمبر 2026')).toBeOnTheScreen();
    expect(screen.getByTestId('today-total')).toHaveTextContent('950 د.ل');
    expect(screen.getByTestId('today-cash-credit')).toHaveTextContent(
      'مدفوع 350 د.ل • آجل 600 د.ل',
    );
    expect(screen.getByTestId('month-title')).toHaveTextContent('نوفمبر 2026');
    // ملخص الشهر: net sales of the 3 sales, the count line, the margin, net profit in dollars.
    expect(screen.getByTestId('tile-net-sales')).toHaveTextContent(/1,300 د\.ل/);
    expect(screen.getByTestId('tile-net-sales')).toHaveTextContent(/3 عملية • 3 قطعة/);
    expect(screen.getByTestId('tile-profit')).toHaveTextContent(/الهامش \d+٪/);
    expect(screen.getByTestId('tile-out')).toHaveTextContent(/مصاريف .* • مرتجعات/);
    expect(screen.getByTestId('month-summary')).toHaveTextContent(/صافي الربح/);
    // Nothing sold the month before: every dot says "better" for sales.
    expect(screen.getByTestId('trend-net-sales-better')).toBeOnTheScreen();
    // VoiceOver reads each tile as one item.
    expect(screen.getByLabelText(/^صافي الربح، .*د\.ل، \$/)).toBeOnTheScreen();
    // One breakdown card: by category first, the switch shows the others.
    expect(screen.getByTestId('by-category')).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('الماركة'));
    expect(screen.getByTestId('by-brand')).toHaveTextContent(/Swarovski/);
    await fireEvent.press(screen.getByText('الدفع'));
    expect(screen.getByTestId('by-payment')).toHaveTextContent(/آجل/);
    expect(screen.queryByTestId('by-brand')).toBeNull();
    expect(screen.getByTestId('latest-sales')).toHaveTextContent(/قلادة/);
    expect(screen.queryByTestId('empty-month')).toBeNull();
  });

  it('shows one empty card for a month without sales, and the stock still', async () => {
    await renderScreen(
      <DashboardScreen
        system="jewelry"
        data={readDashboard(ctx, '2026-10', noBackup)}
        actions={actions()}
      />,
    );
    expect(screen.getByTestId('empty-month')).toHaveTextContent(/لا مبيعات في أكتوبر 2026/);
    // The tiles stay (at zero, like the old app), with the chart and lists replaced by one card.
    expect(screen.getByTestId('tile-net-sales')).toHaveTextContent(/0 د\.ل/);
    expect(screen.queryByTestId('latest-sales')).toBeNull();
    expect(screen.getByTestId('stock-summary')).toBeOnTheScreen();
  });

  it('lists what needs attention: stock, debts and a backup reminder', async () => {
    const a = actions();
    await renderScreen(
      <DashboardScreen
        system="jewelry"
        data={readDashboard(ctx, '2026-11', {
          lastCopied: null,
          firstBackup: new Date(2026, 9, 1),
        })}
        actions={a}
      />,
    );
    // The necklace sold out; the debt is the credit sale.
    expect(screen.getByTestId('attention-stock')).toHaveTextContent(/نفد 1/);
    expect(screen.getByTestId('attention-debts')).toHaveTextContent(/600 د\.ل/);
    // The backup line comes first, with the days since a copy left the device.
    expect(screen.getByTestId('attention-backup')).toHaveTextContent(
      /لا نسخة خارج الجهاز منذ \d+ (أيام|يوماً)/,
    );
    await fireEvent.press(screen.getByTestId('attention-debts'));
    expect(a.onOpenDebts).toHaveBeenCalled();
    // Today's card opens the end-of-day summary.
    await fireEvent.press(screen.getByTestId('today-summary'));
    expect(a.onOpenDay).toHaveBeenCalled();
  });

  it('warns when the weekly check found a problem in the data file', async () => {
    ctx.db.run("INSERT OR REPLACE INTO settings (key, value) VALUES ('health_problem', 'x')");
    const a = actions();
    await renderScreen(
      <DashboardScreen
        system="jewelry"
        data={readDashboard(ctx, '2026-11', noBackup)}
        actions={a}
      />,
    );
    await fireEvent.press(screen.getByTestId('attention-data'));
    expect(a.onOpenBackup).toHaveBeenCalled();
  });

  it('reminds the owner to choose the emergency password until it is set (K review)', async () => {
    const a = { ...actions(), onOpenStaff: jest.fn() };
    const data = readDashboard(ctx, '2026-11', noBackup);
    const { rerender } = await renderScreen(
      <DashboardScreen
        system="jewelry"
        data={{ ...data, attention: { ...data.attention, noEmergency: true } }}
        actions={a}
      />,
    );
    expect(screen.getByTestId('attention-emergency')).toHaveTextContent(/كلمة سر الطوارئ/);
    await fireEvent.press(screen.getByTestId('attention-emergency'));
    expect(a.onOpenStaff).toHaveBeenCalled();
    await rerender(<DashboardScreen system="jewelry" data={data} actions={a} />);
    expect(screen.queryByTestId('attention-emergency')).toBeNull();
  });

  it('taps a day of the chart to see its total', async () => {
    await renderScreen(
      <DashboardScreen
        system="jewelry"
        data={readDashboard(ctx, '2026-11', noBackup)}
        actions={actions()}
      />,
    );
    expect(screen.getByTestId('daily-chart-value')).toHaveTextContent('1,300 د.ل');
    await fireEvent.press(screen.getByTestId('day-3'));
    expect(screen.getByTestId('daily-chart-label')).toHaveTextContent('3/11');
    expect(screen.getByTestId('daily-chart-value')).toHaveTextContent('350 د.ل');
    await fireEvent.press(screen.getByTestId('day-3'));
    expect(screen.getByTestId('daily-chart-value')).toHaveTextContent('1,300 د.ل');
  });

  it('moves between months, opens the rate editor and the system menu', async () => {
    const a = actions();
    const data = readDashboard(ctx, '2026-11', noBackup);
    await renderScreen(<DashboardScreen system="jewelry" data={data} actions={a} />);
    // The calendar chip lists the months; picking one shows it.
    const sheet = jest
      .spyOn(ActionSheetIOS, 'showActionSheetWithOptions')
      .mockImplementation((_o, pick) => pick(0));
    await fireEvent.press(screen.getByTestId('month-picker'));
    expect(a.onMonth).toHaveBeenCalledWith(data.months[0]);
    sheet.mockRestore();
    // The shortcuts at the top.
    await fireEvent.press(screen.getByTestId('quick-sale'));
    await fireEvent.press(screen.getByTestId('quick-receipt'));
    await fireEvent.press(screen.getByTestId('quick-product'));
    expect(a.onNewSale).toHaveBeenCalled();
    expect(a.onNewReceipt).toHaveBeenCalled();
    expect(a.onNewProduct).toHaveBeenCalled();
    expect(screen.getByText('قطعة جديدة')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('rate-row'));
    expect(a.onEditRate).toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId('dashboard-system'));
    expect(a.onSystemMenu).toHaveBeenCalled();
  });

  it('shows the scarves breakdown by size, with stock per size', async () => {
    const sc = makeCtx('scarves', new Date(2026, 10, 9, 10));
    const id = saveProduct(sc, {
      name: 'وشاح حرير',
      category: 'حرير',
      size: '90×90',
      price: 120_000,
      cost: 50_000,
      stock: 4,
    });
    const p = getProduct(sc, id)!;
    checkout(sc, {
      cart: (addToCart([], p, displayName(sc, p), 1) as { cart: CartLine[] }).cart,
      paymentMethod: 'cash',
    });
    await renderScreen(
      <DashboardScreen
        system="scarves"
        data={readDashboard(sc, '2026-11', noBackup)}
        actions={actions()}
      />,
      'scarves',
    );
    // Scarves: the third shortcut adds a design, and the tile counts scarves.
    expect(screen.getByText('تصميم جديد')).toBeOnTheScreen();
    expect(screen.getByTestId('tile-net-sales')).toHaveTextContent(/1 عملية • 1 وشاح/);
    await fireEvent.press(screen.getByText('المقاس'));
    expect(screen.getByTestId('by-size')).toHaveTextContent(/90×90/);
    expect(screen.getByTestId('by-size')).toHaveTextContent(/في المخزون 3/);
    sc.close();
  });
});

describe('the iPad’s home, on one screen (M3)', () => {
  const open = async (a = actions(), backup: Parameters<typeof readDashboard>[2] = noBackup) => {
    mockColumns = 3;
    setActor(OWNER);
    await renderScreen(
      <DashboardScreen system="jewelry" data={readDashboard(ctx, '2026-11', backup)} actions={a} />,
    );
    return a;
  };

  it('shows today, the month and the shift, with the profit hidden until asked for', async () => {
    const a = { ...(await open({ ...actions(), onOpenMonth: jest.fn(), onOpenShift: jest.fn() })) };
    expect(screen.getByTestId('today-total')).toHaveTextContent('950 د.ل');
    expect(screen.getByTestId('today-count')).toHaveTextContent('بيعتان • قطع: 2');
    expect(screen.getByTestId('today-cash')).toHaveTextContent('350');
    expect(screen.getByTestId('today-credit')).toHaveTextContent('600');
    expect(screen.getByTestId('home-net-sales')).toHaveTextContent(/1,300 د\.ل/);
    expect(screen.getByTestId('today-profit')).toHaveTextContent('••••');
    expect(screen.getByTestId('home-net-profit')).not.toHaveTextContent(/د\.ل/);
    expect(screen.getByLabelText('الربح الصافي، مخفي، بعد المصروفات')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('home-profit-toggle'));
    // 950 sold today at a cost of 500; 1,300 in the month at 700, less 100 of rent.
    expect(screen.getByTestId('today-profit')).toHaveTextContent('450');
    expect(screen.getByTestId('home-net-profit')).toHaveTextContent(/500 د\.ل/);
    // The chart and the lists are on the month's page.
    expect(screen.queryByTestId('latest-sales')).toBeNull();
    await fireEvent.press(screen.getByTestId('home-month'));
    expect(a.onOpenMonth).toHaveBeenCalled();
    expect(screen.getByTestId('home-shift')).toHaveTextContent(
      'لا وردية مفتوحةافتحها لعدّ نقد الدرج',
    );
    await fireEvent.press(screen.getByTestId('home-shift-open'));
    expect(a.onOpenShift).toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId('today-summary'));
    expect(a.onOpenDay).toHaveBeenCalled();
  });

  it('puts everything to do in one list, what can lose data first', async () => {
    const a = await open(
      { ...actions(), onOpenSetup: jest.fn() },
      { lastCopied: null, firstBackup: new Date(2026, 9, 1) },
    );
    const ids = screen
      .getAllByTestId(/^(attention|alert|order-reminder|repair-reminder|gift-reminder)-/)
      .map((x) => x.props.testID as string);
    expect(ids[0]).toBe('attention-backup');
    expect(ids).toEqual(expect.arrayContaining(['attention-debts', 'attention-stock']));
    expect(screen.getByTestId('home-todo-count')).toHaveTextContent(String(ids.length));
    await fireEvent.press(screen.getByTestId('attention-debts'));
    expect(a.onOpenDebts).toHaveBeenCalled();
  });

  it('shows the owner’s open shift with its drawer, and an employee’s by name', async () => {
    ctx.setNow(new Date(2026, 10, 9, 10, 5));
    openShift({ ...ctx, actor: { kind: 'employee', id: 'e1', name: 'هدى' } }, 100_000);
    const a = await open({ ...actions(), onOpenShifts: jest.fn() });
    expect(screen.getByTestId('home-shift')).toHaveTextContent(
      'وردية هدى مفتوحة منذ 10:05في الدرج 100 د.ل',
    );
    await fireEvent.press(screen.getByTestId('home-shift-open'));
    expect(a.onOpenShifts).toHaveBeenCalled();
    openShift(ctx, 50_000);
    expect(readDashboard(ctx, '2026-11', noBackup).shift).toMatchObject({
      mine: true,
      drawer: 50_000,
    });
  });

  it('keeps the other shortcuts behind +', async () => {
    const a = await open();
    await fireEvent.press(screen.getByTestId('quick-sale'));
    expect(a.onNewSale).toHaveBeenCalled();
    expect(screen.queryByTestId('quick-product')).toBeNull();
    await fireEvent.press(screen.getByTestId('quick-more'));
    await fireEvent.press(screen.getByTestId('quick-product'));
    expect(a.onNewProduct).toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId('quick-more'));
    await fireEvent.press(screen.getByTestId('quick-receipt'));
    expect(a.onNewReceipt).toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId('dashboard-system'));
    expect(a.onSystemMenu).toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId('rate-row'));
    expect(a.onEditRate).toHaveBeenCalled();
  });
});
