import { Stack } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';

import {
  Button,
  Card,
  DraftNotice,
  EmptyState,
  FormHeader,
  KEYBOARD_GAP,
  Segmented,
  Text,
  TextField,
} from '@/components';
import { PAYMENT_LABELS, PAYMENT_METHODS, type PaymentMethod } from '@/domain/checkout';
import type { Ctx } from '@/domain/context';
import { shownName } from '@/domain/customers';
import { partsText } from '@/domain/payment-parts';
import type { Order } from '@/domain/orders';
import { CustomerCard } from '@/features/customers/customer-card';
import { formatLyd, formatRate, formatUsd } from '@/lib/money';
import { haptic } from '@/lib/haptics';
import { spacing, useTheme } from '@/theme';

import { GiftMemory } from './checkout-extras';
import { CustomerFields, DiscountChoices, PointsChoice, RewardLines } from './checkout-parts';
import { SplitFields, SplitRow, useSplit } from './split-payment';
import { useCheckout, type Checkout } from './use-checkout';

/**
 * Checkout as a sheet: how the customer pays, who the customer is (found by phone first, then
 * name, or added), a note, and the totals in LYD and USD. A credit sale needs a name or phone.
 * On iPad a sale is paid inside the cart panel instead (sale-panel), and only a deposit order's
 * delivery opens here.
 */
export function CheckoutView({
  ctx,
  order,
  onCancel,
  onSold,
}: {
  ctx: Ctx;
  /** Delivering this deposit order (I2), see useCheckout. */
  order?: Order;
  onCancel: () => void;
  onSold: (saleId: number) => void;
}) {
  const { colors } = useTheme();
  const c = useCheckout({ ctx, order, onSold });
  const [splitting, setSplitting] = useState(false);
  const { cart, form, customer, credit, use, totals, deposit, pointsPaid } = c;

  if (cart.length === 0) {
    return (
      <>
        <Stack.Title>{order ? 'تسليم الطلب' : 'إتمام البيع'}</Stack.Title>
        <Stack.Toolbar placement="left">
          <Stack.Toolbar.Button onPress={onCancel}>رجوع</Stack.Toolbar.Button>
        </Stack.Toolbar>
        {order ? (
          <EmptyState icon="shippingbox" title="قطعة الطلب غير موجودة" />
        ) : (
          <EmptyState icon="cart" title="السلة فارغة" message="أضف قطعاً من شاشة البيع أولاً." />
        )}
      </>
    );
  }

  if (splitting) return <SplitSheet c={c} onDone={() => setSplitting(false)} />;

  return (
    <>
      <FormHeader
        title={
          order
            ? `تسليم ${order.kind === 'hold' ? 'الحجز' : 'الطلب'} رقم ${order.id}`
            : 'إتمام البيع'
        }
        onCancel={onCancel}
        onSave={c.confirm}
        cancelLabel="رجوع"
      />
      <KeyboardAwareScrollView
        bottomOffset={KEYBOARD_GAP}
        style={{ flex: 1, backgroundColor: colors.background }}
        contentContainerStyle={{ padding: spacing.md, gap: spacing.md }}
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled">
        {c.restored ? (
          <DraftNotice note="المكافآت والنقاط تُختار من جديد." onClear={c.startOver} />
        ) : null}
        <Card>
          <Text variant="subhead" tone="secondary">
            طريقة الدفع
          </Text>
          <Segmented<PaymentMethod>
            options={PAYMENT_METHODS.map((m) => ({ value: m, label: PAYMENT_LABELS[m] }))}
            value={form.method}
            onChange={(m) => c.set('method', m)}
            testID="checkout-method"
          />
          <SplitRow c={c} onPress={() => setSplitting(true)} />
          {credit && !use ? (
            <Text variant="caption" tone="warning">
              البيع الآجل يُسجَّل ديناً على الزبون: اكتب اسمه أو رقم هاتفه.
            </Text>
          ) : null}
        </Card>

        {order ? (
          <Card testID="checkout-order">
            <Text variant="subhead" tone="secondary">
              {`${order.kind === 'hold' ? 'الحجز' : 'الطلب'} رقم ${order.id} لـ`}
            </Text>
            {customer ? (
              <CustomerCard ctx={ctx} customer={customer} testID="checkout-known" />
            ) : (
              <Text variant="headline">{shownName(order.customerName, c.fullPhone)}</Text>
            )}
            {use ? (
              <Text variant="bodyStrong" tone="accent" testID="checkout-credit">
                {`له رصيد ${formatLyd(c.customerCredit)}${credit ? ` • يُخصم منه ${formatLyd(use.used)}` : ''}`}
              </Text>
            ) : null}
          </Card>
        ) : (
          <Card>
            <Text variant="subhead" tone="secondary">
              {credit ? 'الزبون (مطلوب)' : 'الزبون (اختياري)'}
            </Text>
            <CustomerFields c={c} />
            <GiftMemory value={c.giftForm} onChange={c.setGiftForm} />
            <Text variant="caption" tone="secondary">
              يُبحث عن الزبون برقم الهاتف أولاً ثم بالاسم، ويُضاف تلقائياً إن كان جديداً.
            </Text>
          </Card>
        )}

        <Card>
          <TextField
            label="ملاحظة"
            value={form.note}
            onChangeText={(t) => c.set('note', t)}
            placeholder="اختياري"
            testID="checkout-note"
          />
        </Card>

        <Card>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text variant="subhead" tone="secondary">
              {`${totals.pieces} قطعة • ${form.split ? partsText(form.split) : PAYMENT_LABELS[form.method]}`}
            </Text>
            <Text variant="subhead" tone="secondary" testID="checkout-usd">
              {`${formatUsd(totals.usd)} (${formatRate(c.rate)})`}
            </Text>
          </View>
          <DiscountChoices c={c} />
          <RewardLines c={c} />
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text variant="headline">المجموع</Text>
            <Text variant="title" tone="accent" testID="checkout-total">
              {formatLyd(c.afterReward)}
            </Text>
          </View>
          <PointsChoice c={c} />
          {deposit > 0 ? (
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text variant="subhead" tone="accent">
                العربون المدفوع
              </Text>
              <Text variant="subhead" tone="accent" testID="checkout-deposit">
                {`− ${formatLyd(deposit)}`}
              </Text>
            </View>
          ) : null}
          {pointsPaid > 0 ? (
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text variant="subhead" tone="secondary">
                مدفوع بالنقاط
              </Text>
              <Text variant="subhead" tone="secondary" testID="checkout-points-paid">
                {`− ${formatLyd(pointsPaid)}`}
              </Text>
            </View>
          ) : null}
          {c.splitOff ? (
            <Button
              title="تغيّر المبلغ: راجع التقسيم"
              icon="arrow.triangle.branch"
              size="lg"
              fullWidth
              onPress={() => setSplitting(true)}
              testID="checkout-split-again"
            />
          ) : (
            <Button
              title={`${order ? 'تأكيد التسليم' : 'تأكيد البيع'} • ${formatLyd(c.toPay)}`}
              icon="checkmark.circle.fill"
              size="lg"
              fullWidth
              loading={c.busy}
              onPress={c.confirm}
              testID="checkout-confirm"
            />
          )}
        </Card>
      </KeyboardAwareScrollView>
    </>
  );
}

/** Splitting the payment, in place of the sheet's fields until it is done (M4). */
function SplitSheet({ c, onDone }: { c: Checkout; onDone: () => void }) {
  const { colors } = useTheme();
  const split = useSplit(c);
  const use = () => {
    if (!split.even) return haptic.error();
    c.setSplit(split.parts);
    onDone();
  };
  return (
    <>
      <FormHeader title="تقسيم الدفع" onCancel={onDone} onSave={use} cancelLabel="رجوع" />
      <ScrollView
        style={{ flex: 1, backgroundColor: colors.surface }}
        contentContainerStyle={{ padding: spacing.md, gap: spacing.md }}
        contentInsetAdjustmentBehavior="automatic">
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm }}>
          <View style={{ flexShrink: 1 }}>
            <Text variant="headline">المطلوب</Text>
            <Text
              variant="bodyStrong"
              tone={split.warn ? 'warning' : 'accent'}
              accessibilityLiveRegion="polite"
              testID="split-left">
              {split.status}
            </Text>
          </View>
          <Text variant="title" tone="accent">
            {formatLyd(c.toPay)}
          </Text>
        </View>
        <SplitFields split={split} />
        <Button
          title="اعتماد التقسيم"
          icon="checkmark.circle.fill"
          size="lg"
          fullWidth
          disabled={!split.even}
          onPress={use}
          testID="split-use"
        />
      </ScrollView>
    </>
  );
}
