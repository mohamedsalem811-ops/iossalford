import { Stack } from 'expo-router';
import { View } from 'react-native';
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
import type { Order } from '@/domain/orders';
import { CustomerCard } from '@/features/customers/customer-card';
import { formatLyd, formatRate, formatUsd } from '@/lib/money';
import { spacing, useTheme } from '@/theme';

import { GiftMemory } from './checkout-extras';
import { CustomerFields, DiscountChoices, PointsChoice, RewardLines } from './checkout-parts';
import { useCheckout } from './use-checkout';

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
              {`${totals.pieces} قطعة • ${PAYMENT_LABELS[form.method]}`}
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
          <Button
            title={`${order ? 'تأكيد التسليم' : 'تأكيد البيع'} • ${formatLyd(c.toPay)}`}
            icon="checkmark.circle.fill"
            size="lg"
            fullWidth
            loading={c.busy}
            onPress={c.confirm}
            testID="checkout-confirm"
          />
        </Card>
      </KeyboardAwareScrollView>
    </>
  );
}
