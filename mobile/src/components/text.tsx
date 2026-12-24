import { Text as RNText, type TextProps as RNTextProps } from 'react-native';

import { Children, isValidElement, type ReactNode } from 'react';
import { type, useTheme, type TypeVariant } from '@/theme';

export type TextTone = 'primary' | 'secondary' | 'accent' | 'onAccent' | 'warning' | 'negative';

export type TextProps = RNTextProps & {
  variant?: TypeVariant;
  tone?: TextTone;
  /** Centre the text instead of aligning it to the start (the right, in Arabic). */
  center?: boolean;
};

const ARABIC = /[\u0621-\u064A]/;

/** True when the text, or a text inside it, has an Arabic letter. */
const hasArabic = (node: ReactNode): boolean =>
  Children.toArray(node).some((c) =>
    typeof c === 'string'
      ? ARABIC.test(c)
      : isValidElement<{ children?: ReactNode }>(c) && hasArabic(c.props.children),
  );

/**
 * The only text component screens use. It sets the font from the type scale, the colour from the
 * theme, and aligns to the start of the line: in a right-to-left app `textAlign: 'left'` means
 * the right edge, while an unset value would mean the physical left.
 *
 * iOS takes a line's direction from its first letter, so an Arabic line starting with a code or a
 * brand ("RNG-0001 • 350 د.ل") was read from the left, its parts in the wrong order (M1). Any line
 * with Arabic in it is read from the right; a phone, a code or an English name alone is left as is.
 */
export function Text({ variant = 'body', tone = 'primary', center, style, ...props }: TextProps) {
  const { colors } = useTheme();
  const color = {
    primary: colors.text,
    secondary: colors.textSecondary,
    accent: colors.accent,
    onAccent: colors.onAccent,
    warning: colors.warning,
    negative: colors.negative,
  }[tone];
  return (
    <RNText
      maxFontSizeMultiplier={1.6}
      // Titles are headings for VoiceOver, so the rotor can jump between the sections of a screen.
      accessibilityRole={variant === 'title' || variant === 'largeTitle' ? 'header' : undefined}
      style={[
        type[variant],
        { color, textAlign: center ? 'center' : 'left' },
        hasArabic(props.children) && { writingDirection: 'rtl' },
        style,
      ]}
      {...props}
    />
  );
}
