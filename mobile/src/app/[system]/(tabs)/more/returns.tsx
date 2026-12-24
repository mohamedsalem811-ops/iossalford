import { FlashList } from '@shopify/flash-list';
import { router, Stack, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActionSheetIOS, Alert, Pressable, View } from 'react-native';

import { Badge, EmptyState, Text } from '@/components';
import { backText } from '@/domain/payment-parts';
import {
  deleteReturn,
  getSaleLine,
  listReturns,
  REFUND_METHOD_LABELS,
  REFUND_METHODS,
  returnMonths,
  returnsSummary,
  type RefundMethod,
  type ReturnRecord,
} from '@/domain/sales';
import { chargeReturn, returnCharge, waiveCharge } from '@/domain/staff-ledger';
import { showError } from '@/features/products/actions';
import { activeEmployees } from '@/staff/model';
import { getStaff } from '@/staff/store';
import { formatDate, monthTitle } from '@/lib/dates';
import { formatLyd } from '@/lib/money';
import { notifyDataChanged, useOnDataChanged } from '@/state/data-events';
import { useCtx } from '@/state/system-db';
import { usePaged } from '@/hooks/use-paged';
import { useReadable } from '@/hooks/use-readable';
import { radius, spacing, useTheme } from '@/theme';
import { errorBoundary } from '@/components/error-screen';
import { haptic } from '@/lib/haptics';
import { Allowed } from '@/staff/allowed';

/**
 * Management → Returns: every return by month and by how the money went back (J2); a return
 * without a sale; delete one by mistake.
 */
function ReturnsRouteScreen() {
  const ctx = useCtx();
  const readable = useReadable();
  const { colors } = useTheme();
  const system = ctx.system;
  const [month, setMonth] = useState<string | undefined>();
  const [method, setMethod] = useState<RefundMethod | undefined>();
  const shown = usePaged(
    useCallback(
      (limit: number, offset: number) => listReturns(ctx, month, { limit, offset }, method),
      [ctx, month, method],
    ),
  );
  const readFacts = useCallback(
    () => ({ months: returnMonths(ctx), summary: returnsSummary(ctx, month, method) }),
    [ctx, month, method],
  );
  const [facts, setFacts] = useState(readFacts);
  const refreshFacts = useCallback(() => setFacts(readFacts()), [readFacts]);
  useFocusEffect(refreshFacts);
  useOnDataChanged(refreshFacts);
  const data = { shown: shown.items, months: facts.months };

  const remove = (r: ReturnRecord) =>
    Alert.alert(
      'إلغاء المرتجع؟',
      `«${r.name}» × ${r.quantity}: تُسحب القطع من المخزون مرة أخرى، ويُلغى الاسترداد ${formatLyd(r.refund)}.`,
      [
        { text: 'تراجع', style: 'cancel' },
        {
          text: 'إلغاء المرتجع',
          style: 'destructive',
          onPress: () => {
            try {
              deleteReturn(ctx, r.id);
            } catch (error) {
              showError(error);
              return;
            }
            haptic.success();
            notifyDataChanged();
          },
        },
      ],
    );

  /** "على حساب الموظف", or waiving it (phase S4). */
  const chargeItems = (r: ReturnRecord) => {
    if (r.refund <= 0) return [];
    const charge = returnCharge(ctx, r.id);
    const done = (run: () => unknown) => {
      try {
        run();
      } catch (error) {
        showError(error);
        return;
      }
      haptic.success();
      notifyDataChanged();
    };
    if (charge)
      return [
        {
          title: `إعفاء ${charge.employeeName} (${formatLyd(charge.amount)})`,
          run: () => done(() => waiveCharge(ctx, r.id)),
        },
      ];
    const people = activeEmployees(getStaff());
    if (people.length === 0) return [];
    return [
      {
        title: 'على حساب الموظف…',
        run: () =>
          ActionSheetIOS.showActionSheetWithOptions(
            {
              title: `${formatLyd(r.refund)} على حساب`,
              options: [...people.map((e) => e.name), 'إلغاء'],
              cancelButtonIndex: people.length,
            },
            (i) => {
              const e = people[i];
              if (e) done(() => chargeReturn(ctx, r.id, { key: `emp-${e.id}`, name: e.name }));
            },
          ),
      },
    ];
  };

  const menu = (r: ReturnRecord) => {
    const saleId = r.saleLineId ? getSaleLine(ctx, r.saleLineId)?.saleId : undefined;
    const items = [
      ...(saleId
        ? [
            {
              title: `فتح البيعة رقم ${saleId}`,
              run: () =>
                router.push({
                  pathname: '/[system]/more/sale/[id]',
                  params: { system, id: String(saleId) },
                }),
            },
          ]
        : []),
      {
        title: 'التفاصيل والصورة',
        run: () =>
          router.push({
            pathname: '/[system]/return-detail/[id]',
            params: { system, id: String(r.id) },
          }),
      },
      ...chargeItems(r),
      { title: 'إلغاء المرتجع', run: () => remove(r) },
    ];
    ActionSheetIOS.showActionSheetWithOptions(
      {
        title: r.name,
        options: [...items.map((i) => i.title), 'إغلاق'],
        cancelButtonIndex: items.length,
        destructiveButtonIndex: items.length - 1,
      },
      (i) => items[i]?.run(),
    );
  };

  return (
    <>
      <Stack.Title>المرتجعات</Stack.Title>
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Menu
          icon={month ? 'calendar.circle.fill' : 'calendar.circle'}
          title="الشهر"
          accessibilityLabel="الشهر">
          <Stack.Toolbar.MenuAction isOn={!month} onPress={() => setMonth(undefined)}>
            كل الأشهر
          </Stack.Toolbar.MenuAction>
          {data.months.map((m) => (
            <Stack.Toolbar.MenuAction key={m} isOn={month === m} onPress={() => setMonth(m)}>
              {monthTitle(m)}
            </Stack.Toolbar.MenuAction>
          ))}
        </Stack.Toolbar.Menu>
        <Stack.Toolbar.Menu
          icon={method ? 'banknote.fill' : 'banknote'}
          title="طريقة الاسترداد"
          accessibilityLabel="طريقة الاسترداد">
          <Stack.Toolbar.MenuAction isOn={!method} onPress={() => setMethod(undefined)}>
            كل الطرق
          </Stack.Toolbar.MenuAction>
          {REFUND_METHODS.map((m) => (
            <Stack.Toolbar.MenuAction key={m} isOn={method === m} onPress={() => setMethod(m)}>
              {REFUND_METHOD_LABELS[m]}
            </Stack.Toolbar.MenuAction>
          ))}
        </Stack.Toolbar.Menu>
        <Stack.Toolbar.Button
          icon="plus"
          accessibilityLabel="مرتجع بدون فاتورة"
          onPress={() =>
            router.push({ pathname: '/[system]/return/[id]', params: { system, id: 'new' } })
          }>
          مرتجع بدون فاتورة
        </Stack.Toolbar.Button>
      </Stack.Toolbar>
      <FlashList
        data={data.shown}
        onEndReached={shown.loadMore}
        onEndReachedThreshold={0.5}
        keyExtractor={(r) => String(r.id)}
        contentInsetAdjustmentBehavior="automatic"
        onLayout={readable.onLayout}
        contentContainerStyle={{ paddingHorizontal: readable.side, paddingVertical: spacing.md }}
        ListHeaderComponent={
          <Text variant="caption" tone="secondary" style={{ paddingBottom: spacing.sm }}>
            {data.shown.length
              ? `${facts.summary.count} مرتجع • ${formatLyd(facts.summary.total)}${month ? ` • ${monthTitle(month)}` : ''}${method ? ` • ${REFUND_METHOD_LABELS[method]}` : ''}`
              : method
                ? `لا مرتجعات أُعيد مبلغها بطريقة «${REFUND_METHOD_LABELS[method]}».`
                : 'لإرجاع قطعة من بيعة، افتح البيعة من سجل المبيعات. زر + لقطعة بيعت قبل التطبيق.'}
          </Text>
        }
        ListEmptyComponent={<EmptyState icon="arrow.uturn.backward" title="لا توجد مرتجعات" />}
        renderItem={({ item: r }) => (
          <Pressable
            onPress={() => menu(r)}
            onLongPress={() => menu(r)}
            accessibilityRole="button"
            testID={`return-${r.id}`}
            style={({ pressed }) => ({
              marginBottom: spacing.sm,
              padding: spacing.md,
              gap: spacing.xxs,
              borderRadius: radius.lg,
              borderCurve: 'continuous',
              backgroundColor: pressed ? colors.accentSoft : colors.surface,
            })}>
            <View style={{ flexDirection: 'row', gap: spacing.sm }}>
              <Text variant="headline" style={{ flex: 1 }}>{`${r.name} × ${r.quantity}`}</Text>
              <Text variant="headline" tone="warning">
                {formatLyd(r.refund)}
              </Text>
            </View>
            <Text variant="caption" tone="secondary">
              {[formatDate(new Date(r.createdAt)), r.byName, r.reason].filter(Boolean).join(' • ')}
            </Text>
            <View style={{ flexDirection: 'row' }}>
              <Badge label={r.saleLineId ? 'من بيعة' : 'بدون فاتورة'} />
              <Badge label={backText(r)} />
              {r.overrideReason ? <Badge label="بموافقة المالك" /> : null}
              {r.exchangeSaleId ? <Badge label="استبدال" /> : null}
            </View>
          </Pressable>
        )}
      />
    </>
  );
}

/** Guarded as a whole: only someone with `sales.viewAll` can open it (see staff/permissions.ts). */
export default function ReturnsRoute() {
  return (
    <Allowed permission="sales.viewAll" title="المرتجعات">
      <ReturnsRouteScreen />
    </Allowed>
  );
}

/** If this screen hits an unexpected error: a retry screen, and the error goes to the log. */
export const ErrorBoundary = errorBoundary('more/returns');
