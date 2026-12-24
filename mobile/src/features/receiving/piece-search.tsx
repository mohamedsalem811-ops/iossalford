import { useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';

import { Icon, Text } from '@/components';
import { displayName, type Product } from '@/domain/products';
import type { Ctx } from '@/domain/context';
import { haptic } from '@/lib/haptics';
import { typedInto } from '@/lib/typing';
import { fonts, radius, spacing, touchTarget, useTheme } from '@/theme';

import { findPieces } from './model';

/** A search box with a camera button, and what it finds under it: tapping a piece picks it. */
export function PieceSearch({
  ctx,
  products,
  placeholder,
  search,
  onSearch,
  onPick,
  onCamera,
}: {
  ctx: Ctx;
  products: Product[];
  placeholder: string;
  search: string;
  onSearch: (text: string) => void;
  onPick: (p: Product) => void;
  onCamera: () => void;
}) {
  const { colors } = useTheme();
  const [focused, setFocused] = useState(false);
  const found = findPieces(products, search);
  return (
    <View style={{ gap: spacing.sm, flexGrow: 1, flexShrink: 1 }}>
      <View
        style={{
          minHeight: 52,
          flexDirection: 'row',
          alignItems: 'center',
          gap: spacing.sm,
          paddingStart: spacing.md,
          paddingEnd: spacing.xs,
          borderRadius: radius.full,
          borderWidth: 2,
          borderColor: focused ? colors.accent : 'transparent',
          backgroundColor: colors.surface,
        }}>
        <Icon name="magnifyingglass" size={18} color={colors.textSecondary} />
        <TextInput
          value={search}
          onChangeText={typedInto(search, onSearch)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          placeholder={placeholder}
          placeholderTextColor={colors.textSecondary}
          accessibilityLabel={placeholder}
          autoCorrect={false}
          clearButtonMode="while-editing"
          testID="piece-search"
          style={{
            flex: 1,
            minWidth: 0,
            minHeight: 48,
            color: colors.text,
            fontFamily: fonts.regular,
            fontSize: 16,
            textAlign: 'left',
          }}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="مسح الباركود بالكاميرا"
          onPress={() => {
            haptic.tap();
            onCamera();
          }}
          testID="piece-camera"
          style={({ pressed }) => ({
            width: touchTarget,
            height: touchTarget,
            borderRadius: radius.full,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: colors.accentSoft,
            opacity: pressed ? 0.6 : 1,
          })}>
          <Icon name="barcode.viewfinder" size={22} color={colors.accent} />
        </Pressable>
      </View>
      {search.trim() ? (
        <View
          style={{
            borderRadius: radius.lg,
            borderCurve: 'continuous',
            backgroundColor: colors.surface,
            paddingHorizontal: spacing.md,
          }}>
          {found.map((p, i) => (
            <Pressable
              key={p.id}
              accessibilityRole="button"
              onPress={() => {
                haptic.tap();
                onPick(p);
              }}
              testID={`piece-found-${p.id}`}
              style={({ pressed }) => ({
                minHeight: 56,
                flexDirection: 'row',
                alignItems: 'center',
                gap: spacing.sm,
                borderTopWidth: i ? 1 : 0,
                borderTopColor: colors.separator,
                opacity: pressed ? 0.6 : 1,
              })}>
              <View style={{ flex: 1 }}>
                <Text variant="bodyStrong" numberOfLines={1}>
                  {displayName(ctx, p)}
                </Text>
                <Text variant="caption" tone="secondary">
                  {[p.sku, p.brand].filter(Boolean).join(' • ')}
                </Text>
              </View>
              <Text variant="caption" tone="secondary">{`المخزون ${p.stock}`}</Text>
            </Pressable>
          ))}
          {found.length ? null : (
            <Text variant="body" tone="secondary" style={{ paddingVertical: spacing.md }}>
              لا توجد قطعة بهذا الاسم أو الكود
            </Text>
          )}
        </View>
      ) : null}
    </View>
  );
}
