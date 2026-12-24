import { Pressable, View } from 'react-native';

import { Button, FilterChip, NumberField, Text, TextField } from '@/components';
import { needsApproval } from '@/domain/cart';
import { GENDER_LABELS, shownName, shownPhone, type Gender } from '@/domain/customers';
import { windowEnd } from '@/domain/birthday';
import { CustomerCard } from '@/features/customers/customer-card';
import { DetailsFields } from '@/features/customers/details-fields';
import { haptic } from '@/lib/haptics';
import { formatLyd } from '@/lib/money';
import { spacing } from '@/theme';

import { ReferrerPicker } from './checkout-extras';
import { pointsForShare } from './model';
import type { Checkout } from './use-checkout';

/** The parts of a checkout shown by both its sheet (iPhone) and the cart panel (iPad, M2). */
type Part = { c: Checkout };

const GENDERS: Gender[] = ['female', 'male'];

/** What the shop owes this customer (له رصيد), and what a sale on credit does to it. */
export function CreditUse({ c }: Part) {
  return (
    <>
      {c.use ? (
        <View style={{ gap: spacing.sm }} testID="checkout-credit">
          <Text variant="bodyStrong" tone="accent">
            {`له رصيد ${formatLyd(c.customerCredit)}`}
          </Text>
          {c.credit ? (
            <Text variant="caption" tone="secondary" testID="checkout-credit-use">
              {c.use.owed > 0
                ? `يُخصم رصيده كله (${formatLyd(c.use.used)}) ويبقى عليه ${formatLyd(c.use.owed)} ديناً.`
                : `يُخصم ${formatLyd(c.use.used)} من رصيده، ويبقى له ${formatLyd(c.use.left)}.`}
            </Text>
          ) : (
            <Button
              title="استخدام رصيده لهذا البيع"
              icon="arrow.uturn.backward.circle"
              variant="secondary"
              fullWidth
              onPress={() => c.set('method', 'credit')}
              testID="checkout-use-credit"
            />
          )}
        </View>
      ) : null}
    </>
  );
}

/**
 * Who the customer is: found by phone first, then by name, or added with the sale; the shop's
 * credit to them (له رصيد), the optional details, and who sent a new customer.
 */
export function CustomerFields({ c }: Part) {
  return (
    <>
      <NumberField
        label="رقم الهاتف"
        kind="phone"
        value={c.form.phone}
        onChangeText={(t) => c.set('phone', t)}
        placeholder="09XXXXXXXX"
        testID="checkout-phone"
      />
      {c.customer ? (
        <CustomerCard
          ctx={c.ctx}
          customer={c.customer}
          testID={c.known ? 'checkout-known' : 'checkout-picked'}
        />
      ) : null}
      <CreditUse c={c} />
      <TextField
        label="الاسم"
        value={c.form.name}
        onChangeText={(t) => c.set('name', t)}
        placeholder={c.known ? c.known.name : 'اسم الزبون'}
        testID="checkout-name"
      />
      {c.suggestions.length > 0 ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
          {c.suggestions.map((s) => (
            <FilterChip
              key={s.id}
              label={
                s.phone
                  ? `${shownName(s.name, c.fullPhone)} • ${shownPhone(s.phone, c.fullPhone)}`
                  : shownName(s.name, c.fullPhone)
              }
              selected={false}
              onPress={() => c.pick(s)}
            />
          ))}
        </View>
      ) : null}
      <TextField
        label="المنطقة"
        value={c.form.area}
        onChangeText={(t) => c.set('area', t)}
        placeholder="اختياري"
        testID="checkout-area"
      />
      {!c.customer?.gender ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
          {GENDERS.map((g) => (
            <FilterChip
              key={g}
              label={GENDER_LABELS[g]}
              selected={c.gender === g}
              onPress={() => {
                haptic.tap();
                c.setGender((x) => (x === g ? null : g));
              }}
              testID={`checkout-gender-${g}`}
            />
          ))}
        </View>
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: c.showDetails }}
        hitSlop={8}
        onPress={() => {
          haptic.tap();
          c.setShowDetails((v) => !v);
        }}
        testID="checkout-details-toggle">
        <Text variant="subhead" tone="accent">
          {c.showDetails ? 'إخفاء التفاصيل الإضافية' : 'تفاصيل إضافية (اختياري)'}
        </Text>
      </Pressable>
      {c.showDetails ? (
        <View style={{ gap: spacing.ms }}>
          <DetailsFields
            system={c.ctx.system}
            value={c.details}
            onChange={c.setDetails}
            testID="checkout-details"
          />
          <TextField
            label="ملاحظات عن الزبون"
            value={c.customerNotes}
            onChangeText={c.setCustomerNotes}
            placeholder="اختياري"
            testID="checkout-customer-notes"
          />
          {c.customer ? (
            <Text variant="caption" tone="secondary">
              تُضاف فقط إلى ما ليس محفوظاً للزبون؛ التعديل من صفحة الزبون.
            </Text>
          ) : null}
        </View>
      ) : null}
      {c.asksReferrer ? (
        <ReferrerPicker
          ctx={c.ctx}
          exclude={c.customer?.id}
          value={c.referrer}
          onChange={c.nameReferrer}
          fullNames={c.fullPhone}
        />
      ) : null}
    </>
  );
}

/** The discounts and rewards this sale can have (one at a time), and those that wait. */
export function DiscountChoices({ c, short = false }: Part & { short?: boolean }) {
  return (
    <>
      {c.quick.length > 0 ? (
        <View
          style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}
          testID="checkout-quick">
          {c.quick.map((q) => (
            <FilterChip
              key={q.percent}
              label={short ? `${q.percent}%` : `خصم ${q.percent}% • ${formatLyd(q.total)}`}
              selected={q.on}
              onPress={() => c.toggleQuick(q)}
              testID={`checkout-quick-${q.percent}`}
            />
          ))}
        </View>
      ) : null}
      {c.discount.total > 0 ? (
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text variant="subhead" tone="secondary">
            الخصم
          </Text>
          <Text
            variant="subhead"
            tone={!c.isOwner && needsApproval(c.discount) ? 'warning' : 'secondary'}
            testID="checkout-discount">
            {`${formatLyd(c.discount.total)}${!c.isOwner && needsApproval(c.discount) ? ' • يحتاج موافقة المالك' : ''}`}
          </Text>
        </View>
      ) : null}
      {c.canReward ? (
        <FilterChip
          label={`${c.rewardOn ? '✓ ' : ''}${short ? 'مكافأة' : 'تطبيق مكافأة'} ${c.rewards.percent}% • ${formatLyd(c.offOf(c.rewards))}`}
          selected={c.rewardOn}
          onPress={c.toggleReward}
          testID="checkout-reward"
        />
      ) : c.reward?.ready ? (
        <Text variant="caption" tone="secondary" testID="checkout-reward-waits">
          {`مكافأة ${c.rewards.percent}% جاهزة لبيعة من ${formatLyd(c.rewards.minRewardSale)} أو أكثر.`}
        </Text>
      ) : null}
      {c.canBirthday ? (
        <FilterChip
          label={`${c.birthdayOn ? '✓ ' : ''}🎂 خصم عيد الميلاد ${c.giftRules.percent}% • ${formatLyd(c.offOf(c.giftRules))}${c.birthday?.needsOwner && !c.isOwner ? ' • يحتاج موافقة المالك' : ''}`}
          selected={c.birthdayOn}
          onPress={c.toggleBirthday}
          testID="checkout-birthday"
        />
      ) : c.birthday && !c.birthday.used ? (
        <Text variant="caption" tone="secondary" testID="checkout-birthday-waits">
          {`خصم عيد الميلاد لشراء من ${formatLyd(c.giftRules.minSale)} أو أكثر، حتى ${windowEnd(c.birthday)}.`}
        </Text>
      ) : c.birthday?.used ? (
        <Text variant="caption" tone="secondary" testID="checkout-birthday-used">
          استُخدم خصم عيد الميلاد لهذا الزبون هذه السنة.
        </Text>
      ) : null}
      {c.canFriend ? (
        <FilterChip
          label={`${c.friendOnNow ? '✓ ' : ''}🤍 هدية الصديقة ${c.friendPercent}% • ${formatLyd(c.offOf(c.friendRules))}`}
          selected={c.friendOnNow}
          onPress={c.toggleFriend}
          testID="checkout-friend"
        />
      ) : null}
      {c.offerRules ? (
        <FilterChip
          label={`${c.offerOnNow ? '✓ ' : ''}عرض «نفتقدك» ${c.offerRules.percent}% • ${formatLyd(c.offOf(c.offerRules))}`}
          selected={c.offerOnNow}
          onPress={c.toggleOffer}
          testID="checkout-offer"
        />
      ) : null}
    </>
  );
}

/** What the chosen reward takes off, on its own line. */
export function RewardLines({ c }: Part) {
  return (
    <>
      {c.friendOff > 0 ? (
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text variant="subhead" tone="accent">
            هدية الصديقة
          </Text>
          <Text variant="subhead" tone="accent" testID="checkout-friend-off">
            {`− ${formatLyd(c.friendOff)}`}
          </Text>
        </View>
      ) : null}
      {c.offerOff > 0 ? (
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text variant="subhead" tone="accent">
            عرض «نفتقدك»
          </Text>
          <Text variant="subhead" tone="accent" testID="checkout-offer-off">
            {`− ${formatLyd(c.offerOff)}`}
          </Text>
        </View>
      ) : null}
      {c.birthdayOff > 0 ? (
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text variant="subhead" tone="accent">
            خصم عيد الميلاد
          </Text>
          <Text variant="subhead" tone="accent" testID="checkout-birthday-off">
            {`− ${formatLyd(c.birthdayOff)}`}
          </Text>
        </View>
      ) : null}
      {c.rewardOff > 0 ? (
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text variant="subhead" tone="accent">
            مكافأة الزيارة
          </Text>
          <Text variant="subhead" tone="accent" testID="checkout-reward-off">
            {`− ${formatLyd(c.rewardOff)}`}
          </Text>
        </View>
      ) : null}
    </>
  );
}

/** Paying part of the sale with the customer's points (F3). */
export function PointsChoice({ c }: Part) {
  const { points } = c;
  return (
    <>
      {points ? (
        <View style={{ gap: spacing.sm }} testID="checkout-points">
          <NumberField
            label={`الدفع بالنقاط (حتى ${points.points} من ${points.balance} نقطة • ${formatLyd(points.value)})`}
            kind="integer"
            value={c.pointsText}
            onChangeText={c.setPointsText}
            placeholder="0"
            suffix="نقطة"
            testID="checkout-points-field"
          />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
            {([20, 30, 'max'] as const).map((p) => (
              <FilterChip
                key={p}
                label={p === 'max' ? 'الأقصى' : `${p}%`}
                selected={
                  c.pointsUsed > 0 &&
                  c.pointsUsed ===
                    (p === 'max'
                      ? points.points
                      : pointsForShare(c.afterReward, p, c.pointValue, points.points))
                }
                onPress={() => c.setShare(p)}
                testID={`checkout-points-${p}`}
              />
            ))}
          </View>
        </View>
      ) : null}
    </>
  );
}
