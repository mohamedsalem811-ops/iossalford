import { useState } from 'react';
import { Alert, ScrollView, View } from 'react-native';

import { Appear, Button, EmptyState, Icon, Text } from '@/components';
import { PAYMENT_LABELS } from '@/domain/checkout';
import type { Ctx } from '@/domain/context';
import { shownName } from '@/domain/customers';
import { receiptForSale } from '@/domain/receipts';
import { getSale } from '@/domain/sales';
import { ThanksButton } from '@/features/marketing/thanks-button';
import { receiptDoc } from '@/features/receipts/model';
import { formatLyd } from '@/lib/money';
import { printReceipt, shareReceipt } from '@/receipts/output';
import { useCan } from '@/staff/use-can';
import { radius, spacing, useTheme } from '@/theme';

/**
 * iPad (M2): the sale just made, in the cart's place: its total and the change to give back, its
 * receipt printed or shared (WhatsApp) straight away or opened, and the next sale.
 */
export function SoldPanel({
  ctx,
  saleId,
  change,
  onNewSale,
  onReceipt,
}: {
  ctx: Ctx;
  saleId: number;
  /** Cash to give back, 0 for none. */
  change: number;
  onNewSale: () => void;
  onReceipt: (receiptId: number) => void;
}) {
  const { colors } = useTheme();
  const fullNames = useCan('customers.phones');
  const [sale] = useState(() => getSale(ctx, saleId));
  const [busy, setBusy] = useState<'print' | 'share' | null>(null);
  if (!sale) return <EmptyState icon="cart" title="البيع غير موجود" />;

  const receipt = receiptForSale(ctx, saleId);
  const output = async (kind: 'print' | 'share') => {
    // Read again: it may have been edited in the studio since.
    const r = receiptForSale(ctx, saleId);
    if (!r || busy) return;
    setBusy(kind);
    try {
      await (kind === 'print' ? printReceipt : shareReceipt)(receiptDoc(r));
    } catch {
      Alert.alert('تعذّر إنشاء ملف الإيصال', 'حاول مرة أخرى.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.surface }}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: spacing.md, gap: spacing.ms }}>
        <View style={{ alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.md }}>
          <Appear kind="pop">
            <Icon name="checkmark.circle.fill" size={64} color={colors.accent} />
          </Appear>
          <Text variant="title" center accessibilityRole="header" testID="sold-title">
            تم البيع بنجاح
          </Text>
          <Text variant="hero" tone="accent" center testID="sold-total">
            {formatLyd(sale.total)}
          </Text>
          <Text variant="subhead" tone="secondary" center>
            {[
              PAYMENT_LABELS[sale.paymentMethod],
              sale.customerName ? shownName(sale.customerName, fullNames) : null,
              receipt ? `إيصال ${receipt.receiptNo}` : null,
            ]
              .filter(Boolean)
              .join(' • ')}
          </Text>
          {change > 0 ? (
            <View
              style={{
                paddingHorizontal: spacing.md,
                paddingVertical: spacing.sm,
                borderRadius: radius.full,
                backgroundColor: colors.accentSoft,
              }}>
              <Text variant="headline" tone="accent" testID="sold-change">
                {`الباقي له ${formatLyd(change)}`}
              </Text>
            </View>
          ) : null}
        </View>
        {receipt ? (
          <>
            <View style={{ flexDirection: 'row', gap: spacing.sm }}>
              <View style={{ flex: 1 }}>
                <Button
                  title="طباعة"
                  icon="printer"
                  variant="secondary"
                  fullWidth
                  loading={busy === 'print'}
                  onPress={() => output('print')}
                  testID="sold-print"
                />
              </View>
              <View style={{ flex: 1 }}>
                <Button
                  title="مشاركة"
                  icon="square.and.arrow.up"
                  variant="secondary"
                  fullWidth
                  loading={busy === 'share'}
                  onPress={() => output('share')}
                  testID="sold-share"
                />
              </View>
            </View>
            <Button
              title="فتح الإيصال أو تعديله"
              icon="doc.text"
              variant="secondary"
              fullWidth
              onPress={() => onReceipt(receipt.id)}
              testID="sold-show-receipt"
            />
          </>
        ) : null}
        <ThanksButton
          ctx={ctx}
          saleId={sale.id}
          customerId={sale.customerId}
          testID="sold-thanks"
        />
      </ScrollView>
      <View style={{ padding: spacing.md, borderTopWidth: 1, borderTopColor: colors.separator }}>
        <Button
          title="بيعة جديدة"
          icon="cart.badge.plus"
          size="lg"
          fullWidth
          onPress={onNewSale}
          testID="sold-new-sale"
        />
      </View>
    </View>
  );
}
