import { Pressable, View } from 'react-native';

import { Logo, Screen, Text } from '@/components';
import { CornerHeader, RatePill } from '@/features/dashboard/corner-header';
import { type DashboardData } from '@/features/dashboard/model';
import { useLayout } from '@/hooks/use-layout';
import { formatDay } from '@/lib/dates';
import { spacing, type SystemId } from '@/theme';
import { AttentionCard, TodayCard, type DashboardActions } from '@/features/dashboard/cards';
import { MonthDetails } from '@/features/dashboard/month-details';
import { QuickActions } from '@/features/dashboard/quick-actions';
import { GiftRemindersCard, type GiftRemindersProps } from '@/features/marketing/gift-reminders';
import { OrderRemindersCard, type OrderRemindersProps } from '@/features/orders/reminders-card';
import { RepairRemindersCard, type RepairRemindersProps } from '@/features/repairs/reminders-card';
import { HomeWide } from './home-wide';

export type { DashboardActions };

/**
 * The first tab: the shortcuts (new sale; deposit, return, debt payment, customer; new receipt,
 * new piece), today and what needs attention,
 * "ملخص الشهر" (four tiles, each with a dot comparing with the month before), the daily chart,
 * the breakdowns and the latest sales, then the stock, in one column. iPad has its own home on one
 * screen (M3, HomeWide); a narrow Split View window lays out like an iPhone.
 */
export function DashboardScreen({
  system,
  data,
  actions,
  orders,
  repairs,
  gifts,
}: {
  system: SystemId;
  data: DashboardData;
  actions: DashboardActions;
  /** The deposit reminders (I2). */
  orders?: OrderRemindersProps;
  /** Repairs due, late, or ready and not collected (J3). */
  repairs?: RepairRemindersProps;
  /** The gift reminders a week before (I4). */
  gifts?: GiftRemindersProps;
}) {
  const wide = useLayout().dashboardColumns > 1;
  const piece = system === 'scarves' ? 'وشاح' : 'قطعة';
  if (wide)
    return (
      <HomeWide
        system={system}
        data={data}
        actions={actions}
        orders={orders}
        repairs={repairs}
        gifts={gifts}
      />
    );
  return (
    <Screen tabBar maxWidth={1400} contentStyle={{ gap: spacing.lg }}>
      <DashboardHeader
        system={system}
        date={data.date}
        rate={data.rate}
        onSystemMenu={actions.onSystemMenu}
        onEditRate={actions.onEditRate}
      />
      <QuickActions
        system={system}
        onNewSale={actions.onNewSale}
        onNewReceipt={actions.onNewReceipt}
        onNewOrder={actions.onNewOrder}
        onNewRepair={actions.onNewRepair}
        onReturn={actions.onReturn}
        onDebtPayment={actions.onDebtPayment}
        onCustomer={actions.onCustomer}
        onNewProduct={actions.onNewProduct}
      />
      {orders ? <OrderRemindersCard {...orders} /> : null}
      {repairs ? <RepairRemindersCard {...repairs} /> : null}
      {gifts ? <GiftRemindersCard {...gifts} /> : null}
      <TodayCard data={data} piece={piece} onOpenDay={actions.onOpenDay} />
      <AttentionCard data={data} actions={actions} />
      <MonthDetails system={system} data={data} actions={actions} />
    </Screen>
  );
}

/**
 * The logo (switch system or lock), the date and the dollar rate (editable by the owner). iPad:
 * the small logo in the corner (M3).
 */
export function DashboardHeader({
  system,
  date,
  rate,
  onSystemMenu,
  onEditRate,
}: {
  system: SystemId;
  date: Date;
  rate: number;
  onSystemMenu: () => void;
  /** Absent: the rate is shown, not editable. */
  onEditRate?: () => void;
}) {
  if (useLayout().dashboardColumns > 1)
    return (
      <CornerHeader
        system={system}
        date={date}
        rate={rate}
        onSystemMenu={onSystemMenu}
        onEditRate={onEditRate}
      />
    );
  return (
    <View style={{ alignItems: 'center', gap: spacing.sm, paddingTop: spacing.sm }}>
      <Pressable
        onPress={onSystemMenu}
        accessibilityRole="button"
        accessibilityLabel="النظام: تبديل أو قفل"
        testID="dashboard-system">
        <Logo system={system} width={150} />
      </Pressable>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          alignSelf: 'stretch',
        }}>
        <Text variant="subhead" tone="secondary">
          {formatDay(date, true)}
        </Text>
        <RatePill rate={rate} onEdit={onEditRate} />
      </View>
    </View>
  );
}
