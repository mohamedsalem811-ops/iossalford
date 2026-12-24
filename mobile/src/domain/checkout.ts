import {
  cartDiscount,
  cartProblems,
  cartTotal,
  hasPercentOff,
  lineTotal,
  needsApproval,
  priceChanges,
  problemMessage,
  type CartDiscount,
  type CartLine,
  type CartProblem,
} from './cart';
import { getPolicies, type Policies } from './policies';
import { shiftFor } from './shifts';
import {
  allow,
  clean,
  creditAllowed,
  CreditCodeNeeded,
  nowMonth,
  nowStamp,
  ownerSays,
  RuleError,
  type Ctx,
} from './context';

import { ensureCustomer, hasIdentity, type SaleCustomerDetails } from './customers';
import { earnOnSale, getLoyalty, pointsBalance, redeemOnSale } from './loyalty';
import { getRewards, type RewardRules } from './rewards';
import { rewardCart, rewardStatus } from './visit-reward';
import { birthdayStatus, getBirthday } from './birthday';
import {
  activeOffer,
  checkGift,
  friendStatus,
  linkReferrer,
  rewardReferrer,
  saveGift,
  spendOffer,
  type GiftInput,
} from './marketing';
import { countText, PURCHASES_LEFT } from '@/lib/arabic-count';
import {
  isSplit,
  mainWay,
  noPaid,
  paidText,
  paidWays,
  partsProblem,
  PAYMENT_LABELS,
  PAYMENT_METHODS,
  type PaidParts,
  type PaymentMethod,
} from './payment-parts';
import { displayName, getProduct, moveStock, type Product } from './products';
import { deliveredBy, depositReceiptNos, orderForDelivery, type Order } from './orders';
import { reservedOf } from './reserved';
import { issueReceipt, type Receipt, type TemplateId } from './receipts';
import { getSet, setForCart } from './sets';
import { getRate } from './settings';
import { actorKey, actorName } from '@/staff/model';
import { logAction } from './activity';
import { formatLyd } from '@/lib/money';

export { CreditCodeNeeded, PAYMENT_LABELS, PAYMENT_METHODS };
export type { PaymentMethod };

export class CheckoutError extends RuleError {
  constructor(public readonly problems: CartProblem[]) {
    super(problems.map(problemMessage).join('\n'));
    this.name = 'CheckoutError';
  }
}

/**
 * The discount is over an employee limit and the owner has not approved it (phase S4). The
 * screen asks the owner on the spot, then checks out again with the approval.
 */
export class ApprovalNeeded extends RuleError {
  constructor(
    public readonly discount: CartDiscount,
    message: string,
  ) {
    super(message);
    this.name = 'ApprovalNeeded';
  }
}

/**
 * The birthday was saved less than 30 days before it (H1): the owner approves the birthday
 * discount on the spot, then the screen checks out again with the approval.
 */
export class BirthdayApprovalNeeded extends RuleError {
  constructor(message: string) {
    super(message);
    this.name = 'BirthdayApprovalNeeded';
  }
}

export function discountMessage(d: CartDiscount, p: Policies): string {
  const parts: string[] = [];
  if (d.overPiece.length)
    parts.push(`خصم القطعة أكثر من ${formatLyd(p.discountPerPiece)} (${d.overPiece.join('، ')})`);
  if (d.overSale)
    parts.push(`خصم البيعة ${formatLyd(d.total)} أكثر من ${formatLyd(p.discountPerSale)}`);
  return `${parts.join('، و')}: يحتاج موافقة المالك.`;
}

export type CheckoutInput = {
  cart: CartLine[];
  paymentMethod: PaymentMethod;
  /**
   * Split payment (M4): what is paid each way, adding up exactly to what is due (the total less a
   * deposit and points). One way only is a normal sale. Used instead of `paymentMethod`.
   */
  parts?: Partial<PaidParts>;
  customer?: { name?: string; phone?: string; area?: string; details?: SaleCustomerDetails };
  note?: string;
  template?: TemplateId;
  showPrices?: boolean;
  /** Why the price went down (required when the owner approves on the spot). */
  discountReason?: string;
  /** The owner's one-time approval for a discount over the limits. */
  approval?: string;
  /** An employee's sale on credit: the token from the owner's credit code (rule B). */
  creditApproval?: string;
  /** Loyalty points the customer pays part of the sale with (F3; cash or card only). */
  points?: number;
  /** Use the customer's visit reward on this sale (G2). */
  reward?: boolean;
  /** Use the customer's birthday discount on this sale (H1). */
  birthday?: boolean;
  /** The owner's one-time approval for a birthday saved less than 30 days before it. */
  birthdayApproval?: string;
  /**
   * Delivers this deposit order (I1): its piece is in the cart at the agreed price (its list
   * price here), the customer is the order's, and the deposit paid comes off what is paid now.
   */
  orderId?: number;
  /** Gift memory (I4): who the gift is for and the occasion date, to remind her next year. */
  gift?: GiftInput;
  /** Bring a friend (I4): who sent this new customer, and her first-purchase gift. */
  referrerId?: number;
  friend?: boolean;
  /** Use the customer's "we miss you" offer (I4). */
  offer?: boolean;
};

export type CheckoutResult = { saleId: number; receipt: Receipt; total: number };

/**
 * Sells the whole cart, all-or-nothing: stock is checked again against the database, and if any
 * line can't be sold nothing is sold (CheckoutError lists every problem). On success one sale is
 * saved with a line per cart line (each keeping its own copy of name, code, brand, size, cost and
 * price), stock goes down with a "sale" move, and the receipt is issued with the next number.
 */
export function checkout(ctx: Ctx, input: CheckoutInput): CheckoutResult {
  const seller = allow(ctx, 'sales.create');
  const c = input.customer ?? {};
  const split: PaidParts | null = input.parts ? { ...noPaid(), ...input.parts } : null;
  const method = split && paidWays(split).length ? mainWay(split) : input.paymentMethod;
  // Something of this sale goes on her account.
  const onCredit = method === 'credit' || (split?.credit ?? 0) > 0;
  if (onCredit && !hasIdentity(c.name, c.phone)) {
    throw new CheckoutError([{ kind: 'credit-needs-customer' }]);
  }
  return ctx.db.transaction(() => {
    const order = input.orderId ? orderForDelivery(ctx, input.orderId) : null;
    const productOf = sellable(ctx, order);
    const problems = cartProblems(input.cart, productOf);
    if (problems.length) throw new CheckoutError(problems);
    if (order) {
      const inCart = input.cart
        .filter((l) => l.productId === order.productId)
        .reduce((n, l) => n + l.quantity, 0);
      if (inCart < order.quantity)
        throw new RuleError(`أضف قطعة الطلب «${order.description}» إلى السلة لتسليمها`);
    }
    // A kept cart can be hours old: never sell at a price that has changed since (audit F-1).
    const changed = priceChanges(input.cart, productOf, (id) => {
      const set = getSet(ctx, id);
      return set ? setForCart(ctx, set) : undefined;
    });
    if (changed.length) throw new CheckoutError(changed);
    // Before the approval below: a sale refused for no open shift must not use it up (F-7).
    const shiftId = shiftFor(ctx, seller);

    // Discounts over the employee limits need the owner, with a reason (phase S4).
    const policies = getPolicies(ctx);
    const priceOf = (id: number) => productOf(id)?.price;
    const discount = cartDiscount(input.cart, priceOf, policies);
    const reason = clean(input.discountReason);
    // One reward a purchase, and never with another discount (the owner's rule, H1): an agreed
    // price under the list price is a discount too. Sets keep their own price and are allowed.
    const rewards = [input.reward, input.birthday, input.friend, input.offer].filter(Boolean);
    if (rewards.length > 1)
      throw new RuleError(
        'مكافأة واحدة في كل شراء: مكافأة الزيارة أو خصم عيد الميلاد أو هدية الصديقة أو عرض «نفتقدك»',
      );
    if (input.gift) checkGift(input.gift);
    if (rewards.length) {
      if (policies.quickDiscounts.some((p) => hasPercentOff(input.cart, priceOf, p)))
        throw new RuleError('لا تُجمع المكافأة مع أزرار الخصم السريع');
      if (discount.total > 0)
        throw new RuleError('لا تُجمع المكافآت مع أي خصم آخر: أرجع الأسعار الأصلية أولاً');
    }
    // Credit by an employee needs the owner's code (rule B): asked first, so that no other
    // approval is used up by a sale still waiting for it; the code itself is used up last.
    const needsCredit = onCredit && seller.kind !== 'owner';
    if (needsCredit && !input.creditApproval) throw new CreditCodeNeeded();
    let approvedBy: string | null = null;
    if (seller.kind !== 'owner' && needsApproval(discount)) {
      if (!reason) throw new ApprovalNeeded(discount, 'اختر سبب الخصم أو اكتبه.');
      // Checked last: an approval is used up only by a sale that is otherwise ready.
      if (ownerSays(ctx, 'discount', input.approval) !== 'approved')
        throw new ApprovalNeeded(discount, discountMessage(discount, policies));
      approvedBy = 'owner';
    }

    const customerId = ensureCustomer(ctx, c.name, c.phone, c.area, c.details);
    if (input.gift && !customerId)
      throw new RuleError('تذكير الهدية لزبون مسجل: اكتب اسمه أو رقمه');
    // Who sent a new customer (I4), named at her first purchase.
    if (input.referrerId) {
      if (!customerId) throw new RuleError('«من أرسلك؟» لزبونة مسجلة: اكتب اسمها ورقمها');
      if (friendStatus(ctx, customerId)?.referrerId !== input.referrerId)
        linkReferrer(ctx, customerId, input.referrerId);
    }
    if (order && customerId !== order.customerId)
      throw new RuleError(`الطلب رقم ${order.id} باسم «${order.customerName}»: اختر الزبون نفسه`);
    const customerName = clean(c.name);
    const stamp = nowStamp(ctx);
    // The visit reward (G2): set up by the owner in advance, so it needs no approval and is not
    // in the employee's discount limit above; it comes off the prices, so returns stay right.
    let cart = input.cart;
    let rewardOff = 0;
    if (input.reward) {
      const rules = getRewards(ctx);
      if (!rewardStatus(ctx, customerId, rules)?.ready)
        throw new RuleError('لا توجد مكافأة جاهزة لهذا الزبون');
      if (cartTotal(cart) < rules.minRewardSale)
        throw new RuleError(
          `تُستخدم المكافأة في بيعة من ${formatLyd(rules.minRewardSale)} أو أكثر`,
        );
      const r = rewardCart(cart, rules);
      cart = r.cart;
      rewardOff = r.off;
    }
    // The birthday discount (H1): the owner's own rules, so no approval and not in the employee's
    // limit, unless the birthday was saved less than 30 days before it.
    let birthdayOff = 0;
    let birthdayBy: 'owner' | 'approved' | null = null;
    if (input.birthday) {
      const rules = getBirthday(ctx);
      const status = birthdayStatus(ctx, customerId, rules);
      if (!status) throw new RuleError('لا يوجد خصم عيد ميلاد لهذا الزبون اليوم');
      if (status.used) throw new RuleError('استُخدم خصم عيد الميلاد لهذا الزبون هذه السنة');
      if (cartTotal(cart) < rules.minSale)
        throw new RuleError(
          `يُستخدم خصم عيد الميلاد في شراء من ${formatLyd(rules.minSale)} أو أكثر`,
        );
      if (status.needsOwner) {
        // Checked last: an approval is used up only by a sale that is otherwise ready.
        birthdayBy = ownerSays(ctx, 'birthday', input.birthdayApproval);
        if (!birthdayBy)
          throw new BirthdayApprovalNeeded(
            'تاريخ الميلاد سُجّل قبل أقل من 30 يوماً: خصم عيد الميلاد يحتاج موافقة المالك.',
          );
      }
      const r = rewardCart(cart, rules);
      cart = r.cart;
      birthdayOff = r.off;
      // Counted with the owner's other approvals (day summary, shift, alerts). Never with a
      // discount on the same sale, so the sale's one approval is this one.
      if (birthdayBy === 'approved') approvedBy = 'owner';
    }
    // Bring a friend (I4): her first purchase, the owner's percent, no minimum and no cap.
    let friendOff = 0;
    if (input.friend) {
      const f = friendStatus(ctx, customerId);
      if (!f?.ready) throw new RuleError('لا توجد هدية صديقة لهذا الزبون: هي لأول شراء فقط');
      const r = rewardCart(cart, { percent: f.percent, maxOff: Number.MAX_SAFE_INTEGER });
      cart = r.cart;
      friendOff = r.off;
    }
    // We miss you (I4): the owner's offer, given in advance, used once.
    let offerOff = 0;
    const offer = input.offer ? activeOffer(ctx, customerId) : undefined;
    if (input.offer) {
      if (!offer) throw new RuleError('لا يوجد عرض «نفتقدك» لهذا الزبون، أو انتهى');
      const r = rewardCart(cart, { percent: offer.percent, maxOff: offer.cap });
      cart = r.cart;
      offerOff = r.off;
    }
    const lines = cart.map((l) => {
      const p = productOf(l.productId)!;
      return { l, p, total: lineTotal(l), cost: p.cost * l.quantity };
    });
    const total = lines.reduce((t, x) => t + x.total, 0);
    const totalCost = lines.reduce((t, x) => t + x.cost, 0);
    // The deposit paid comes off what is paid now; it can't be more than the sale (a reward on
    // a piece paid almost in full would leave the shop owing her: refused, she keeps the reward
    // for another purchase).
    const depositUsed = order?.paid ?? 0;
    if (depositUsed > total)
      throw new RuleError(
        `العربون المدفوع ${formatLyd(depositUsed)} أكبر من مبلغ البيعة ${formatLyd(total)}: لا تُستخدم المكافأة في هذا التسليم`,
      );

    if (needsCredit && !creditAllowed(ctx, input.creditApproval)) throw new CreditCodeNeeded();

    const saleId = ctx.db.run(
      `INSERT INTO sales (created_at, month, payment_method, customer_id, customer_name, note, rate, total, total_cost, seller, seller_name,
         discount, discount_reason, approved_by, shift_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        stamp,
        nowMonth(ctx),
        method,
        customerId,
        customerName,
        clean(input.note),
        getRate(ctx),
        total,
        totalCost,
        actorKey(seller),
        actorName(seller),
        discount.total,
        discount.total > 0 ? reason : null,
        approvedBy,
        shiftId,
      ],
    ).lastInsertRowId;

    // Points paying part of the sale (F3): checked against the customer's points and the
    // owner's rules, then the rest earns new points.
    if (depositUsed > 0)
      ctx.db.run('UPDATE sales SET deposit_used = ? WHERE id = ?', [depositUsed, saleId]);
    // Points pay only what is left after the deposit.
    const pointsPaid = redeemOnSale(
      ctx,
      { id: saleId, customerId, total: total - depositUsed, method: onCredit ? 'credit' : method },
      input.points ?? 0,
    );
    if (pointsPaid > 0)
      ctx.db.run('UPDATE sales SET points_paid = ? WHERE id = ?', [pointsPaid, saleId]);
    // What is paid each way: the whole of what is due, one way or split (M4).
    const due = total - depositUsed - pointsPaid;
    const paid = split ?? { ...noPaid(), [method]: due };
    const wrong = partsProblem(paid, due);
    if (wrong) throw new RuleError(wrong);
    ctx.db.run(
      'UPDATE sales SET paid_cash = ?, paid_card = ?, paid_transfer = ?, paid_credit = ? WHERE id = ?',
      [paid.cash, paid.card, paid.transfer, paid.credit, saleId],
    );
    if (rewardOff > 0)
      ctx.db.run('UPDATE sales SET reward_off = ? WHERE id = ?', [rewardOff, saleId]);
    if (birthdayOff > 0)
      ctx.db.run('UPDATE sales SET birthday_off = ? WHERE id = ?', [birthdayOff, saleId]);
    if (friendOff > 0)
      ctx.db.run('UPDATE sales SET friend_off = ? WHERE id = ?', [friendOff, saleId]);
    if (offerOff > 0) ctx.db.run('UPDATE sales SET offer_off = ? WHERE id = ?', [offerOff, saleId]);
    if (offer) spendOffer(ctx, offer.id, saleId);
    // The friend's first purchase: points for who sent her (taken back if fully returned).
    // Her first purchase of any kind (a deposit delivery too); on credit they wait for payment.
    const friendPoints =
      customerId && friendStatus(ctx, customerId)
        ? rewardReferrer(ctx, customerId, saleId, total - pointsPaid, {
            credit: onCredit,
          })
        : 0;
    if (input.gift && customerId) saveGift(ctx, customerId, saleId, input.gift);
    // The money paid now, and a deposit paid before; the part on credit earns as it is paid.
    earnOnSale(ctx, { id: saleId, customerId, paid: total - pointsPaid - paid.credit });
    if (order) deliveredBy(ctx, order.id, saleId);

    for (const { l, p, total: lt, cost } of lines) {
      const lineId = ctx.db.run(
        `INSERT INTO sale_lines (sale_id, product_id, name, sku, brand, category, size, color, quantity, unit_cost,
           list_price, unit_price, line_total, line_cost, set_id, set_name, bundle_group, bonus)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          saleId,
          p.id,
          displayName(ctx, p),
          p.sku,
          p.brand,
          p.category,
          p.size,
          p.color,
          l.quantity,
          p.cost,
          // The agreed price of a delivered order is its list price (productOf).
          p.price,
          l.unitPrice,
          lt,
          cost,
          l.setId,
          l.setName,
          l.bundleGroup,
          // The owner's bonus on a slow piece, as it is now, for an employee (phase L).
          seller.kind === 'employee' ? (p.bonus ?? 0) : 0,
        ],
      ).lastInsertRowId;
      // Checked above inside the same transaction, so this cannot fail; guard anyway.
      if (!moveStock(ctx, p.id, -l.quantity, 'sale', lineId)) {
        throw new CheckoutError([
          { kind: 'stock', name: displayName(ctx, p), requested: l.quantity, available: p.stock },
        ]);
      }
    }

    const receipt = issueReceipt(ctx, {
      saleId,
      customer: customerName ?? undefined,
      template: input.template,
      showPrices: input.showPrices,
      pointsPaid,
      rewardOff,
      birthdayOff,
      friendOff,
      offerOff,
      deposit: depositUsed,
      orderId: order?.id ?? null,
      footer: [
        order
          ? `${order.kind === 'hold' ? 'حجز' : 'طلب'} رقم ${order.id}، العربون: ${depositReceiptNos(ctx, order.id).join('، ')}`
          : null,
        receiptFooter(ctx, customerId),
      ]
        .filter(Boolean)
        .join('\n'),
      items: lines.map(({ l, p }) => ({
        name: displayName(ctx, p),
        brand: p.brand,
        color: p.color,
        code: p.sku,
        specs: p.specs,
        quantity: l.quantity,
        // Bundle lines already carry their share of the set price per piece.
        price: l.unitPrice,
      })),
    });
    const pieces = input.cart.reduce((n, l) => n + l.quantity, 0);
    logAction(
      ctx,
      'sale.create',
      `بيعة رقم ${saleId}: ${pieces} قطعة بـ ${formatLyd(total)} (${paidText({ paymentMethod: method, paid })})${
        discount.total
          ? `، خصم ${formatLyd(discount.total)}${approvedBy ? ' بموافقة المالك' : ''}`
          : ''
      }${rewardOff ? `، مكافأة الزيارة ${formatLyd(rewardOff)}` : ''}${
        birthdayOff
          ? `، خصم عيد الميلاد ${formatLyd(birthdayOff)}${birthdayBy === 'approved' ? ' بموافقة المالك' : ''}`
          : ''
      }${friendOff ? `، هدية الصديقة ${formatLyd(friendOff)}` : ''}${
        offerOff ? `، عرض «نفتقدك» ${formatLyd(offerOff)}` : ''
      }${pointsPaid ? `، مدفوع بالنقاط ${formatLyd(pointsPaid)}` : ''}${
        order ? `، تسليم الطلب رقم ${order.id} بعربون ${formatLyd(depositUsed)}` : ''
      }`,
      {
        saleId,
        ...(order ? { orderId: order.id, depositUsed } : {}),
        total,
        pieces,
        ...(pointsPaid ? { pointsPaid } : {}),
        ...(rewardOff ? { rewardOff } : {}),
        ...(birthdayOff ? { birthdayOff, birthdayBy } : {}),
        ...(friendOff ? { friendOff } : {}),
        ...(offerOff ? { offerOff, offerId: offer?.id } : {}),
        ...(input.referrerId ? { referrerId: input.referrerId } : {}),
        ...(friendPoints ? { friendPoints } : {}),
        ...(input.gift ? { gift: input.gift.forWhom } : {}),
        payment: method,
        ...(isSplit(paid) ? { paid } : {}),
        receipt: receipt.receiptNo,
        ...(discount.total ? { discount: discount.total, reason, approvedBy } : {}),
      },
    );
    return { saleId, receipt, total };
  });
}

/**
 * What the receipt prints under the total (G2), kept with it so a receipt printed again later
 * never changes: the customer's points now, and how far the next visit reward is.
 */
export function receiptFooter(
  ctx: Ctx,
  customerId: number | null,
  rules: RewardRules = getRewards(ctx),
): string | null {
  if (!customerId) return null;
  const lines: string[] = [];
  if (getLoyalty(ctx).enabled)
    lines.push(`Points / رصيد النقاط: ${pointsBalance(ctx, customerId)}`);
  const status = rewardStatus(ctx, customerId, rules);
  if (status) {
    const left = status.every - status.count;
    lines.push(
      left <= 0
        ? `مكافأة ${rules.percent}% جاهزة في زيارتك القادمة 🎁`
        : `بقي ${countText(left, PURCHASES_LEFT)} على مكافأة ${rules.percent}%`,
    );
  }
  return lines.length ? lines.join('\n') : null;
}

/**
 * The pieces as checkout sells them: available = stock − pieces held for customers (I1), except
 * the order being delivered, whose piece is hers and sells at the agreed price.
 */
function sellable(ctx: Ctx, order: Order | null) {
  return (id: number): Product | undefined => {
    const p = getProduct(ctx, id);
    if (!p) return undefined;
    const held = reservedOf(ctx, id, order?.id);
    const mine = order && order.productId === id;
    return {
      ...p,
      stock: Math.max(0, p.stock - held),
      ...(mine ? { price: order.price / order.quantity } : {}),
    };
  };
}
