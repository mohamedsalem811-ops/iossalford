import type { SymbolViewProps } from 'expo-symbols';

import { copyReminderTitle } from '@/backup/model';
import type { AlertKind } from '@/domain/alerts';
import { shownName } from '@/domain/customers';
import { giftText, type GiftRemindersProps } from '@/features/marketing/gift-reminders';
import { reminderRows as orderRows } from '@/features/orders/model';
import type { OrderRemindersProps } from '@/features/orders/reminders-card';
import { reminderRows as repairRows } from '@/features/repairs/model';
import type { RepairRemindersProps } from '@/features/repairs/reminders-card';
import { monthTitle } from '@/lib/dates';
import { formatLyd } from '@/lib/money';

import type { DashboardActions } from './cards';
import type { DashboardData } from './model';

/** One thing to do: what it is, and the button that does it or opens it. */
export type Todo = {
  id: string;
  icon: SymbolViewProps['name'];
  tone: 'normal' | 'warning' | 'danger';
  title: string;
  detail?: string;
  action: string;
  onPress: () => void;
};

/** The most alerts listed at once; the rest show as they are seen. */
export const MAX_ALERTS = 5;

export const ALERT_ICONS: Record<AlertKind, SymbolViewProps['name']> = {
  discounts: 'tag',
  approvals: 'checkmark.shield',
  quickReturn: 'arrow.uturn.backward.circle',
  wrongPins: 'lock.trianglebadge.exclamationmark',
  shortage: 'banknote',
  clock: 'clock.badge.exclamationmark',
  log: 'list.bullet.clipboard',
  invoice: 'doc.text.magnifyingglass',
  reset: 'key.horizontal',
};

/**
 * iPad's home (M3): everything waiting for someone, in one list. First what can cost the shop its
 * data, then the owner's alerts, then the customers waiting (late first), then what can wait.
 */
export function todoList({
  data,
  actions,
  orders,
  repairs,
  gifts,
  fullNames,
}: {
  data: DashboardData;
  actions: DashboardActions;
  orders?: OrderRemindersProps;
  repairs?: RepairRemindersProps;
  gifts?: GiftRemindersProps;
  fullNames: boolean;
}): Todo[] {
  const a = data.attention;
  const alerts = a.alerts ?? [];
  const list: Todo[] = [];
  if (a.backupReminder)
    list.push({
      id: 'attention-backup',
      icon: 'externaldrive.badge.exclamationmark',
      tone: 'danger',
      title: copyReminderTitle(a.backupReminder.days),
      detail: a.backupReminder.text,
      action: 'نسخ الآن',
      onPress: actions.onOpenBackup,
    });
  if (a.dataProblem)
    list.push({
      id: 'attention-data',
      icon: 'exclamationmark.octagon',
      tone: 'danger',
      title: 'فحص البيانات وجد مشكلة',
      detail: 'احفظ نسخة الآن، واحتفظ بآخر نسخة سليمة.',
      action: 'نسخ الآن',
      onPress: actions.onOpenBackup,
    });
  for (const alert of alerts.slice(0, MAX_ALERTS))
    list.push({
      id: `alert-${alert.kind}`,
      icon: ALERT_ICONS[alert.kind],
      tone: 'warning',
      title: alert.title,
      detail: alert.detail,
      action: 'عرض',
      onPress: () => actions.onOpenAlert(alert),
    });
  if (alerts.length > MAX_ALERTS)
    list.push({
      id: 'alert-more',
      icon: 'bell.badge',
      tone: 'normal',
      title: `${alerts.length - MAX_ALERTS} تنبيهات أخرى`,
      detail: 'اطلع على المعروض أولاً ليظهر الباقي',
      action: 'عرض',
      onPress: () => actions.onOpenAlert(alerts[0]),
    });
  if (repairs)
    for (const r of repairRows(repairs.reminders))
      list.push({
        id: `repair-reminder-${r.key}`,
        icon: 'wrench.and.screwdriver',
        tone: r.key === 'late' ? 'danger' : 'warning',
        title: `صيانة ${r.title}`,
        detail: r.repairs
          .slice(0, 3)
          .map((x) => `${x.description} (${shownName(x.customerName, repairs.phones)})`)
          .join('، '),
        action: 'فتح',
        onPress: () =>
          r.repairs.length === 1 ? repairs.onOpenRepair(r.repairs[0].id) : repairs.onOpenRepairs(),
      });
  if (orders)
    for (const o of orderRows(orders.reminders, orders.owner))
      list.push({
        id: `order-reminder-${o.key}`,
        icon: o.icon,
        tone: o.key === 'late' ? 'danger' : 'warning',
        title: `طلبات ${o.title}`,
        detail: o.orders
          .slice(0, 3)
          .map((x) => `${x.description} (${shownName(x.customerName, orders.phones)})`)
          .join('، '),
        action: 'فتح',
        onPress: () =>
          o.orders.length === 1 ? orders.onOpenOrder(o.orders[0].id) : orders.onOpenOrders(),
      });
  if (gifts)
    for (const g of gifts.gifts)
      list.push({
        id: `gift-reminder-${g.id}`,
        icon: 'gift',
        tone: 'warning',
        ...giftText(g, gifts.phones),
        action: 'تذكير',
        onPress: () => gifts.onGift(g),
      });
  if (a.birthdays?.length && actions.onOpenBirthdays)
    list.push({
      id: 'attention-birthdays',
      icon: 'gift',
      tone: 'normal',
      title: `أعياد ميلاد هذا الأسبوع: ${a.birthdays.length}`,
      detail: a.birthdays
        .slice(0, 4)
        .map((n) => shownName(n, fullNames))
        .join('، '),
      action: 'تهنئة',
      onPress: actions.onOpenBirthdays,
    });
  if (a.owed)
    list.push({
      id: 'attention-debts',
      icon: 'person.crop.circle.badge.exclamationmark',
      tone: 'warning',
      title: `ديون الزبائن ${formatLyd(a.owed)}`,
      detail: `${a.debtors} زبون`,
      action: 'دفعة',
      onPress: actions.onOpenDebts,
    });
  if (a.outCount || a.lowCount)
    list.push({
      id: 'attention-stock',
      icon: 'exclamationmark.triangle',
      tone: 'warning',
      title: `نفد ${a.outCount} • قارب على النفاد ${a.lowCount}`,
      detail: a.low.map((p) => `${p.name}${p.size ? ` ${p.size}` : ''} (${p.stock})`).join('، '),
      action: 'عرض',
      onPress: actions.onOpenProducts,
    });
  if (a.noEmergency && actions.onOpenStaff)
    list.push({
      id: 'attention-emergency',
      icon: 'key',
      tone: 'warning',
      title: 'اختر كلمة سر الطوارئ',
      detail: 'حتى لا تُقفل خارج النظام إن نسيت رمزك',
      action: 'اختيار',
      onPress: actions.onOpenStaff,
    });
  if (a.bonuses?.count && a.bonuses.month && actions.onOpenStaffReport) {
    const { count, month } = a.bonuses;
    list.push({
      id: 'attention-bonuses',
      icon: 'gift',
      tone: 'warning',
      title: `مكافآت لم تُضف إلى حسابات الموظفين (${count})`,
      detail: `منذ ${monthTitle(month)}: أضفها من تقرير الموظفين`,
      action: 'إضافة',
      onPress: () => actions.onOpenStaffReport?.(month),
    });
  }
  if (a.setup && actions.onOpenSetup)
    list.push({
      id: 'attention-setup',
      icon: 'gearshape',
      tone: 'warning',
      title: `إعدادات تحتاج إكمالاً (${a.setup})`,
      detail: 'الولاء والمكافآت',
      action: 'إكمال',
      onPress: actions.onOpenSetup,
    });
  return list;
}
