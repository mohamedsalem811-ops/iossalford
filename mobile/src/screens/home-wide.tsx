import type { SymbolViewProps } from 'expo-symbols';
import { useState, type ReactNode } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon, Text } from '@/components';
import { PAYMENT_LABELS } from '@/domain/checkout';
import type { DashboardActions } from '@/features/dashboard/cards';
import { CornerHeader } from '@/features/dashboard/corner-header';
import { changePercent, type DashboardData } from '@/features/dashboard/model';
import { todoList, type Todo } from '@/features/dashboard/todo';
import type { GiftRemindersProps } from '@/features/marketing/gift-reminders';
import type { OrderRemindersProps } from '@/features/orders/reminders-card';
import type { RepairRemindersProps } from '@/features/repairs/reminders-card';
import { useLayout } from '@/hooks/use-layout';
import { addMonths, formatTime, monthName } from '@/lib/dates';
import { haptic } from '@/lib/haptics';
import { formatDinars, formatLyd } from '@/lib/money';
import { useCan } from '@/staff/use-can';
import { radius, spacing, touchTarget, useTheme, type SystemId } from '@/theme';

/** iPad's tab bar floats at the top: its height with the gap under it, inside the top inset. */
const TOP_TAB_BAR = 54;
const HIDDEN = '••••';

/**
 * iPad's home (M3), on one screen: the shortcuts, then today, the shift and the month on one side
 * and everything waiting for someone on the other. Both sides scroll only when they must (large
 * text, a small window, a long list). The profit shows only when asked for: customers see the iPad.
 */
export function HomeWide({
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
  orders?: OrderRemindersProps;
  repairs?: RepairRemindersProps;
  gifts?: GiftRemindersProps;
}) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { layoutClass } = useLayout();
  const fullNames = useCan('customers.phones');
  const [showProfit, setShowProfit] = useState(false);
  const todo = todoList({ data, actions, orders, repairs, gifts, fullNames });
  // Sideways the logo and the date sit beside the tab bar; upright there is no room for them there.
  const besideTabs = layoutClass === 'wide' && insets.top > TOP_TAB_BAR;
  return (
    <View
      style={{
        flex: 1,
        backgroundColor: colors.background,
        paddingTop: besideTabs ? insets.top - TOP_TAB_BAR : insets.top + spacing.sm,
        paddingHorizontal: spacing.md,
        paddingBottom: Math.max(insets.bottom, spacing.md),
        gap: spacing.ms,
      }}
      testID="home-wide">
      <CornerHeader
        system={system}
        date={data.date}
        rate={data.rate}
        onSystemMenu={actions.onSystemMenu}
        onEditRate={actions.onEditRate}
      />
      <Shortcuts system={system} actions={actions} />
      <View style={{ flex: 1, flexDirection: 'row', gap: spacing.md }}>
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{ gap: spacing.ms, flexGrow: 1 }}
          alwaysBounceVertical={false}
          contentInsetAdjustmentBehavior="never">
          <Today data={data} system={system} showProfit={showProfit} onOpen={actions.onOpenDay} />
          <ShiftCard data={data} actions={actions} />
          <Month
            data={data}
            showProfit={showProfit}
            onToggle={() => {
              haptic.tap();
              setShowProfit((v) => !v);
            }}
            onOpenDebts={actions.onOpenDebts}
          />
          <CardRow
            icon="chart.bar"
            title="تفاصيل الشهر"
            detail="الرسم البياني، آخر المبيعات، الأصناف وقيمة المخزون"
            onPress={actions.onOpenMonth}
            testID="home-month"
          />
        </ScrollView>
        <TodoCard list={todo} />
      </View>
    </View>
  );
}

/** The four shortcuts used most, and + for the rest. */
function Shortcuts({ system, actions }: { system: SystemId; actions: DashboardActions }) {
  const { colors } = useTheme();
  const [more, setMore] = useState(false);
  const rest = [
    actions.onNewRepair && {
      id: 'quick-repair',
      title: 'صيانة',
      icon: 'wrench.and.screwdriver' as const,
      onPress: actions.onNewRepair,
    },
    actions.onCustomer && {
      id: 'quick-customer',
      title: 'زبون',
      icon: 'person.crop.circle' as const,
      onPress: actions.onCustomer,
    },
    {
      id: 'quick-receipt',
      title: 'إيصال جديد',
      icon: 'doc.text' as const,
      onPress: actions.onNewReceipt,
    },
    {
      id: 'quick-product',
      title: system === 'scarves' ? 'تصميم جديد' : 'قطعة جديدة',
      icon: 'plus.square' as const,
      onPress: actions.onNewProduct,
    },
  ].filter((x) => !!x);
  return (
    <View style={{ gap: spacing.sm }} testID="quick-actions">
      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        <Shortcut
          id="quick-sale"
          title="بيعة جديدة"
          icon="cart.badge.plus"
          onPress={actions.onNewSale}
          main
        />
        <Shortcut
          id="quick-return"
          title="مرتجع أو استبدال"
          icon="arrow.uturn.backward"
          onPress={actions.onReturn}
        />
        <Shortcut
          id="quick-order"
          title="طلب بعربون"
          icon="shippingbox"
          onPress={actions.onNewOrder}
        />
        <Shortcut
          id="quick-payment"
          title="دفعة دين"
          icon="banknote"
          onPress={actions.onDebtPayment}
        />
        <Pressable
          onPress={() => {
            haptic.tap();
            setMore((m) => !m);
          }}
          accessibilityRole="button"
          accessibilityLabel="المزيد: صيانة، زبون، إيصال، قطعة جديدة"
          accessibilityState={{ expanded: more }}
          testID="quick-more"
          style={({ pressed }) => ({
            width: 56,
            height: 56,
            alignItems: 'center',
            justifyContent: 'center',
            borderRadius: radius.lg,
            borderCurve: 'continuous',
            backgroundColor: more ? colors.accentSoft : colors.surface,
            opacity: pressed ? 0.75 : 1,
          })}>
          <Icon name={more ? 'xmark' : 'plus'} size={20} color={colors.accent} weight="semibold" />
        </Pressable>
      </View>
      {more ? (
        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          {rest.map((x) => (
            <Shortcut
              key={x.id}
              id={x.id}
              title={x.title}
              icon={x.icon}
              onPress={() => {
                setMore(false);
                x.onPress();
              }}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}

function Shortcut({
  id,
  title,
  icon,
  main = false,
  onPress,
}: {
  id: string;
  title: string;
  icon: SymbolViewProps['name'];
  main?: boolean;
  /** Absent: this person may not do it, so it is not shown. */
  onPress?: () => void;
}) {
  const { colors } = useTheme();
  if (!onPress) return null;
  const ink = main ? colors.onAccent : colors.accent;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={title}
      testID={id}
      style={({ pressed }) => ({
        flex: main ? 1.4 : 1,
        height: 56,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: spacing.sm,
        paddingHorizontal: spacing.sm,
        borderRadius: radius.lg,
        borderCurve: 'continuous',
        backgroundColor: main ? colors.accent : colors.surface,
        opacity: pressed ? 0.75 : 1,
      })}>
      <Icon name={icon} size={20} color={ink} />
      <Text
        variant="bodyStrong"
        numberOfLines={1}
        adjustsFontSizeToFit
        style={{ color: ink, flexShrink: 1 }}>
        {title}
      </Text>
    </Pressable>
  );
}

const salesText = (n: number) => (n === 1 ? 'بيعة واحدة' : n === 2 ? 'بيعتان' : `${n} بيعات`);

/** Today's sales and money; a tap opens the end-of-day summary. */
function Today({
  data,
  system,
  showProfit,
  onOpen,
}: {
  data: DashboardData;
  system: SystemId;
  showProfit: boolean;
  onOpen?: () => void;
}) {
  const { colors } = useTheme();
  const { total, profit, sales, pieces, byMethod } = data.today;
  const piece = system === 'scarves' ? 'أوشحة' : 'قطع';
  const stats = [
    { id: 'today-cash', label: PAYMENT_LABELS.cash, value: formatDinars(byMethod.cash) },
    {
      id: 'today-card',
      label: 'بطاقة وتحويل',
      value: formatDinars(byMethod.card + byMethod.transfer),
    },
    { id: 'today-credit', label: PAYMENT_LABELS.credit, value: formatDinars(byMethod.credit) },
    { id: 'today-profit', label: 'الربح', value: showProfit ? formatDinars(profit) : HIDDEN },
  ];
  return (
    <Pressable
      onPress={onOpen}
      // A touch anywhere opens the summary; VoiceOver reads each amount, and the button by its name.
      accessible={false}
      style={({ pressed }) => ({
        gap: spacing.xs,
        padding: spacing.md,
        borderRadius: radius.hero,
        borderCurve: 'continuous',
        backgroundColor: colors.accent,
        opacity: pressed ? 0.9 : 1,
      })}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
        <Text variant="body" tone="onAccent" style={{ flex: 1 }}>
          مبيعات اليوم
        </Text>
        <Text variant="subhead" tone="onAccent" testID="today-count">
          {sales ? `${salesText(sales)} • ${piece}: ${pieces}` : 'لا مبيعات بعد'}
        </Text>
        <Pressable
          onPress={onOpen}
          hitSlop={spacing.ms}
          accessibilityRole="button"
          accessibilityLabel="ملخص اليوم"
          accessibilityHint="النقد والمرتجعات والورديات، للطباعة أو المشاركة"
          testID="today-summary">
          <Icon name="chevron.forward" size={14} color={colors.onAccent} weight="semibold" />
        </Pressable>
      </View>
      <Text
        variant="hero"
        tone="onAccent"
        numberOfLines={1}
        adjustsFontSizeToFit
        testID="today-total">
        {formatLyd(total)}
      </Text>
      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        {stats.map((s) => (
          <View
            key={s.id}
            style={{
              flex: 1,
              paddingHorizontal: spacing.sm,
              paddingVertical: 6,
              borderRadius: radius.md,
              borderCurve: 'continuous',
              backgroundColor: colors.onAccentChip,
            }}>
            <Text variant="caption" tone="onAccent" numberOfLines={1} adjustsFontSizeToFit>
              {s.label}
            </Text>
            <Text
              variant="bodyStrong"
              tone="onAccent"
              numberOfLines={1}
              adjustsFontSizeToFit
              testID={s.id}>
              {s.value}
            </Text>
          </View>
        ))}
      </View>
    </Pressable>
  );
}

/** The shift open now, with what should be in the drawer, and the button to close or open one. */
function ShiftCard({ data, actions }: { data: DashboardData; actions: DashboardActions }) {
  const { shift } = data;
  const since = shift ? formatTime(new Date(shift.openedAt)) : '';
  return (
    <WhiteCard>
      <IconBox icon="clock" />
      <TwoLines
        title={
          !shift
            ? 'لا وردية مفتوحة'
            : shift.mine
              ? `الوردية مفتوحة منذ ${since}`
              : `وردية ${shift.name} مفتوحة منذ ${since}`
        }
        detail={shift ? `في الدرج ${formatLyd(shift.drawer)}` : 'افتحها لعدّ نقد الدرج'}
        testID="home-shift"
      />
      <SoftButton
        title={!shift ? 'فتح وردية' : shift.mine ? 'إغلاق الوردية' : 'الورديات'}
        onPress={shift && !shift.mine ? actions.onOpenShifts : actions.onOpenShift}
        testID="home-shift-open"
      />
    </WhiteCard>
  );
}

/** This month in four tiles; the profit only when asked for. */
function Month({
  data,
  showProfit,
  onToggle,
  onOpenDebts,
}: {
  data: DashboardData;
  showProfit: boolean;
  onToggle: () => void;
  onOpenDebts: () => void;
}) {
  const { colors } = useTheme();
  const s = data.summary;
  const a = data.attention;
  const change = changePercent(data.soFar);
  return (
    <View style={{ gap: spacing.xs }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text variant="headline" accessibilityRole="header">
          {monthName(data.month)}
        </Text>
        <Pressable
          onPress={onToggle}
          accessibilityRole="button"
          accessibilityState={{ expanded: showProfit }}
          testID="home-profit-toggle"
          style={({ pressed }) => ({
            minHeight: touchTarget,
            flexDirection: 'row',
            alignItems: 'center',
            gap: spacing.xs,
            opacity: pressed ? 0.6 : 1,
          })}>
          <Icon name={showProfit ? 'eye.slash' : 'eye'} size={18} color={colors.accent} />
          <Text variant="subhead" tone="accent">
            {showProfit ? 'إخفاء الربح' : 'إظهار الربح'}
          </Text>
        </Pressable>
      </View>
      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        <Tile
          id="home-net-sales"
          label="صافي المبيعات"
          value={formatLyd(s.netSales)}
          sub={`عدد المبيعات: ${s.transactions}`}
        />
        <Tile
          id="home-net-profit"
          label="الربح الصافي"
          value={showProfit ? formatLyd(s.netProfit) : HIDDEN}
          sub="بعد المصروفات"
        />
      </View>
      <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xs }}>
        <Tile
          id="home-debts"
          label="ديون الزبائن"
          value={formatLyd(a.owed)}
          sub={a.debtors ? `عدد الزبائن: ${a.debtors}` : 'لا ديون'}
          onPress={onOpenDebts}
        />
        <Tile
          id="home-change"
          label={`مقارنة ب${monthName(addMonths(data.month, -1))}`}
          // Left-to-right, or the sign lands on the wrong side of the number.
          value={change ? `\u2066${change}\u2069` : '—'}
          sub={change ? 'حتى نفس اليوم' : 'لا مبيعات للمقارنة'}
        />
      </View>
    </View>
  );
}

function Tile({
  id,
  label,
  value,
  sub,
  onPress,
}: {
  id: string;
  label: string;
  value: string;
  sub: string;
  onPress?: () => void;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessible
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={`${label}، ${value === HIDDEN ? 'مخفي' : value}، ${sub}`}
      testID={id}
      style={({ pressed }) => ({
        flex: 1,
        paddingHorizontal: spacing.ms,
        paddingVertical: spacing.sm,
        borderRadius: radius.lg,
        borderCurve: 'continuous',
        backgroundColor: colors.surface,
        opacity: pressed ? 0.7 : 1,
      })}>
      <Text variant="subhead" tone="secondary" numberOfLines={1}>
        {label}
      </Text>
      <Text variant="number" numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
      <Text variant="caption" tone="secondary" numberOfLines={1}>
        {sub}
      </Text>
    </Pressable>
  );
}

/** «المطلوب اليوم»: one list, a button on each row. */
function TodoCard({ list }: { list: Todo[] }) {
  const { colors } = useTheme();
  return (
    <View
      testID="home-todo"
      style={{
        flex: 1,
        borderRadius: radius.hero,
        borderCurve: 'continuous',
        backgroundColor: colors.surface,
        boxShadow: colors.cardShadow === 'none' ? undefined : colors.cardShadow,
      }}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: spacing.sm,
          paddingHorizontal: spacing.ml,
          paddingTop: spacing.md,
          paddingBottom: spacing.sm,
        }}>
        <Text variant="title" accessibilityRole="header">
          المطلوب اليوم
        </Text>
        {list.length ? (
          <View
            style={{
              minWidth: 28,
              height: 28,
              paddingHorizontal: spacing.xs,
              borderRadius: radius.full,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: colors.warning,
            }}>
            <Text variant="bodyStrong" style={{ color: colors.surface }} testID="home-todo-count">
              {String(list.length)}
            </Text>
          </View>
        ) : null}
      </View>
      {list.length ? (
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{ paddingHorizontal: spacing.ml, paddingBottom: spacing.sm }}
          alwaysBounceVertical={false}
          contentInsetAdjustmentBehavior="never">
          {list.map((t, i) => (
            <TodoRow key={`${t.id}-${i}`} todo={t} first={i === 0} />
          ))}
        </ScrollView>
      ) : (
        <View
          style={{
            flex: 1,
            alignItems: 'center',
            justifyContent: 'center',
            gap: spacing.sm,
            padding: spacing.lg,
          }}>
          <Icon name="checkmark.circle" size={40} color={colors.accent} />
          <Text variant="headline" center>
            لا شيء الآن
          </Text>
          <Text variant="subhead" tone="secondary" center>
            المخزون والديون والنسخ الاحتياطي بخير.
          </Text>
        </View>
      )}
    </View>
  );
}

function TodoRow({ todo: t, first }: { todo: Todo; first: boolean }) {
  const { colors } = useTheme();
  const tint =
    t.tone === 'danger' ? colors.negative : t.tone === 'warning' ? colors.warning : colors.accent;
  return (
    <Pressable
      onPress={t.onPress}
      accessibilityRole="button"
      accessibilityLabel={[t.title, t.detail, t.action].filter(Boolean).join('، ')}
      testID={t.id}
      style={({ pressed }) => ({
        minHeight: 64,
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.ms,
        paddingVertical: spacing.sm,
        borderTopWidth: first ? 0 : 1,
        borderTopColor: colors.separator,
        opacity: pressed ? 0.6 : 1,
      })}>
      <IconBox icon={t.icon} tint={tint} />
      <TwoLines title={t.title} detail={t.detail} danger={t.tone === 'danger'} />
      <View
        style={{
          minHeight: 40,
          justifyContent: 'center',
          paddingHorizontal: spacing.md,
          borderRadius: radius.full,
          backgroundColor: colors.accentSoft,
        }}>
        <Text variant="subhead" tone="accent">
          {t.action}
        </Text>
      </View>
    </Pressable>
  );
}

function CardRow({
  icon,
  title,
  detail,
  onPress,
  testID,
}: {
  icon: SymbolViewProps['name'];
  title: string;
  detail: string;
  onPress?: () => void;
  testID: string;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${title}، ${detail}`}
      testID={testID}
      style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>
      <WhiteCard>
        <IconBox icon={icon} />
        <TwoLines title={title} detail={detail} />
        <Icon name="chevron.forward" size={13} color={colors.chevron} weight="semibold" />
      </WhiteCard>
    </Pressable>
  );
}

function WhiteCard({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  return (
    <View
      style={{
        minHeight: 60,
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.ms,
        paddingHorizontal: spacing.ms,
        paddingVertical: spacing.sm,
        borderRadius: radius.lg,
        borderCurve: 'continuous',
        backgroundColor: colors.surface,
      }}>
      {children}
    </View>
  );
}

function IconBox({ icon, tint }: { icon: SymbolViewProps['name']; tint?: string }) {
  const { colors } = useTheme();
  return (
    <View
      style={{
        width: 36,
        height: 36,
        borderRadius: 11,
        borderCurve: 'continuous',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: colors.accentSoft,
      }}>
      <Icon name={icon} size={18} color={tint ?? colors.accent} />
    </View>
  );
}

function TwoLines({
  title,
  detail,
  danger = false,
  testID,
}: {
  title: string;
  detail?: string;
  danger?: boolean;
  testID?: string;
}) {
  return (
    <View style={{ flex: 1 }} testID={testID}>
      <Text variant="bodyStrong" tone={danger ? 'negative' : 'primary'} numberOfLines={2}>
        {title}
      </Text>
      {detail ? (
        <Text variant="caption" tone="secondary" numberOfLines={2}>
          {detail}
        </Text>
      ) : null}
    </View>
  );
}

function SoftButton({
  title,
  onPress,
  testID,
}: {
  title: string;
  onPress?: () => void;
  testID: string;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      testID={testID}
      style={({ pressed }) => ({
        minHeight: touchTarget,
        justifyContent: 'center',
        paddingHorizontal: spacing.md,
        borderRadius: radius.full,
        backgroundColor: colors.accentSoft,
        opacity: pressed ? 0.7 : 1,
      })}>
      <Text variant="subhead" tone="accent">
        {title}
      </Text>
    </Pressable>
  );
}
