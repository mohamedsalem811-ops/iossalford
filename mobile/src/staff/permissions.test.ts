/**
 * The permission matrix (phase S2): every action that changes data, done by the owner, by an
 * employee and by nobody signed in. A refused action throws before writing anything, so the
 * whole database is compared before and after. A second test reads the source and fails when a
 * new action that changes data has no check, or is missing from this matrix.
 */
import { checkout } from '@/domain/checkout';
import { closeQuarter, deleteClosing } from '@/domain/closing';
import { PermissionError, type Ctx } from '@/domain/context';
import { saveCustomer, setVip } from '@/domain/customers';
import {
  deleteCustomer,
  deletePayment,
  deletePayout,
  recordPayment,
  recordPayout,
} from '@/domain/debts';
import { addExpense, deleteExpense } from '@/domain/expenses';
import { addBrand, deleteBrand, renameBrand, setBrandImage } from '@/domain/brands';
import { exportBackup, restoreBackup } from '@/domain/backup';
import {
  adjustStock,
  deleteProduct,
  getProduct,
  restoreProduct,
  saveProduct,
} from '@/domain/products';
import { deleteReceipt, issueReceipt, updateReceipt } from '@/domain/receipts';
import { exchange } from '@/domain/exchange';
import { addCashMove, chargeShortage, closeShift, openShift } from '@/domain/shifts';
import { setPolicies } from '@/domain/policies';
import { adjustPoints, setLoyalty } from '@/domain/loyalty';
import { setRewards } from '@/domain/rewards';
import { setBirthday } from '@/domain/birthday';
import { setContact } from '@/domain/contact';
import { dismissSetup, restoreSetup } from '@/domain/setup';
import { addWanted, deleteWanted, mergeCustomers, setWantedDone } from '@/domain/customer-care';
import { acknowledgeAlert } from '@/domain/alerts';
import { applyCount, cancelCount, countPiece, startCount, submitCount } from '@/domain/stock-count';
import { chargeReturn, payEmployee, recordRepayment, waiveCharge } from '@/domain/staff-ledger';
import { creditBonuses, setGoals, setProductBonus } from '@/domain/staff-goals';
import {
  addOrderPayment,
  cancelOrder,
  markArrived,
  markPurchased,
  setDepositRules,
  setEta,
  takeOrder,
} from '@/domain/orders';
import { recordMessage } from '@/domain/messages';
import {
  cancelRepair,
  deliverRepair,
  moveRepair,
  setRepairCost,
  setRepairDate,
  setRepairLinePrice,
  setRepairRules,
  takeRepair,
} from '@/domain/repairs';
import { linkBarcode, unlinkBarcode } from '@/domain/barcodes';
import { receiveDelivery } from '@/domain/deliveries';
import { removeRepairService, saveRepairService } from '@/domain/repair-services';
import {
  addOriginalInvoice,
  openOriginalInvoice,
  removeOriginalInvoice,
  setInvoiceProducts,
} from '@/domain/original-invoices';
import {
  cancelOffer,
  deleteGift,
  giveOffers,
  markGiftDone,
  saveGift,
  setMarketing,
  setReferrer,
} from '@/domain/marketing';
import { addReturn, addReturnWithoutSale, deleteReturn, deleteSale, getSale } from '@/domain/sales';
import { deleteScarfDesign, saveScarfDesign } from '@/domain/scarves';
import { deleteSet, saveSet } from '@/domain/sets';
import { recordCodeChange, recordFaceIdChoice, setRate } from '@/domain/settings';
import { setProductPrice } from '@/domain/slow-stock';
import { setNotifyRules } from '@/domain/notify';
import { addToCart, type CartLine } from '@/domain/cart';
import { CREDIT_OK, EMPLOYEE, makeCtx, passing, type TestCtx } from '@/domain/testing/ctx';
import { actorKey, actorName, OWNER } from './model';
import { ALL_PERMISSIONS, can, EMPLOYEE_MAY, PERMISSIONS, type Permission } from './permissions';
import { scanActions } from './testing/scan-actions';
import { screenFilesCalling } from './testing/screen-calls';

/** What the owner made before each action: one of everything an action can work on. */
type Seed = {
  /** Marketing (I4): two gift reminders and a "we miss you" offer. */
  giftDone: number;
  giftGone: number;
  offerId: number;
  /** A count in progress, with one piece counted. */
  openCount: number;
  /** A count sent to the owner. */
  sentCount: number;
  shortShift: number;
  charged: number;
  ring: number;
  chain: number;
  customer: number;
  /** The same name with another phone, to merge. */
  twin: number;
  /** A piece the customer asked for. */
  wanted: number;
  sale: number;
  plainSale: number;
  owedTo: number;
  payout: number;
  saleLine: number;
  receipt: number;
  /** A receipt the employee issued (an employee edits only their own). */
  herReceipt: number;
  payment: number;
  ret: number;
  expense: number;
  closing: number;
  set: number;
  brand: number;
  archived: number;
  /** A deposit order waiting to be bought, and one bought from the supplier. */
  waitingOrder: number;
  purchasedOrder: number;
  /** A repair just taken in, and one ready to collect (J3). */
  repair: number;
  readyRepair: number;
  /** The owner's services (rule D): one priced, one «السعر يحدده المالك», and its repair line. */
  service: number;
  ownerPriced: number;
  unpricedLine: number;
  /** An original invoice linked to the ring (jewelry). */
  invoice: number;
};

function cartOf(ctx: Ctx, id: number, qty = 1): CartLine[] {
  const p = getProduct(ctx, id)!;
  const r = addToCart([], p, p.name, qty);
  if ('problem' in r) throw new Error('cart');
  return r.cart;
}

function seed(ctx: TestCtx): Seed {
  ctx.setActor(OWNER);
  const ring = saveProduct(ctx, {
    name: 'خاتم',
    brand: 'لازوردي',
    category: 'خواتم',
    price: 100_000,
    cost: 40_000,
    stock: 10,
  });
  const chain = saveProduct(ctx, { name: 'سلسلة', category: 'سلاسل', price: 50_000, stock: 5 });
  const archived = saveProduct(ctx, { name: 'قديم', category: 'خواتم', price: 1_000, stock: 1 });
  const customer = saveCustomer(ctx, { name: 'منى', phone: '0912345678' });
  const sold = checkout(ctx, {
    cart: cartOf(ctx, ring, 2),
    paymentMethod: 'credit',
    customer: { name: 'منى', phone: '0912345678' },
  });
  // A second sale, so one archived piece has a sale and is kept when deleted. It has no
  // returns, so it can be deleted.
  const plainSale = checkout(ctx, { cart: cartOf(ctx, archived), paymentMethod: 'cash' }).saleId;
  deleteProduct(ctx, archived);
  const saleLine = getSale(ctx, sold.saleId)!.lines[0].id;
  const ret = addReturn(ctx, { ...passing(ctx), saleLineId: saleLine, quantity: 1 });
  // A second return, already on an employee's account (for waiving).
  const other = checkout(ctx, { cart: cartOf(ctx, chain), paymentMethod: 'cash' });
  const charged = addReturn(ctx, {
    ...passing(ctx),
    saleLineId: getSale(ctx, other.saleId)!.lines[0].id,
    quantity: 1,
  });
  chargeReturn(ctx, charged, { key: 'emp-e1', name: 'سارة' });
  const payment = recordPayment(ctx, { customerId: customer, amount: 10_000, method: 'cash' });
  // A customer the shop owes (paid a credit sale in full, then returned it), with one payout.
  const owedTo = saveCustomer(ctx, { name: 'نور', phone: '0923333333' });
  const paidSale = checkout(ctx, {
    cart: cartOf(ctx, chain),
    paymentMethod: 'credit',
    customer: { name: 'نور', phone: '0923333333' },
  });
  recordPayment(ctx, { customerId: owedTo, amount: 50_000, method: 'cash' });
  addReturn(ctx, {
    ...passing(ctx),
    saleLineId: getSale(ctx, paidSale.saleId)!.lines[0].id,
    quantity: 1,
  });
  const payout = recordPayout(ctx, { customerId: owedTo, amount: 10_000, method: 'cash' });
  const expense = addExpense(ctx, { description: 'إيجار', amount: 5_000 });
  const closing = closeQuarter(ctx, { year: 2026, quarter: 3 }).id;
  const set = saveSet(ctx, {
    name: 'طقم',
    discount: 1_000,
    items: [
      { productId: ring, quantity: 1 },
      { productId: chain, quantity: 1 },
    ],
  });
  const brand = addBrand(ctx, 'تيفاني');
  // Her receipt (a receipt by hand is the owner's, so it is marked as hers).
  const herReceipt = issueReceipt(ctx, { items: [{ name: 'قطعة', quantity: 1, price: 5 }] }).id;
  ctx.db.run('UPDATE receipts SET issued_by = ?, issued_by_name = ? WHERE id = ?', [
    actorKey(EMPLOYEE),
    actorName(EMPLOYEE),
    herReceipt,
  ]);
  ctx.setActor(EMPLOYEE);
  // Her shift, closed 5 د.ل short (for charging the shortage).
  addCashMove(ctx, 'in', 5_000, 'فكة');
  const shortShift = closeShift(ctx, 0).shiftId;
  ctx.setActor(OWNER);
  openShift(ctx, 10_000);
  const sentCount = startCount(ctx);
  countPiece(ctx, sentCount, ring, 9);
  submitCount(ctx, sentCount);
  const openCount = startCount(ctx);
  countPiece(ctx, openCount, ring, 10);
  const twin = saveCustomer(ctx, { name: 'منى', phone: '0919999999' });
  const wanted = addWanted(ctx, customer, 'خاتم فضة');
  const order = (description: string) =>
    takeOrder(ctx, {
      kind: 'order',
      customer: { name: 'منى', phone: '0912345678' },
      description,
      unitPrice: 200_000,
      deposit: { amount: 100_000, method: 'cash' },
    }).orderId;
  const giftDone = saveGift(ctx, customer, null, { forWhom: 'أمها', month: 3, day: 21 });
  const giftGone = saveGift(ctx, customer, null, { forWhom: 'أختها', month: 5, day: 2 });
  const [offer] = giveOffers(ctx, [customer]);
  // Bring a friend (I4) needs the owner's rule, and loyalty points on.
  setLoyalty(ctx, { enabled: true });
  setMarketing(ctx, { friendEnabled: true });
  const waitingOrder = order('سوار تيفاني');
  const purchasedOrder = order('قلادة باندورا');
  markPurchased(ctx, purchasedOrder, { cost: 90_000, eta: '2026-12-01' });
  const repairOf = () =>
    takeRepair(ctx, {
      customer: { name: 'منى', phone: '0912345678' },
      description: 'خاتم ذهب',
      work: 'resize',
      price: 30_000,
      readyBy: '2026-12-01',
      deposit: { amount: 10_000, method: 'cash' },
    }).repairId;
  const repair = repairOf();
  const readyRepair = repairOf();
  moveRepair(ctx, readyRepair, 'ready');
  const service = saveRepairService(ctx, { name: 'تلميع', price: 20_000 });
  const ownerPriced = saveRepairService(ctx, { name: 'تصميم', price: null });
  const pricedLater = takeRepair(ctx, {
    customer: { name: 'منى', phone: '0912345678' },
    description: 'قلادة',
    services: [{ serviceId: ownerPriced }],
    readyBy: '2026-12-01',
  }).repairId;
  const unpricedLine = ctx.db.get<{ id: number }>(
    'SELECT id FROM repair_lines WHERE repair_id = ?',
    [pricedLater],
  )!.id;
  const invoice = addOriginalInvoice(ctx, {
    file: 'invoice-abc123def456.jpg',
    kind: 'image',
    productIds: [ring],
  });
  // A September bonus the shop owes Sara (phase L), for paying it out.
  ctx.db.run(
    `INSERT INTO staff_ledger (employee, employee_name, kind, amount, created_at, month, bonus_month)
     VALUES ('emp-e1', 'سارة', 'bonus', 5000, '2026-10-01T09:00:00', '2026-10', '2026-09')`,
  );
  return {
    invoice,
    service,
    ownerPriced,
    unpricedLine,
    repair,
    readyRepair,
    giftDone,
    giftGone,
    offerId: offer.id,
    waitingOrder,
    purchasedOrder,
    twin,
    wanted,
    openCount,
    sentCount,
    shortShift,
    charged,
    herReceipt,
    ring,
    chain,
    customer,
    sale: sold.saleId,
    plainSale,
    owedTo,
    payout,
    saleLine,
    receipt: sold.receipt.id,
    payment,
    ret,
    expense,
    closing,
    set,
    brand,
    archived,
  };
}

/** Every action that changes data, by its function name, with the permission it needs. */
const MATRIX: Record<string, { permission: Permission; run: (ctx: TestCtx, s: Seed) => unknown }> =
  {
    checkout: {
      permission: 'sales.create',
      run: (ctx, s) => checkout(ctx, { cart: cartOf(ctx, s.chain), paymentMethod: 'cash' }),
    },
    deleteSale: { permission: 'sales.delete', run: (ctx, s) => deleteSale(ctx, s.plainSale) },
    addReturn: {
      permission: 'returns.create',
      run: (ctx, s) => addReturn(ctx, { ...passing(ctx), saleLineId: s.saleLine, quantity: 1 }),
    },
    addReturnWithoutSale: {
      permission: 'returns.noSale',
      run: (ctx, s) =>
        addReturnWithoutSale(ctx, { ...passing(ctx), productId: s.chain, quantity: 1, refund: 0 }),
    },
    deleteReturn: { permission: 'returns.delete', run: (ctx, s) => deleteReturn(ctx, s.ret) },
    issueReceipt: {
      // A sale's receipt; one made by hand also needs receipts.manual (the owner's, receipts tests).
      permission: 'receipts.create',
      run: (ctx, s) =>
        issueReceipt(ctx, {
          items: [{ name: 'قطعة', quantity: 1, price: 10 }],
          saleId: s.plainSale,
        }),
    },
    updateReceipt: {
      permission: 'receipts.edit',
      run: (ctx, s) =>
        updateReceipt(ctx, s.herReceipt, {
          // Her receipt's own pieces: an employee changes only how it looks.
          items: [{ name: 'قطعة', quantity: 1, price: 5 }],
          showPrices: false,
        }),
    },
    deleteReceipt: {
      permission: 'receipts.delete',
      run: (ctx, s) => deleteReceipt(ctx, s.receipt),
    },
    saveCustomer: {
      permission: 'customers.edit',
      run: (ctx) => saveCustomer(ctx, { name: 'هدى', phone: '0921111111' }),
    },
    deleteCustomer: {
      permission: 'customers.delete',
      // A customer with no sales and no payments can be deleted.
      run: (ctx) => {
        ctx.setActor(OWNER);
        const id = saveCustomer(ctx, { name: 'بلا مشتريات' });
        return id;
      },
    },
    recordPayment: {
      permission: 'payments.create',
      run: (ctx, s) =>
        recordPayment(ctx, { customerId: s.customer, amount: 1_000, method: 'cash' }),
    },
    recordPayout: {
      permission: 'payouts.create',
      run: (ctx, s) => recordPayout(ctx, { customerId: s.owedTo, amount: 1_000, method: 'cash' }),
    },
    deletePayout: { permission: 'payments.delete', run: (ctx, s) => deletePayout(ctx, s.payout) },
    deletePayment: {
      permission: 'payments.delete',
      run: (ctx, s) => deletePayment(ctx, s.payment),
    },
    saveProduct: {
      permission: 'products.edit',
      run: (ctx) => saveProduct(ctx, { name: 'جديد', category: 'خواتم', price: 1, stock: 1 }),
    },
    linkBarcode: {
      permission: 'products.edit',
      run: (ctx, s) => linkBarcode(ctx, s.chain, '5700302834512'),
    },
    unlinkBarcode: {
      permission: 'products.edit',
      run: (ctx, s) => unlinkBarcode(ctx, s.chain),
    },
    receiveDelivery: {
      permission: 'stock.adjust',
      run: (ctx, s) =>
        receiveDelivery(ctx, {
          currency: 'LYD',
          lines: [{ productId: s.chain, quantity: 1, cost: 1_000 }],
        }),
    },
    adjustStock: {
      permission: 'stock.adjust',
      run: (ctx, s) => adjustStock(ctx, s.chain, 2, 'وصول'),
    },
    deleteProduct: { permission: 'products.edit', run: (ctx, s) => deleteProduct(ctx, s.chain) },
    restoreProduct: {
      permission: 'products.edit',
      run: (ctx, s) => restoreProduct(ctx, s.archived),
    },
    addBrand: { permission: 'products.edit', run: (ctx) => addBrand(ctx, 'كارتييه') },
    renameBrand: {
      permission: 'products.edit',
      run: (ctx, s) => renameBrand(ctx, s.brand, 'تيفاني آند كو'),
    },
    deleteBrand: { permission: 'products.edit', run: (ctx, s) => deleteBrand(ctx, s.brand) },
    setBrandImage: {
      permission: 'products.edit',
      run: (ctx, s) => setBrandImage(ctx, s.brand, 'brand.jpg'),
    },
    saveScarfDesign: {
      permission: 'products.edit',
      run: (ctx) =>
        saveScarfDesign(ctx, {
          name: 'وردة',
          category: 'شيفون',
          sizes: [{ size: 'S', price: 1_000, cost: 0, stock: 1 }],
        }),
    },
    deleteScarfDesign: {
      permission: 'products.edit',
      run: (ctx) => deleteScarfDesign(ctx, 'none'),
    },
    saveSet: {
      permission: 'sets.edit',
      run: (ctx, s) =>
        saveSet(ctx, { name: 'طقم 2', discount: 0, items: [{ productId: s.chain, quantity: 1 }] }),
    },
    deleteSet: { permission: 'sets.edit', run: (ctx, s) => deleteSet(ctx, s.set) },
    addExpense: {
      permission: 'expenses.edit',
      run: (ctx) => addExpense(ctx, { description: 'كهرباء', amount: 1_000 }),
    },
    deleteExpense: { permission: 'expenses.edit', run: (ctx, s) => deleteExpense(ctx, s.expense) },
    closeQuarter: {
      permission: 'closing.edit',
      run: (ctx) => closeQuarter(ctx, { year: 2026, quarter: 4 }),
    },
    deleteClosing: { permission: 'closing.edit', run: (ctx, s) => deleteClosing(ctx, s.closing) },
    setRate: { permission: 'settings.edit', run: (ctx) => setRate(ctx, 7_000) },
    recordFaceIdChoice: {
      permission: 'settings.edit',
      run: (ctx) => recordFaceIdChoice(ctx, true),
    },
    recordCodeChange: {
      permission: 'settings.edit',
      run: (ctx) => recordCodeChange(ctx, 'credit', true),
    },
    setLoyalty: {
      permission: 'settings.edit',
      run: (ctx) => setLoyalty(ctx, { enabled: true }),
    },
    adjustPoints: {
      permission: 'loyalty.adjust',
      run: (ctx, s) => adjustPoints(ctx, s.customer, 5, 'هدية'),
    },
    setRewards: {
      permission: 'settings.edit',
      run: (ctx) => setRewards(ctx, { enabled: true }),
    },
    setBirthday: {
      permission: 'settings.edit',
      run: (ctx) => setBirthday(ctx, { enabled: true, maxOff: 200_000 }),
    },
    setContact: {
      permission: 'settings.edit',
      run: (ctx) => setContact(ctx, { whatsapp: '0912345678' }),
    },
    dismissSetup: {
      permission: 'settings.edit',
      run: (ctx) => dismissSetup(ctx, 'social'),
    },
    restoreSetup: {
      permission: 'settings.edit',
      run: (ctx) => {
        dismissSetup(ctx, 'social');
        restoreSetup(ctx);
      },
    },
    addWanted: {
      permission: 'customers.edit',
      run: (ctx, s) => addWanted(ctx, s.customer, 'سوار ذهب'),
    },
    setWantedDone: {
      permission: 'customers.edit',
      run: (ctx, s) => setWantedDone(ctx, s.wanted, true),
    },
    deleteWanted: {
      permission: 'customers.edit',
      run: (ctx, s) => deleteWanted(ctx, s.wanted),
    },
    mergeCustomers: {
      permission: 'customers.merge',
      run: (ctx, s) => mergeCustomers(ctx, s.customer, s.twin),
    },
    setVip: {
      permission: 'customers.vip',
      run: (ctx, s) => setVip(ctx, s.customer, 'always'),
    },
    setPolicies: {
      permission: 'settings.edit',
      run: (ctx) => setPolicies(ctx, { returnHours: 48 }),
    },
    exchange: {
      permission: 'sales.create',
      run: (ctx, s) =>
        exchange(ctx, {
          ret: { ...passing(ctx), saleLineId: s.saleLine, quantity: 1 },
          sale: { cart: cartOf(ctx, s.chain), paymentMethod: 'cash', creditApproval: CREDIT_OK },
        }),
    },
    chargeReturn: {
      permission: 'returns.charge',
      run: (ctx, s) => chargeReturn(ctx, s.ret, { key: 'emp-e1', name: 'سارة' }),
    },
    waiveCharge: {
      permission: 'returns.charge',
      run: (ctx, s) => waiveCharge(ctx, s.charged),
    },
    openShift: {
      permission: 'shifts.open',
      run: (ctx) => {
        // A person has one open shift: the one opened for the test is closed first.
        if (ctx.actor)
          ctx.db.run("UPDATE shifts SET closed_at = 'x' WHERE person = ? AND closed_at IS NULL", [
            ctx.actor.kind === 'owner' ? 'owner' : `emp-${ctx.actor.id}`,
          ]);
        return openShift(ctx, 20_000);
      },
    },
    addCashMove: {
      permission: 'cash.move',
      run: (ctx) => addCashMove(ctx, 'out', 1_000, 'مورّد'),
    },
    closeShift: { permission: 'shifts.close', run: (ctx) => closeShift(ctx, 10_000) },
    chargeShortage: {
      permission: 'staff.ledger',
      run: (ctx, s) => chargeShortage(ctx, s.shortShift),
    },
    startCount: {
      permission: 'stock.count',
      run: (ctx) => {
        // One count is open at a time: the one opened for the test is cancelled first.
        if (ctx.actor)
          ctx.db.run("UPDATE stock_counts SET status = 'cancelled' WHERE status = 'open'");
        return startCount(ctx);
      },
    },
    countPiece: {
      permission: 'stock.count',
      run: (ctx, s) => countPiece(ctx, s.openCount, s.chain, 3),
    },
    submitCount: { permission: 'stock.count', run: (ctx, s) => submitCount(ctx, s.openCount) },
    applyCount: { permission: 'stock.adjust', run: (ctx, s) => applyCount(ctx, s.sentCount) },
    cancelCount: { permission: 'stock.adjust', run: (ctx, s) => cancelCount(ctx, s.openCount) },
    acknowledgeAlert: {
      permission: 'alerts.manage',
      run: (ctx) => acknowledgeAlert(ctx, { key: 'wrongPins:emp-e1:2026-11-09', title: 'رمز خطأ' }),
    },
    recordRepayment: {
      permission: 'staff.ledger',
      run: (ctx) => recordRepayment(ctx, { key: 'emp-e1', name: 'سارة' }, 5_000),
    },
    payEmployee: {
      permission: 'staff.ledger',
      // The seed gives her a bonus the shop owes (a payout never goes over it).
      run: (ctx) => payEmployee(ctx, { key: 'emp-e1', name: 'سارة' }, 5_000),
    },
    creditBonuses: {
      permission: 'staff.ledger',
      run: (ctx) => creditBonuses(ctx, '2026-10', [{ key: 'emp-e1', name: 'سارة' }]),
    },
    setGoals: { permission: 'settings.edit', run: (ctx) => setGoals(ctx, { target: 500_000 }) },
    setProductBonus: {
      permission: 'products.edit',
      run: (ctx, s) => setProductBonus(ctx, s.ring, 20_000),
    },
    takeOrder: {
      permission: 'orders.take',
      run: (ctx, s) =>
        takeOrder(ctx, {
          kind: 'hold',
          customer: { name: 'منى', phone: '0912345678' },
          productId: s.ring,
          deposit: { amount: 50_000, method: 'card' },
        }),
    },
    addOrderPayment: {
      permission: 'orders.take',
      run: (ctx, s) => addOrderPayment(ctx, s.waitingOrder, { amount: 10_000, method: 'cash' }),
    },
    markPurchased: {
      permission: 'orders.purchase',
      run: (ctx, s) => markPurchased(ctx, s.waitingOrder, { costUsd: 15_000, eta: '2026-12-10' }),
    },
    setEta: {
      permission: 'orders.purchase',
      run: (ctx, s) => setEta(ctx, s.purchasedOrder, '2026-12-20'),
    },
    markArrived: {
      permission: 'orders.deliver',
      run: (ctx, s) => markArrived(ctx, s.purchasedOrder),
    },
    cancelOrder: {
      permission: 'orders.cancel',
      // An employee cancels with the owner's approval on the spot.
      run: (ctx, s) =>
        cancelOrder({ ...ctx, actor: ctx.actor, approvals: { take: () => true } }, s.waitingOrder, {
          how: 'balance',
          approval: 'ok',
        }),
    },
    takeRepair: {
      permission: 'repairs.take',
      run: (ctx, s) =>
        takeRepair(ctx, {
          customer: { name: 'هدى', phone: '0923333333' },
          description: 'سوار',
          services: [{ serviceId: s.service }],
          readyBy: '2026-12-05',
        }),
    },
    saveRepairService: {
      permission: 'settings.edit',
      run: (ctx, s) => saveRepairService(ctx, { id: s.service, name: 'تلميع', price: 25_000 }),
    },
    removeRepairService: {
      permission: 'settings.edit',
      run: (ctx, s) => removeRepairService(ctx, s.ownerPriced),
    },
    addOriginalInvoice: {
      permission: 'invoices.manage',
      run: (ctx, s) =>
        addOriginalInvoice(ctx, {
          file: 'invoice-fff111222333.pdf',
          kind: 'pdf',
          productIds: [s.ring, s.chain],
        }),
    },
    setInvoiceProducts: {
      permission: 'invoices.manage',
      run: (ctx, s) => setInvoiceProducts(ctx, s.invoice, [s.chain]),
    },
    removeOriginalInvoice: {
      permission: 'invoices.manage',
      run: (ctx, s) => removeOriginalInvoice(ctx, s.invoice),
    },
    openOriginalInvoice: {
      permission: 'invoices.open',
      run: (ctx, s) =>
        openOriginalInvoice(
          { ...ctx, actor: ctx.actor, approvals: { take: () => true } },
          s.invoice,
          { approval: 'ok' },
        ),
    },
    setRepairLinePrice: {
      permission: 'repairs.price',
      run: (ctx, s) => setRepairLinePrice(ctx, s.unpricedLine, 40_000),
    },
    setRepairDate: {
      permission: 'repairs.take',
      run: (ctx, s) => setRepairDate(ctx, s.repair, '2026-12-10'),
    },
    moveRepair: {
      permission: 'repairs.deliver',
      run: (ctx, s) => moveRepair(ctx, s.repair, 'workshop'),
    },
    deliverRepair: {
      permission: 'repairs.deliver',
      run: (ctx, s) => deliverRepair(ctx, s.readyRepair, { method: 'card' }),
    },
    setNotifyRules: { permission: 'settings.edit', run: (ctx) => setNotifyRules(ctx, { hour: 8 }) },
    setProductPrice: {
      permission: 'products.edit',
      run: (ctx, s) => setProductPrice(ctx, s.chain, 1_000),
    },
    setRepairCost: {
      permission: 'repairs.cost',
      run: (ctx, s) => setRepairCost(ctx, s.repair, 8_000),
    },
    cancelRepair: {
      permission: 'repairs.cancel',
      run: (ctx, s) => cancelRepair(ctx, s.repair, { how: 'refund' }),
    },
    setRepairRules: {
      permission: 'settings.edit',
      run: (ctx) => setRepairRules(ctx, { remindDays: 10 }),
    },
    recordMessage: {
      permission: 'customers.phones',
      run: (ctx, s) =>
        recordMessage(ctx, { customerId: s.customer, kind: 'order-eta', ref: s.purchasedOrder }),
    },
    setMarketing: {
      permission: 'marketing.manage',
      run: (ctx) => setMarketing(ctx, { offerDays: 10 }),
    },
    giveOffers: {
      permission: 'marketing.manage',
      run: (ctx, s) => giveOffers(ctx, [s.twin]),
    },
    cancelOffer: {
      permission: 'marketing.manage',
      run: (ctx, s) => cancelOffer(ctx, s.offerId),
    },
    markGiftDone: {
      permission: 'customers.edit',
      run: (ctx, s) => markGiftDone(ctx, s.giftDone),
    },
    deleteGift: {
      permission: 'customers.edit',
      run: (ctx, s) => deleteGift(ctx, s.giftGone),
    },
    setReferrer: {
      permission: 'customers.edit',
      run: (ctx, s) => setReferrer(ctx, s.twin, s.customer),
    },
    setDepositRules: {
      permission: 'settings.edit',
      run: (ctx) => setDepositRules(ctx, { minPercent: 30 }),
    },
    restoreBackup: {
      permission: 'backup.restore',
      run: (ctx) => {
        const actor = ctx.actor;
        ctx.setActor(OWNER);
        const copy = exportBackup(ctx);
        ctx.setActor(actor);
        return restoreBackup(ctx, copy);
      },
    },
  };

/** Actions outside the business rules (files on the device), checked in backup/store.test.ts. */
const FILE_ACTIONS = ['restore', 'shareCopy', 'confirmCopied', 'deleteBackup'];

/** Every row of every table: what a refused action must leave exactly as it was. */
function dump(ctx: Ctx): string {
  const tables = ctx.db
    .all<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
    )
    .map((t) => t.name);
  return JSON.stringify(tables.map((t) => [t, ctx.db.all(`SELECT * FROM "${t}" ORDER BY rowid`)]));
}

describe('the role table', () => {
  it('gives the owner everything, an employee only what the table says, and nobody nothing', () => {
    for (const p of ALL_PERMISSIONS) {
      expect(can(OWNER, p)).toBe(true);
      expect(can(EMPLOYEE, p)).toBe(EMPLOYEE_MAY[p]);
      expect(can(null, p)).toBe(false);
    }
    // An unknown permission (a typo that slipped past TypeScript) is refused for everyone.
    expect(can(OWNER, 'sales.anything' as Permission)).toBe(false);
  });

  it('keeps cost, profit, reports and other people’s sales from employees', () => {
    for (const p of ['costs.view', 'reports.view', 'sales.viewAll', 'staff.manage'] as const)
      expect(EMPLOYEE_MAY[p]).toBe(false);
    // Separation of duties: the person who sells can't change stock or delete a sale.
    expect(EMPLOYEE_MAY['stock.adjust']).toBe(false);
    expect(EMPLOYEE_MAY['sales.delete']).toBe(false);
  });
});

describe.each(Object.entries(MATRIX))('%s', (name, { permission, run }) => {
  let ctx: TestCtx;
  let s: Seed;
  beforeEach(() => {
    ctx = makeCtx('jewelry');
    s = seed(ctx);
  });
  afterEach(() => ctx.close());

  const attempt = (who: 'owner' | 'employee' | 'nobody') => {
    if (name === 'deleteCustomer') {
      const id = run(ctx, s) as number;
      ctx.setActor(who === 'owner' ? OWNER : who === 'employee' ? EMPLOYEE : null);
      return () => deleteCustomer(ctx, id);
    }
    ctx.setActor(who === 'owner' ? OWNER : who === 'employee' ? EMPLOYEE : null);
    return () => run(ctx, s);
  };

  it(`the owner may (${permission})`, () => {
    expect(attempt('owner')).not.toThrow();
  });

  it(`an employee ${EMPLOYEE_MAY[permission] ? 'may' : 'is refused, and nothing is written'}`, () => {
    const act = attempt('employee');
    if (EMPLOYEE_MAY[permission]) {
      expect(act).not.toThrow();
    } else {
      const before = dump(ctx);
      expect(act).toThrow(PermissionError);
      expect(act).toThrow(`${PERMISSIONS[permission]}: للمالك فقط.`);
      expect(dump(ctx)).toBe(before);
    }
  });

  it('nobody signed in is refused, and nothing is written', () => {
    const act = attempt('nobody');
    const before = dump(ctx);
    expect(act).toThrow(PermissionError);
    expect(dump(ctx)).toBe(before);
  });
});

/** Log events that name their person, called from the sign-in and alert screens. */
const EVENTS = [
  'recordSignIn',
  'recordWrongPin',
  'recordEmergency',
  'recordEmergencyWrong',
  'recordPinReset',
  'recordStaff',
  'recordStaffFrom',
  'recordClockBack',
  'recordClockAccepted',
  'recordLogBroken',
];

describe('every action has a check', () => {
  const scanned = scanActions();
  /**
   * Steps that write without a check of their own. Each is called only from inside an action
   * that has one (checkout, returns, restore…), never from a screen: see the import test below.
   */
  const INTERNAL_STEPS = [
    'receiveStock',
    // Inside a payment and an exchange: the friend's sender gets her points, or keeps them (I4).
    'payReferral',
    'moveReferral',
    'moveStock',
    'ensureCustomer',
    'ensureBrand',
    'takeReceiptNo',
    'setSetting',
    'keepUsedNumbers',
    // Marketing (I4), inside checkout, a return or deleting a sale.
    'addReferralMove',
    'saveGift',
    'linkReferrer',
    'rewardReferrer',
    'reverseReferral',
    'spendOffer',
    'freeOffer',
    // Files and the copy made for a backup, called by the checked backup actions and the
    // automatic backup (which runs whoever is signed in).
    'copyDatabase',
    'labelSnapshot',
    'writeSnapshot',
    'addPhotos',
    'restoreSnapshot',
    'saveBackup',
    'saveUpgradeCopy',
    // The log itself: called inside every checked action (see below), or for events that name
    // their person (a sign-in, a wrong PIN) from the sign-in screens.
    'logAs',
    'logAction',
    // Loyalty points moved by the checked sale, payment and return they belong to (F3).
    'redeemOnSale',
    'earnOnSale',
    'earnOnPayment',
    'reverseOnReturn',
    // Steps of the checked deposit actions and checkout (I1).
    'insertProduct',
    'deliveredBy',
    'undeliver',
    ...EVENTS,
  ];

  it('writes a log line in every checked action', () => {
    const silent = scanned
      .filter((f) => f.exported && f.allowed && !f.calls.has('logAction'))
      .map((f) => `${f.file}: ${f.name}`);
    expect(silent).toEqual([]);
  });

  it('refuses an exported action that changes data without a permission check', () => {
    const missing = scanned
      .filter((f) => f.exported && f.uncheckedWriter && !INTERNAL_STEPS.includes(f.name))
      .map((f) => `${f.file}: ${f.name}`);
    expect(missing).toEqual([]);
  });

  it('has every checked action in the matrix, with the same permission', () => {
    const checked = scanned.filter((f) => f.exported && f.allowed);
    const fromSource = Object.fromEntries(checked.map((f) => [f.name, f.allowed]));
    const fromMatrix = Object.fromEntries(
      Object.entries(MATRIX).map(([n, m]) => [n, m.permission as string]),
    );
    for (const n of FILE_ACTIONS) delete fromSource[n];
    expect(fromSource).toEqual(fromMatrix);
    expect(checked.map((f) => f.name)).toEqual(expect.arrayContaining(FILE_ACTIONS));
  });

  it('uses only permissions that exist', () => {
    for (const f of scanned.filter((x) => x.allowed))
      expect(ALL_PERMISSIONS).toContain(f.allowed as Permission);
  });

  it('never calls an unchecked step from a screen', () => {
    const bad = screenFilesCalling(
      INTERNAL_STEPS.filter((n) => !['saveBackup', 'saveUpgradeCopy', ...EVENTS].includes(n)),
    );
    expect(bad).toEqual([]);
  });
});
