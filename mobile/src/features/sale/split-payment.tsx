import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Icon, Text } from '@/components';
import { PAYMENT_LABELS, PAYMENT_METHODS, partsText } from '@/domain/payment-parts';
import { formatDinars } from '@/lib/money';
import { haptic } from '@/lib/haptics';
import { radius, spacing, useTheme } from '@/theme';

import { leftOf, leftText, partsOf, pickWay, pressKey, startSplit } from './split-model';
import type { Checkout } from './use-checkout';

const KEYS = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  ['.', '0', 'del'],
] as const;

/** The sums being shared between the ways of paying, for the pad and what stands under it. */
export function useSplit(c: Checkout) {
  const [draft, setDraft] = useState(() => startSplit(c.form.split));
  const parts = partsOf(draft);
  const left = leftOf(draft, c.toPay);
  return {
    draft,
    parts,
    /** They add up: the split can be used. */
    even: left === 0,
    /** «بقي 350 د.ل», «زيادة …», or the split itself. */
    status: leftText(left) ?? partsText(parts),
    warn: left !== 0,
    left,
    pick: (m: (typeof PAYMENT_METHODS)[number]) => setDraft((d) => pickWay(d, m, c.toPay)),
    // Each key works on the latest draft: two pressed quickly both count.
    press: (key: string) => setDraft((d) => pressKey(d, key)),
  };
}

/** Split payment (M4): the four ways with their sums, and the pad that types the one chosen. */
export function SplitFields({ split }: { split: ReturnType<typeof useSplit> }) {
  const { colors } = useTheme();
  const { draft, parts, left } = split;
  return (
    <View style={{ gap: spacing.sm }}>
      {PAYMENT_METHODS.map((m) => {
        const on = draft.selected === m;
        const typed = parts[m] > 0 || (on && draft.texts[m] !== '');
        const text = typed
          ? on
            ? draft.texts[m]
            : formatDinars(parts[m])
          : left > 0
            ? 'اضغط للباقي'
            : '—';
        return (
          <Pressable
            key={m}
            accessibilityRole="button"
            accessibilityLabel={`${PAYMENT_LABELS[m]}، ${typed ? `${text} د.ل` : left > 0 ? 'اضغط للباقي' : 'لا شيء'}`}
            accessibilityState={{ selected: on }}
            onPress={() => {
              haptic.tap();
              split.pick(m);
            }}
            testID={`split-${m}`}
            style={({ pressed }) => ({
              height: 50,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: spacing.sm,
              paddingHorizontal: spacing.md,
              borderRadius: radius.lg,
              borderCurve: 'continuous',
              borderWidth: 2,
              borderColor: on ? colors.accent : 'transparent',
              backgroundColor: on ? colors.accentSoft : colors.background,
              opacity: pressed ? 0.75 : 1,
            })}>
            <Text variant="bodyStrong">{PAYMENT_LABELS[m]}</Text>
            <Text variant="bodyStrong" tone={typed ? 'accent' : 'secondary'} numberOfLines={1}>
              {text}
            </Text>
          </Pressable>
        );
      })}
      {/* The pad keeps 1-2-3 left to right, as the PIN's. */}
      <View style={{ gap: spacing.sm, direction: 'ltr', paddingTop: spacing.xs }}>
        {KEYS.map((row, r) => (
          <View key={r} style={{ flexDirection: 'row', gap: spacing.sm }}>
            {row.map((key) => (
              <Pressable
                key={key}
                accessibilityRole="button"
                accessibilityLabel={key === 'del' ? 'حذف' : key === '.' ? 'فاصلة' : key}
                onPress={() => {
                  haptic.light();
                  split.press(key);
                }}
                testID={`split-key-${key === '.' ? 'point' : key}`}
                style={({ pressed }) => ({
                  flex: 1,
                  height: 48,
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderRadius: radius.md,
                  borderCurve: 'continuous',
                  backgroundColor: pressed ? colors.accentSoft : colors.background,
                })}>
                {key === 'del' ? (
                  <Icon name="delete.left" size={22} color={colors.text} />
                ) : (
                  <Text variant="title" center>
                    {key}
                  </Text>
                )}
              </Pressable>
            ))}
          </View>
        ))}
      </View>
    </View>
  );
}

/** «تقسيم الدفع» under the ways of paying: opens the split, or shows the one made. */
export function SplitRow({ c, onPress }: { c: Checkout; onPress: () => void }) {
  const { colors } = useTheme();
  if (c.toPay <= 0) return null;
  const { split } = c.form;
  const color = split ? colors.onAccent : colors.accent;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={split ? `تقسيم الدفع، ${partsText(split)}، تعديل` : 'تقسيم الدفع'}
      accessibilityState={{ selected: !!split }}
      onPress={() => {
        haptic.tap();
        onPress();
      }}
      testID="checkout-split"
      style={({ pressed }) => ({
        minHeight: 52,
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.ms,
        paddingHorizontal: spacing.md,
        paddingVertical: spacing.sm,
        borderRadius: radius.lg,
        borderCurve: 'continuous',
        backgroundColor: split ? colors.accent : colors.background,
        opacity: pressed ? 0.75 : 1,
      })}>
      <Icon name="arrow.triangle.branch" size={20} color={color} />
      <Text variant="bodyStrong" style={{ flex: 1, color }} numberOfLines={2}>
        {split ? partsText(split) : 'تقسيم الدفع'}
      </Text>
      <Text variant="caption" style={{ color }}>
        {split ? 'تعديل' : 'أكثر من طريقة'}
      </Text>
    </Pressable>
  );
}
