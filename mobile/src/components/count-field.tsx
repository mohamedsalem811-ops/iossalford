import { Pressable, TextInput, View } from 'react-native';

import { haptic } from '@/lib/haptics';
import { parseInteger, sanitize } from '@/lib/digits';
import { typedInto } from '@/lib/typing';
import { fonts, radius, spacing, useTheme } from '@/theme';

import { Icon } from './icon';

const MAX = 9999;

/** + number −, where the number can be typed too: a delivery of 60 pieces is not 60 taps. */
export function CountField({
  value,
  onChange,
  label,
  testID,
}: {
  value: number;
  onChange: (value: number) => void;
  label: string;
  testID: string;
}) {
  const { colors } = useTheme();
  const button = (delta: number, icon: 'plus' | 'minus', name: string) => {
    const enabled = value + delta >= 0 && value + delta <= MAX;
    return (
      <Pressable
        onPress={() => {
          haptic.tap();
          onChange(value + delta);
        }}
        disabled={!enabled}
        hitSlop={6}
        accessibilityRole="button"
        accessibilityLabel={`${name} ${label}`}
        accessibilityState={{ disabled: !enabled }}
        testID={`${testID}-${icon}`}
        style={({ pressed }) => ({
          width: 36,
          height: 36,
          borderRadius: radius.full,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: colors.accentSoft,
          opacity: !enabled ? 0.35 : pressed ? 0.6 : 1,
        })}>
        <Icon name={icon} size={16} color={colors.accent} weight="semibold" />
      </Pressable>
    );
  };
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
      {button(1, 'plus', 'زيادة')}
      <TextInput
        value={String(value)}
        onChangeText={typedInto(String(value), (t: string) =>
          onChange(Math.min(MAX, parseInteger(sanitize(t, 'integer')) ?? 0)),
        )}
        keyboardType="number-pad"
        selectTextOnFocus
        accessibilityLabel={label}
        testID={testID}
        style={{
          width: 48,
          height: 40,
          textAlign: 'center',
          color: colors.text,
          fontFamily: fonts.semibold,
          fontSize: 18,
        }}
      />
      {button(-1, 'minus', 'إنقاص')}
    </View>
  );
}
