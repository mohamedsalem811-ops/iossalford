import { useMemo, useRef, useState } from 'react';
import { Alert } from 'react-native';

import {
  ApprovalNeeded,
  BirthdayApprovalNeeded,
  checkout,
  CheckoutError,
  CreditCodeNeeded,
  discountMessage,
  type PaymentMethod,
} from '@/domain/checkout';
import {
  cartDiscount,
  hasPercentOff,
  listPrices,
  percentOff,
  updatePrices,
  type CartLine,
} from '@/domain/cart';
import { getSet, setForCart } from '@/domain/sets';
import { getPolicies } from '@/domain/policies';
import { getProduct } from '@/domain/products';
import { orderCart, type Order } from '@/domain/orders';
import { askCode, askOwner, chooseReason } from '@/staff/approvals';
import { useActor, useCan } from '@/staff/use-can';
import { RuleError, type Ctx } from '@/domain/context';
import {
  customerByPhone,
  customerSuggestions,
  getCustomer,
  phoneKey,
  type Customer,
  type Gender,
  type SaleCustomerDetails,
} from '@/domain/customers';
import { balance } from '@/domain/debts';
import { paidWays, partsSum, type PaidParts } from '@/domain/payment-parts';
import { getLoyalty, redeemable } from '@/domain/loyalty';
import { getRewards } from '@/domain/rewards';
import { rewardCart, rewardStatus } from '@/domain/visit-reward';
import { birthdayStatus, getBirthday, windowEnd } from '@/domain/birthday';
import {
  activeOffer,
  firstPurchase,
  friendOn,
  friendStatus,
  getMarketing,
} from '@/domain/marketing';
import { emptyGiftForm, giftFromForm, type GiftForm } from './checkout-extras';
import { getRate } from '@/domain/settings';
import { formatDayKey } from '@/lib/dates';
import { formatLyd } from '@/lib/money';
import { putCart, useCart } from '@/state/cart';
import { notifyDataChanged, useDataVersion } from '@/state/data-events';
import { readDraft, useKeepDraft } from '@/state/drafts';

import {
  cartTotals,
  checkoutProblem,
  creditOf,
  creditUse,
  emptyCheckoutForm,
  pointsForShare,
  typedPoints,
  type CheckoutForm,
} from './model';
import {
  detailsFromForm,
  detailsTouched,
  emptyDetailsForm,
  type DetailsForm,
} from '@/features/customers/model';
import { useSaveOnce } from '@/hooks/use-save-once';
import { haptic } from '@/lib/haptics';

/** What is kept of a checkout when the app locks, with the cart it belongs to. */
type CheckoutDraft = {
  cart: string;
  form: CheckoutForm;
  pickedId?: number;
  gift: GiftForm;
  gender: Gender | null;
  details: DetailsForm;
  customerNotes: string;
};
const cartKeys = (cart: CartLine[]) => cart.map((l) => l.key).join(' ');
const emptyDraft = (): CheckoutDraft => ({
  cart: '',
  form: emptyCheckoutForm(),
  gift: emptyGiftForm,
  gender: null,
  details: emptyDetailsForm(),
  customerNotes: '',
});

/**
 * The shop's rules, and what is waiting for this customer: the visit reward, the birthday discount
 * in the birthday week (H1), a friend's gift and a «نفتقدك» offer. Read again when `version` moves.
 */
function useOffers(ctx: Ctx, customerId: number | undefined, version: number) {
  const rules = useMemo(() => {
    const marketing = getMarketing(ctx);
    return {
      rewards: getRewards(ctx),
      loyalty: getLoyalty(ctx),
      giftRules: getBirthday(ctx),
      marketing,
      friends: friendOn(ctx, marketing),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `version`: read again after a change
  }, [ctx, version]);
  const waiting = useMemo(
    () => ({
      reward: customerId ? rewardStatus(ctx, customerId, rules.rewards) : null,
      gift: customerId ? birthdayStatus(ctx, customerId, rules.giftRules) : null,
      friend: customerId ? friendStatus(ctx, customerId, rules.marketing) : null,
      offer: customerId ? activeOffer(ctx, customerId) : undefined,
    }),
    [ctx, customerId, rules],
  );
  return { ...rules, ...waiting };
}

/**
 * Everything a checkout knows and does, for both of its faces: the sheet (iPhone, and delivering a
 * deposit order) and the cart panel (iPad, M2). How the customer pays, who the customer is, the
 * discounts and rewards (one at a time), the points, and the sale itself with its approvals.
 */
export function useCheckout({
  ctx,
  order,
  onSold,
  onFixCustomer,
}: {
  ctx: Ctx;
  /**
   * Delivering this deposit order (I2): its own cart of the order's piece at the agreed price
   * (the shop's cart is left as it is), its customer, and the deposit off what is paid now.
   */
  order?: Order;
  /** Saved: the sale, what was left to pay, and how (null: more than one way). */
  onSold: (saleId: number, paid: number, method: PaymentMethod | null) => void;
  /** A customer detail is wrong (a birthday that isn't a date): the panel shows its fields. */
  onFixCustomer?: () => void;
}) {
  // Not compiled: what is read from the shop's data below is read on every draw.
  'use no memo';
  const once = useSaveOnce();
  // Changes with the shop's data: the iPad's panel stays open, so what it reads must not go old.
  const version = useDataVersion();
  const shared = useCart(ctx.system);
  const [own, setOwn] = useState(() => (order ? (orderCart(ctx, order) ?? []) : null));
  const cart = own ?? shared.cart;
  /** Changes the cart being checked out: the delivery's own, or the shop's. */
  const setLines = (lines: typeof cart) => (own ? setOwn(lines) : putCart(ctx.system, lines));
  const deposit = order?.paid ?? 0;
  const fullPhoneAtStart = useCan('customers.phones');
  // What was typed for this same cart when the app locked (M1); a delivery starts from its order.
  const [draft] = useState(() => {
    const d = readDraft<CheckoutDraft>(ctx.system, order ? null : 'checkout');
    return d?.cart === cartKeys(cart) ? d : null;
  });
  const [restored, setRestored] = useState(draft !== null);
  const [form, setForm] = useState<CheckoutForm>(() =>
    order
      ? {
          ...emptyCheckoutForm(),
          name: order.customerName,
          phone: fullPhoneAtStart ? (order.customerPhone ?? '') : '',
        }
      : (draft?.form ?? emptyCheckoutForm()),
  );
  const [busy, setBusy] = useState(false);
  const asking = useRef(false);
  const rate = getRate(ctx);
  const totals = cartTotals(cart, rate);
  const isOwner = useActor()?.kind === 'owner';
  const policies = getPolicies(ctx);
  // The order's piece sells at its agreed price: its list price here, so not a discount.
  const priceOf = (id: number) =>
    order && id === order.productId ? order.price / order.quantity : getProduct(ctx, id)?.price;
  const discount = cartDiscount(cart, priceOf, policies);
  /** The owner's quick discount buttons (feature 10), each with what it takes off this sale. */
  const quick = policies.quickDiscounts
    .map((percent) => ({ percent, ...percentOff(cart, priceOf, percent) }))
    .filter((q) => q.total > 0);
  const toggleQuick = (q: (typeof quick)[number]) => {
    haptic.tap();
    // A quick discount and the rewards are never used together.
    setUseReward(false);
    setUseBirthday(false);
    setFriendChosen(false);
    setOfferChosen(false);
    setLines(hasPercentOff(cart, priceOf, q.percent) ? listPrices(cart, priceOf) : q.cart);
  };
  /** One way of paying chosen takes the place of a split one. */
  const set = <K extends keyof CheckoutForm>(k: K, v: CheckoutForm[K]) =>
    setForm((f) => ({ ...f, ...(k === 'method' ? { split: null } : {}), [k]: v }));

  const [picked, setPicked] = useState<Customer | null>(() => {
    const id = order?.customerId ?? draft?.pickedId;
    return id ? (getCustomer(ctx, id) ?? null) : null;
  });
  const [pointsText, setPointsText] = useState('');
  const [useReward, setUseReward] = useState(false);
  const [useBirthday, setUseBirthday] = useState(false);
  // Marketing (I4): the friend's first-purchase gift, a "we miss you" offer, gift memory.
  const [friendChosen, setFriendChosen] = useState(false);
  const [offerChosen, setOfferChosen] = useState(false);
  const [referrer, setReferrer] = useState<Customer | null>(null);
  const [giftForm, setGiftForm] = useState<GiftForm>(draft?.gift ?? emptyGiftForm);
  const [gender, setGender] = useState<Gender | null>(draft?.gender ?? null);
  const [showDetails, setShowDetails] = useState(false);
  const [details, setDetails] = useState<DetailsForm>(() => draft?.details ?? emptyDetailsForm());
  const [customerNotes, setCustomerNotes] = useState(draft?.customerNotes ?? '');
  useKeepDraft<CheckoutDraft>(
    ctx.system,
    order ? null : 'checkout',
    {
      cart: cartKeys(cart),
      form,
      pickedId: picked?.id,
      gift: giftForm,
      gender,
      details,
      customerNotes,
    },
    { ...emptyDraft(), cart: cartKeys(cart) },
  );
  const startOver = () => {
    const d = emptyDraft();
    setForm(d.form);
    setPicked(null);
    setReferrer(null);
    setGiftForm(d.gift);
    setGender(d.gender);
    setDetails(d.details);
    setCustomerNotes(d.customerNotes);
    setRestored(false);
  };
  const known = form.phone ? customerByPhone(ctx, form.phone) : undefined;
  const fullPhone = useCan('customers.phones');
  const suggestions = form.name && !known ? customerSuggestions(ctx, form.name, 4, fullPhone) : [];
  /** Someone who may not see the numbers picks a customer without the phone filling in. */
  const pick = (c: Customer) => {
    setPicked(c);
    setForm((f) => ({
      ...f,
      name: c.name,
      phone: fullPhone ? (c.phone ?? f.phone) : f.phone,
      area: c.area ?? f.area,
    }));
  };
  /** The registered customer this sale goes to: by phone, or the one picked by name. */
  const customer =
    known ??
    (picked && picked.name === form.name ? (getCustomer(ctx, picked.id) ?? undefined) : undefined);
  const customerId = customer?.id;
  const { rewards, loyalty, giftRules, marketing, friends, reward, gift, friend, offer } =
    useOffers(ctx, customerId, version);
  /**
   * A new customer may name who sent her (no purchase yet, nobody named before): a registered one
   * with no purchase, or a typed phone that matches nobody. A name alone may be an existing
   * customer, so it is not asked.
   */
  const asksReferrer =
    friends &&
    !order &&
    !friend &&
    (customerId ? firstPurchase(ctx, customerId) : !!phoneKey(form.phone) && !known);
  /** What the shop owes this customer (له رصيد), which a sale on credit uses up. */
  const customerCredit = customer ? Math.max(0, -balance(ctx, customer.id)) : 0;

  /** Sells; on a discount over the limits, asks the owner on the spot and sells again. */
  const sell = (
    extra: {
      discountReason?: string;
      approval?: string;
      birthdayApproval?: string;
      creditApproval?: string;
    } = {},
  ) => {
    const checked = detailsFromForm(details);
    if (!checked.ok) {
      haptic.error();
      setShowDetails(true);
      onFixCustomer?.();
      Alert.alert('لم يتم البيع', checked.message);
      return;
    }
    const saleDetails: SaleCustomerDetails = {
      ...(detailsTouched(details) ? checked.details : {}),
      gender: gender ?? undefined,
      notes: customerNotes || undefined,
    };
    setBusy(true);
    try {
      const r = checkout(ctx, {
        cart,
        paymentMethod: form.method,
        parts: form.split ?? undefined,
        customer: order
          ? {
              name: order.customerName,
              phone: order.customerPhone ?? undefined,
              area: form.area,
              details: saleDetails,
            }
          : {
              name: form.name || customer?.name,
              phone: form.phone || (customer?.phone ?? undefined),
              area: form.area,
              details: saleDetails,
            },
        orderId: order?.id,
        note: form.note,
        points: pointsUsed,
        reward: rewardOn,
        birthday: birthdayOn,
        friend: friendOnNow,
        offer: offerOnNow,
        referrerId: asksReferrer ? referrer?.id : undefined,
        gift: giftFromForm(giftForm) ?? undefined,
        ...extra,
      });
      if (!order) putCart(ctx.system, []);
      notifyDataChanged();
      haptic.success();
      onSold(r.saleId, Math.max(0, toPay), form.split ? null : form.method);
      return true;
    } catch (error) {
      setBusy(false);
      if (error instanceof CreditCodeNeeded && !asking.current) {
        asking.current = true;
        haptic.medium();
        askCode(ctx, 'credit', `بيع بالآجل لـ ${form.name.trim() || 'الزبونة'}`)
          .then((token) => {
            if (token) sell({ ...extra, creditApproval: token });
          })
          .finally(() => {
            asking.current = false;
          });
        return;
      }
      if (error instanceof BirthdayApprovalNeeded && !asking.current) {
        asking.current = true;
        haptic.medium();
        askOwner(ctx.system, 'birthday', error.message)
          .then((token) => {
            if (token) sell({ ...extra, birthdayApproval: token });
          })
          .finally(() => {
            asking.current = false;
          });
        return;
      }
      if (error instanceof ApprovalNeeded && !asking.current) {
        asking.current = true;
        askForDiscount(error, extra).finally(() => {
          asking.current = false;
        });
        return;
      }
      // Nothing was sold: stock is checked again here (it may have changed since it was added).
      haptic.error();
      if (error instanceof CheckoutError && error.problems.some((p) => p.kind === 'price')) {
        const update = (keepUnsure: boolean) =>
          setLines(
            updatePrices(
              cart,
              (id) => getProduct(ctx, id),
              (id) => {
                const s = getSet(ctx, id);
                return s ? setForCart(ctx, s) : undefined;
              },
              { keepUnsure },
            ),
          );
        // A cart kept from before the update can't tell an agreed price from an old one: ask.
        const unsure = error.problems.some((p) => p.kind === 'price' && p.unsure);
        Alert.alert('تغيّرت الأسعار', error.message, [
          { text: 'رجوع', style: 'cancel' },
          ...(unsure ? [{ text: 'إبقاء السعر المتفق عليه', onPress: () => update(true) }] : []),
          { text: 'تحديث الأسعار', onPress: () => update(false) },
        ]);
        return;
      }
      Alert.alert(
        'لم يتم البيع',
        error instanceof RuleError ? error.message : 'حدث خطأ غير متوقع، لم يُبَع أي شيء.',
      );
    }
  };

  const askForDiscount = async (e: ApprovalNeeded, extra: Parameters<typeof sell>[0] = {}) => {
    haptic.medium();
    const reason = await chooseReason(
      `سبب الخصم (${formatLyd(e.discount.total)})`,
      policies.discountReasons,
    );
    if (!reason) return;
    const approval = await askOwner(
      ctx.system,
      'discount',
      `${discountMessage(e.discount, policies)}\nالسبب: ${reason}`,
    );
    if (!approval) return;
    sell({ ...extra, discountReason: reason, approval });
  };

  const confirm = () => {
    const problem =
      checkoutProblem(form, cart) ??
      // The total changed after the split was made (a discount, points): it is made again.
      (splitOff ? 'تغيّر المبلغ: راجع تقسيم الدفع.' : null);
    if (problem) {
      haptic.error();
      Alert.alert('لم يتم البيع', problem);
      return;
    }
    // A reward ready and not used: ask once (G2, H1, I4). Not using the visit reward keeps it for
    // the next purchase; the birthday discount stays until the end of the birthday week; the
    // friend's gift and «نفتقدك» stay for another purchase. None is asked once one is on.
    const anyOn = rewardOn || birthdayOn || friendOnNow || offerOnNow;
    const canOffer = !!offerRules;
    const ready = [canReward, canBirthday, canFriend, canOffer].filter(Boolean).length;
    if (!anyOn && ready) {
      haptic.medium();
      Alert.alert(
        ready > 1
          ? 'لم يستخدم الزبون مكافآته؟'
          : canBirthday
            ? 'لم يستخدم الزبون خصم عيد الميلاد؟'
            : canFriend
              ? 'لم تُستخدم هدية الصديقة؟'
              : canOffer
                ? 'لم يُستخدم عرض «نفتقدك»؟'
                : 'لم يستخدم الزبون المكافأة؟',
        [
          canReward ? 'تبقى مكافأة الزيارة محفوظة للشراء القادم.' : null,
          canBirthday && gift ? `يبقى خصم عيد الميلاد متاحاً حتى ${windowEnd(gift)}.` : null,
          canFriend ? 'تبقى هدية الصديقة لشرائها القادم.' : null,
          canOffer && offer ? `يبقى عرض «نفتقدك» حتى ${formatDayKey(offer.expiresAt)}.` : null,
        ]
          .filter(Boolean)
          .join('\n'),
        [
          ...(canBirthday
            ? [{ text: `استخدام خصم عيد الميلاد ${giftRules.percent}%`, onPress: turnOnBirthday }]
            : []),
          ...(canReward
            ? [{ text: `استخدام مكافأة الزيارة ${rewards.percent}%`, onPress: turnOnReward }]
            : []),
          ...(canFriend
            ? [
                {
                  text: `استخدام هدية الصديقة ${marketing.friendPercent}%`,
                  onPress: () => withListPrices('هدية الصديقة', () => only('friend')),
                },
              ]
            : []),
          ...(canOffer && offer
            ? [
                {
                  text: `استخدام عرض «نفتقدك» ${offer.percent}%`,
                  onPress: () => withListPrices('عرض «نفتقدك»', () => only('offer')),
                },
              ]
            : []),
          { text: 'البيع بدونها', onPress: () => sell() },
        ],
      );
      return;
    }
    return sell();
  };

  const credit = creditOf(form);
  const use = creditUse(customerCredit, form.split?.credit || totals.total - deposit);
  /** Loyalty points (F3): what this customer may pay with on this sale (cash or card only). */
  // The visit reward (G2) comes off first; points then pay at most their share of what is left.
  const canReward = !!reward?.ready && totals.total >= rewards.minRewardSale;
  // A price changed after a reward was chosen (a discount) switches it off: never together.
  const rewardOn = useReward && canReward && discount.total === 0;
  const rewardOff = rewardOn ? rewardCart(cart, rewards).off : 0;
  const canBirthday = !!gift && !gift.used && totals.total >= giftRules.minSale;
  const birthdayOn = useBirthday && canBirthday && !rewardOn && discount.total === 0;
  const birthdayOff = birthdayOn ? rewardCart(cart, giftRules).off : 0;
  // Bring a friend (I4): her first purchase, once someone is named as who sent her.
  const friendRules = { percent: marketing.friendPercent, maxOff: Number.MAX_SAFE_INTEGER };
  const canFriend = !order && (!!friend?.ready || (asksReferrer && !!referrer));
  const friendOnNow = friendChosen && canFriend && !rewardOn && !birthdayOn && discount.total === 0;
  const friendOff = friendOnNow ? rewardCart(cart, friendRules).off : 0;
  // We miss you (I4): the owner's offer, with its cap.
  const offerRules = offer ? { percent: offer.percent, maxOff: offer.cap } : null;
  const offerOnNow =
    offerChosen && !!offerRules && !rewardOn && !birthdayOn && !friendOnNow && discount.total === 0;
  const offerOff = offerOnNow && offerRules ? rewardCart(cart, offerRules).off : 0;
  const afterReward = totals.total - rewardOff - birthdayOff - friendOff - offerOff;
  // Points pay only what is left after the deposit.
  const points =
    !credit && customer ? redeemable(ctx, customer.id, afterReward - deposit, loyalty) : null;
  const pointsUsed = points ? typedPoints(pointsText, points.points) : 0;
  const pointsPaid = pointsUsed * loyalty.pointValue;
  const toPay = afterReward - pointsPaid - deposit;
  const splitOff = form.split !== null && partsSum(form.split) !== toPay;
  /**
   * Rewards are never used with another discount (the owner's rule, H1): turning one on when a
   * price is below the list price asks to put the list prices back first.
   */
  function withListPrices(what: string, turnOn: () => void) {
    if (discount.total <= 0) return turnOn();
    const quickOnly = policies.quickDiscounts.some((p) => hasPercentOff(cart, priceOf, p));
    if (quickOnly) {
      setLines(listPrices(cart, priceOf));
      return turnOn();
    }
    haptic.medium();
    Alert.alert(
      `${what} لا يُجمع مع خصم آخر`,
      `في السلة خصم ${formatLyd(discount.total)} (سعر أقل من سعر القطعة). أرجع الأسعار الأصلية لاستخدامه؟`,
      [
        { text: 'إلغاء', style: 'cancel' },
        {
          text: 'رجوع للسعر الأصلي واستخدامه',
          onPress: () => {
            setLines(listPrices(cart, priceOf));
            turnOn();
          },
        },
      ],
    );
  }
  /** One reward a purchase: turning one on turns the others off. */
  function only(which: 'reward' | 'birthday' | 'friend' | 'offer' | null) {
    setUseReward(which === 'reward');
    setUseBirthday(which === 'birthday');
    setFriendChosen(which === 'friend');
    setOfferChosen(which === 'offer');
  }
  function turnOnReward() {
    withListPrices('مكافأة الزيارة', () => only('reward'));
  }
  function turnOnBirthday() {
    withListPrices('خصم عيد الميلاد', () => only('birthday'));
  }
  const toggleFriend = () => {
    haptic.tap();
    if (friendOnNow) return setFriendChosen(false);
    withListPrices('هدية الصديقة', () => only('friend'));
  };
  const toggleOffer = () => {
    haptic.tap();
    if (offerOnNow) return setOfferChosen(false);
    withListPrices('عرض «نفتقدك»', () => only('offer'));
  };
  const toggleReward = () => {
    haptic.tap();
    if (rewardOn) return setUseReward(false);
    turnOnReward();
  };
  const toggleBirthday = () => {
    haptic.tap();
    if (birthdayOn) return setUseBirthday(false);
    turnOnBirthday();
  };
  const setShare = (percent: number | 'max') => {
    if (!points) return;
    haptic.tap();
    const n =
      percent === 'max'
        ? points.points
        : pointsForShare(afterReward, percent, loyalty.pointValue, points.points);
    setPointsText(n > 0 ? String(n) : '');
  };
  /** Empties the customer: the sale goes on without one (iPad's panel). */
  const clearCustomer = () => {
    setForm((f) => ({ ...f, name: '', phone: '', area: '' }));
    setPicked(null);
    setReferrer(null);
    setGender(null);
    setDetails(emptyDetailsForm());
    setCustomerNotes('');
    setPointsText('');
    only(null);
  };
  return {
    ctx,
    order,
    cart,
    form,
    set,
    busy,
    rate,
    totals,
    isOwner,
    fullPhone,
    // Customer
    known,
    customer,
    customerCredit,
    suggestions,
    pick,
    clearCustomer,
    gender,
    setGender,
    showDetails,
    setShowDetails,
    details,
    setDetails,
    customerNotes,
    setCustomerNotes,
    asksReferrer,
    referrer,
    nameReferrer: (c: Customer | null) => {
      setReferrer(c);
      if (!c) setFriendChosen(false);
    },
    giftForm,
    setGiftForm,
    credit,
    use,
    // Discounts and rewards, one at a time
    discount,
    quick: quick.map((q) => ({ ...q, on: hasPercentOff(cart, priceOf, q.percent) })),
    toggleQuick,
    rewards,
    reward,
    canReward,
    rewardOn,
    rewardOff,
    toggleReward,
    giftRules,
    birthday: gift,
    canBirthday,
    birthdayOn,
    birthdayOff,
    toggleBirthday,
    friendPercent: marketing.friendPercent,
    canFriend,
    friendOnNow,
    friendOff,
    toggleFriend,
    offerRules,
    offerOnNow,
    offerOff,
    toggleOffer,
    /** What each one takes off this cart. */
    offOf: (rules: { percent: number; maxOff: number }) => rewardCart(cart, rules).off,
    friendRules,
    // Money
    deposit,
    afterReward,
    points,
    pointsText,
    setPointsText,
    pointsUsed,
    pointsPaid,
    pointValue: loyalty.pointValue,
    setShare,
    toPay: Math.max(0, toPay),
    /** The parts no longer add up to what is due. */
    splitOff,
    /** The parts chosen (M4): one way only is a normal payment. */
    setSplit: (parts: PaidParts) => {
      const ways = paidWays(parts);
      setForm((f) =>
        ways.length > 1
          ? { ...f, split: parts }
          : { ...f, split: null, method: ways[0] ?? f.method },
      );
    },
    // What was typed before the app locked
    restored,
    startOver,
    confirm: () => once(confirm),
  };
}

export type Checkout = ReturnType<typeof useCheckout>;
