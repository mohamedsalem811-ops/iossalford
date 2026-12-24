import { useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';

import { Button, DraftNotice, FilterChip, Icon, KEYBOARD_GAP, Text, TextField } from '@/components';
import { cartPieces } from '@/domain/cart';
import { PAYMENT_LABELS, PAYMENT_METHODS } from '@/domain/checkout';
import type { Ctx } from '@/domain/context';
import { listCustomers, shownName, shownPhone } from '@/domain/customers';
import { customerStats } from '@/domain/customer-stats';
import { rewardStatus } from '@/domain/visit-reward';
import { visitsText } from '@/features/customers/model';
import { sanitize } from '@/lib/digits';
import { haptic } from '@/lib/haptics';
import { formatDinars, formatLyd, formatUsd, lydToUsd } from '@/lib/money';
import { useCart } from '@/state/cart';
import { useRead } from '@/state/data-events';
import { radius, spacing, touchTarget, useTheme } from '@/theme';

import { CartView } from './cart-view';
import { GiftMemory } from './checkout-extras';
import {
  CreditUse,
  CustomerFields,
  DiscountChoices,
  PointsChoice,
  RewardLines,
} from './checkout-parts';
import { cashSuggestions } from './model';
import { SoldPanel } from './sold-panel';
import { SplitFields, SplitRow, useSplit } from './split-payment';
import { useCheckout, type Checkout } from './use-checkout';

type Step = 'cart' | 'pay' | 'split' | 'customer' | 'more';
type Sold = { id: number; change: number };

/**
 * iPad (M2): the whole sale in the panel beside the products, which stay in view: the cart, then
 * how it is paid, the customer and the note when needed, and the sold sale with its receipt. A
 * piece tapped at any point goes into the cart: after a sale it begins the next one.
 */
export function SalePanel({
  ctx,
  onReceipt,
}: {
  ctx: Ctx;
  /** Opens a receipt in the receipt studio. */
  onReceipt: (receiptId: number) => void;
}) {
  const { cart } = useCart(ctx.system);
  const [sold, setSold] = useState<Sold | null>(null);
  // The next sale has begun: the one just sold is not shown again.
  if (sold && cart.length > 0) setSold(null);
  if (cart.length > 0) return <OpenSale ctx={ctx} onSold={setSold} />;
  if (sold)
    return (
      <SoldPanel
        key={sold.id}
        ctx={ctx}
        saleId={sold.id}
        change={sold.change}
        onNewSale={() => setSold(null)}
        onReceipt={onReceipt}
      />
    );
  return <CartView ctx={ctx} embedded onCheckout={() => {}} />;
}

/** A sale being made. It keeps what was chosen (customer, payment) between the cart and paying. */
function OpenSale({ ctx, onSold }: { ctx: Ctx; onSold: (sold: Sold) => void }) {
  const [cash, setCash] = useState<number | null>(null);
  const [step, setStep] = useState<Step | null>(null);
  const c = useCheckout({
    ctx,
    onSold: (id, paid, method) =>
      onSold({ id, change: method === 'cash' ? changeOf(cash, paid) : 0 }),
    onFixCustomer: () => setStep('customer'),
  });
  // A piece added or removed while paying: back to the cart, to see it.
  const pieces = cartPieces(c.cart);
  const [seen, setSeen] = useState(pieces);
  if (pieces !== seen) {
    setSeen(pieces);
    setStep('cart');
  }
  // What was typed before the app locked is on the payment step.
  const at = step ?? (c.restored ? 'pay' : 'cart');
  if (at === 'pay')
    return <PayStep c={c} pieces={pieces} cash={cash} onCash={setCash} onStep={setStep} />;
  if (at === 'split') return <SplitStep c={c} onDone={() => setStep('pay')} />;
  if (at === 'customer') return <CustomerStep c={c} onDone={() => setStep('pay')} />;
  if (at === 'more') return <MoreStep c={c} onDone={() => setStep('pay')} />;
  return <CartView ctx={ctx} embedded onCheckout={() => setStep('pay')} />;
}

/** The change for the sum handed over; a sum chosen before the total changed no longer counts. */
const changeOf = (cash: number | null, total: number) =>
  cash !== null && cashSuggestions(total).includes(cash) ? cash - total : 0;

function PayStep({
  c,
  pieces,
  cash,
  onCash,
  onStep,
}: {
  c: Checkout;
  pieces: number;
  cash: number | null;
  onCash: (sum: number) => void;
  onStep: (step: Step) => void;
}) {
  const { colors } = useTheme();
  const { form, customer, credit, toPay } = c;
  const named = !!(customer || form.name.trim() || form.phone.trim());
  const change = changeOf(cash, toPay);
  const off =
    c.discount.total + c.rewardOff + c.birthdayOff + c.friendOff + c.offerOff + c.pointsPaid;
  const hasDiscounts =
    off > 0 ||
    c.quick.length > 0 ||
    !!c.points ||
    !!c.reward?.ready ||
    !!c.birthday ||
    c.canFriend ||
    !!c.offerRules;
  return (
    <PanelStep
      title="الدفع"
      back="السلة"
      onBack={() => onStep('cart')}
      side={`عدد القطع: ${pieces}`}
      footer={
        <>
          <ToPay c={c} />
          {c.splitOff ? (
            <Button
              title="تغيّر المبلغ: راجع التقسيم"
              icon="arrow.triangle.branch"
              size="lg"
              fullWidth
              onPress={() => onStep('split')}
              testID="checkout-split-again"
            />
          ) : credit && !named ? (
            <Button
              title={form.split ? 'اختر الزبون للجزء الآجل' : 'اختر الزبون للبيع الآجل'}
              icon="person.crop.circle.badge.plus"
              size="lg"
              fullWidth
              onPress={() => onStep('customer')}
              testID="checkout-need-customer"
            />
          ) : (
            <Button
              title="تأكيد البيع"
              icon="checkmark.circle.fill"
              size="lg"
              fullWidth
              loading={c.busy}
              onPress={c.confirm}
              testID="checkout-confirm"
            />
          )}
        </>
      }>
      {c.restored ? (
        <DraftNotice note="المكافآت والنقاط تُختار من جديد." onClear={c.startOver} />
      ) : null}
      <View style={{ flexDirection: 'row', gap: spacing.sm }} testID="checkout-method">
        {PAYMENT_METHODS.map((m) => {
          const on = !form.split && form.method === m;
          return (
            <Pressable
              key={m}
              accessibilityRole="button"
              accessibilityLabel={PAYMENT_LABELS[m]}
              accessibilityState={{ selected: on }}
              onPress={() => {
                haptic.tap();
                c.set('method', m);
              }}
              testID={`checkout-method-${m}`}
              style={({ pressed }) => ({
                flex: 1,
                height: 56,
                paddingHorizontal: spacing.xs,
                borderRadius: radius.lg,
                borderCurve: 'continuous',
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: on ? colors.accent : colors.background,
                opacity: pressed ? 0.75 : 1,
              })}>
              <Text
                variant="headline"
                numberOfLines={1}
                adjustsFontSizeToFit
                style={{ color: on ? colors.onAccent : colors.text }}>
                {PAYMENT_LABELS[m]}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <SplitRow c={c} onPress={() => onStep('split')} />
      {!form.split && form.method === 'cash' && toPay > 0 ? (
        <Block testID="checkout-cash">
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm }}>
            <Text variant="subhead" tone="secondary">
              استلمت من الزبون
            </Text>
            <Text variant="bodyStrong" testID="checkout-change">
              {change > 0 ? `الباقي له ${formatLyd(change)}` : 'بدون باقٍ'}
            </Text>
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
            {cashSuggestions(toPay).map((sum) => (
              <FilterChip
                key={sum}
                label={formatDinars(sum)}
                selected={sum === toPay + change}
                onPress={() => {
                  haptic.tap();
                  onCash(sum);
                }}
                testID={`checkout-cash-${sum / 1000}`}
              />
            ))}
          </View>
        </Block>
      ) : null}
      <PanelRow
        icon="person"
        title={
          customer
            ? shownName(customer.name, c.fullPhone)
            : form.name.trim() || form.phone.trim() || 'إضافة زبون'
        }
        subtitle={
          customer
            ? (shownPhone(customer.phone, c.fullPhone) ?? 'زبون مسجّل')
            : named
              ? 'زبون جديد'
              : credit
                ? form.split
                  ? 'مطلوب للجزء الآجل'
                  : 'مطلوب للبيع الآجل'
                : 'اختياري'
        }
        warn={credit && !named}
        onPress={() => onStep('customer')}
        testID="checkout-customer"
      />
      {c.use ? (
        <Block>
          <CreditUse c={c} />
        </Block>
      ) : null}
      {hasDiscounts ? (
        <Block testID="checkout-discounts">
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.ms }}>
            <Badge icon="tag" />
            <Text variant="bodyStrong" style={{ flex: 1 }}>
              الخصومات
            </Text>
            <Text variant="bodyStrong" tone="accent">
              {off > 0 ? `− ${formatLyd(off)}` : 'بدون خصم'}
            </Text>
          </View>
          <DiscountChoices c={c} short />
          <RewardLines c={c} />
          <PointsChoice c={c} />
        </Block>
      ) : null}
      <PanelRow
        icon="note.text"
        title="ملاحظة أو هدية"
        subtitle={[form.note.trim(), c.giftForm.open ? 'هدية: نذكّرها السنة القادمة' : '']
          .filter(Boolean)
          .join(' • ')}
        onPress={() => onStep('more')}
        testID="checkout-more"
      />
    </PanelStep>
  );
}

/** More than one way of paying (M4): the parts must add up to what is due. */
function SplitStep({ c, onDone }: { c: Checkout; onDone: () => void }) {
  const split = useSplit(c);
  return (
    <PanelStep
      title="تقسيم الدفع"
      back="الدفع"
      onBack={onDone}
      footer={
        <>
          <ToPay c={c} note={{ text: split.status, warn: split.warn }} />
          <Button
            title="اعتماد التقسيم"
            icon="checkmark.circle.fill"
            size="lg"
            fullWidth
            disabled={!split.even}
            onPress={() => {
              c.setSplit(split.parts);
              onDone();
            }}
            testID="split-use"
          />
        </>
      }>
      <SplitFields split={split} />
    </PanelStep>
  );
}

const MOST_FOUND = 8;

/** The customer: found by phone or name in one field, then their card and details. */
function CustomerStep({ c, onDone }: { c: Checkout; onDone: () => void }) {
  const [search, setSearch] = useState('');
  // Their card and fields: a customer already chosen, or a new one being typed.
  const [editing, setEditing] = useState(!!(c.customer || c.form.name || c.form.phone));
  const text = search.trim();
  const { ctx, fullPhone, rewards } = c;
  const found = useRead(() =>
    text.length < 2
      ? []
      : listCustomers(ctx, text, fullPhone)
          .slice(0, MOST_FOUND)
          .map((customer) => ({
            customer,
            visits: customerStats(ctx, customer.id, rewards).visits,
            ready: !!rewardStatus(ctx, customer.id, rewards)?.ready,
          })),
  );
  /** What was typed becomes the new customer's phone or name. */
  const addNew = () => {
    const digits = sanitize(text, 'phone');
    const isPhone = digits.length >= 3 && !/[^\d\s+٠-٩۰-۹-]/.test(text);
    if (text) c.set(isPhone ? 'phone' : 'name', isPhone ? digits : text);
    setEditing(true);
  };
  const without = () => {
    c.clearCustomer();
    onDone();
  };
  if (editing)
    return (
      <PanelStep
        title="الزبون"
        back="الدفع"
        onBack={onDone}
        footer={
          <>
            <Button
              title="تم"
              size="lg"
              fullWidth
              onPress={onDone}
              testID="checkout-customer-done"
            />
            <Button
              title="تغيير الزبون"
              variant="ghost"
              size="sm"
              onPress={() => {
                c.clearCustomer();
                setSearch('');
                setEditing(false);
              }}
              testID="checkout-customer-change"
            />
          </>
        }>
        <CustomerFields c={c} />
      </PanelStep>
    );
  return (
    <PanelStep
      title="الزبون"
      back="الدفع"
      onBack={onDone}
      footer={
        <>
          <ToPay c={c} />
          <Button
            title="المتابعة بدون زبون"
            variant="secondary"
            size="lg"
            fullWidth
            onPress={without}
            testID="checkout-customer-none"
          />
        </>
      }>
      <TextField
        label="رقم الهاتف أو الاسم"
        value={search}
        onChangeText={setSearch}
        placeholder={fullPhone ? 'اكتب للبحث' : 'الاسم أو الرقم كاملاً'}
        autoFocus
        testID="checkout-customer-search"
      />
      {found.map(({ customer, visits, ready }) => (
        <PanelRow
          key={customer.id}
          icon="person"
          title={shownName(customer.name, fullPhone)}
          subtitle={[shownPhone(customer.phone, fullPhone), visitsText(visits)]
            .filter(Boolean)
            .join(' • ')}
          value={ready ? 'له مكافأة' : undefined}
          onPress={() => {
            haptic.tap();
            c.pick(customer);
            onDone();
          }}
          testID={`checkout-customer-${customer.id}`}
        />
      ))}
      <PanelRow
        icon="plus"
        title="زبون جديد"
        subtitle="الاسم والهاتف فقط، والباقي اختياري"
        onPress={addNew}
        testID="checkout-customer-new"
      />
    </PanelStep>
  );
}

/** The note on the sale, and a gift to remember next year. */
function MoreStep({ c, onDone }: { c: Checkout; onDone: () => void }) {
  return (
    <PanelStep
      title="ملاحظة أو هدية"
      back="الدفع"
      onBack={onDone}
      footer={
        <Button title="تم" size="lg" fullWidth onPress={onDone} testID="checkout-more-done" />
      }>
      <TextField
        label="ملاحظة"
        value={c.form.note}
        onChangeText={(t) => c.set('note', t)}
        placeholder="اختياري"
        testID="checkout-note"
      />
      <GiftMemory value={c.giftForm} onChange={c.setGiftForm} />
    </PanelStep>
  );
}

/** What is left to pay, in dinars and dollars (or with a note instead), above a step's button. */
function ToPay({ c, note }: { c: Checkout; note?: { text: string; warn: boolean } }) {
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: spacing.sm,
      }}>
      <View style={{ flexShrink: 1 }}>
        <Text variant="headline">المطلوب</Text>
        {note ? (
          <Text
            variant="bodyStrong"
            tone={note.warn ? 'warning' : 'accent'}
            numberOfLines={2}
            accessibilityLiveRegion="polite"
            testID="split-left">
            {note.text}
          </Text>
        ) : (
          <Text variant="caption" tone="secondary" testID="checkout-usd">
            {formatUsd(lydToUsd(c.toPay, c.rate))}
          </Text>
        )}
      </View>
      <Text
        variant="hero"
        tone="accent"
        numberOfLines={1}
        adjustsFontSizeToFit
        style={{ flexShrink: 1 }}
        testID="checkout-total">
        {formatLyd(c.toPay)}
      </Text>
    </View>
  );
}

/** One step of the panel: where back leads, its title, what scrolls, and what stays at the end. */
function PanelStep({
  title,
  back,
  onBack,
  side,
  footer,
  children,
}: {
  title: string;
  back: string;
  onBack: () => void;
  side?: string;
  footer: ReactNode;
  children: ReactNode;
}) {
  const { colors } = useTheme();
  return (
    <View style={{ flex: 1, backgroundColor: colors.surface }}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: spacing.sm,
          paddingHorizontal: spacing.md,
          paddingTop: spacing.md,
          paddingBottom: spacing.xs,
        }}>
        <Pressable
          onPress={() => {
            haptic.tap();
            onBack();
          }}
          accessibilityRole="button"
          accessibilityLabel={`رجوع إلى ${back}`}
          testID="checkout-back"
          style={({ pressed }) => ({
            minHeight: touchTarget,
            flexDirection: 'row',
            alignItems: 'center',
            gap: spacing.xs,
            paddingHorizontal: spacing.ms,
            borderRadius: radius.full,
            backgroundColor: colors.accentSoft,
            opacity: pressed ? 0.7 : 1,
          })}>
          <Icon name="chevron.backward" size={14} color={colors.accent} weight="semibold" />
          <Text variant="bodyStrong" tone="accent">
            {back}
          </Text>
        </Pressable>
        <Text
          variant="title"
          accessibilityRole="header"
          numberOfLines={1}
          adjustsFontSizeToFit
          style={{ flex: 1 }}>
          {title}
        </Text>
        {side ? (
          <Text variant="caption" tone="secondary">
            {side}
          </Text>
        ) : null}
      </View>
      <KeyboardAwareScrollView
        bottomOffset={KEYBOARD_GAP}
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: spacing.md, gap: spacing.ms }}
        keyboardShouldPersistTaps="handled">
        {children}
      </KeyboardAwareScrollView>
      <View
        style={{
          alignItems: 'stretch',
          gap: spacing.sm,
          padding: spacing.md,
          borderTopWidth: 1,
          borderTopColor: colors.separator,
        }}>
        {footer}
      </View>
    </View>
  );
}

/** A soft block inside the white panel. */
function Block({ children, testID }: { children: ReactNode; testID?: string }) {
  const { colors } = useTheme();
  return (
    <View
      testID={testID}
      style={{
        gap: spacing.sm,
        padding: spacing.ms,
        borderRadius: radius.lg,
        borderCurve: 'continuous',
        backgroundColor: colors.background,
      }}>
      {children}
    </View>
  );
}

function Badge({ icon }: { icon: React.ComponentProps<typeof Icon>['name'] }) {
  const { colors } = useTheme();
  return (
    <View
      style={{
        width: 34,
        height: 34,
        borderRadius: 10,
        borderCurve: 'continuous',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: colors.accentSoft,
      }}>
      <Icon name={icon} size={17} color={colors.accent} />
    </View>
  );
}

/** A row of the panel that opens a step, or picks what it names. */
export function PanelRow({
  icon,
  title,
  subtitle,
  value,
  warn = false,
  onPress,
  testID,
}: {
  icon: React.ComponentProps<typeof Icon>['name'];
  title: string;
  subtitle?: string;
  value?: string;
  warn?: boolean;
  onPress: () => void;
  testID?: string;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={[title, subtitle, value].filter(Boolean).join('، ')}
      testID={testID}
      style={({ pressed }) => ({
        minHeight: 58,
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.ms,
        paddingHorizontal: spacing.ms,
        paddingVertical: spacing.sm,
        borderRadius: radius.lg,
        borderCurve: 'continuous',
        backgroundColor: colors.background,
        opacity: pressed ? 0.7 : 1,
      })}>
      <Badge icon={icon} />
      <View style={{ flex: 1 }}>
        <Text variant="bodyStrong" numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text variant="caption" tone={warn ? 'warning' : 'secondary'} numberOfLines={2}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {value ? (
        <Text variant="caption" tone="accent">
          {value}
        </Text>
      ) : null}
      <Icon name="chevron.forward" size={13} color={colors.chevron} weight="semibold" />
    </Pressable>
  );
}
