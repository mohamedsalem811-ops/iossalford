import { Pressable, View } from 'react-native';

import { Icon, LogoName, Text } from '@/components';
import { formatDay } from '@/lib/dates';
import { formatRate } from '@/lib/money';
import { radius, spacing, touchTarget, useTheme, type SystemId } from '@/theme';

/** iPad's header (M3): the small logo in the corner (switch or lock), the date and the rate. */
export function CornerHeader({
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
  onEditRate?: () => void;
}) {
  return (
    <View
      // Only its two ends take touches: iPad's tab bar can sit between them.
      pointerEvents="box-none"
      style={{
        height: touchTarget,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
      }}>
      <Pressable
        onPress={onSystemMenu}
        accessibilityRole="button"
        accessibilityLabel="النظام: تبديل أو قفل"
        testID="dashboard-system"
        style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}>
        <LogoName system={system} />
      </Pressable>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.ms }}>
        <Text variant="subhead" tone="secondary">
          {formatDay(date)}
        </Text>
        <RatePill rate={rate} onEdit={onEditRate} />
      </View>
    </View>
  );
}

/** The dollar rate; a tap edits it for someone who may. */
export function RatePill({ rate, onEdit }: { rate: number; onEdit?: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onEdit}
      disabled={!onEdit}
      accessibilityRole={onEdit ? 'button' : 'text'}
      accessibilityLabel={`سعر الصرف ${formatRate(rate)}${onEdit ? '، تعديل' : ''}`}
      testID="rate-row"
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.xs,
        paddingHorizontal: spacing.ms,
        paddingVertical: spacing.xs,
        borderRadius: radius.full,
        backgroundColor: colors.accentSoft,
      }}>
      <Icon name="dollarsign.circle" size={16} color={colors.accent} />
      <Text variant="subhead" tone="accent">
        {formatRate(rate)}
      </Text>
    </Pressable>
  );
}
