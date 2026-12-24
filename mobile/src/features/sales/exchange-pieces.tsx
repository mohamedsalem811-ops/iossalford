import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Button, Card, Icon, Stepper, Text, TextField } from '@/components';
import {
  addToCart,
  cartPieces,
  cartTotal,
  lineTotal,
  removeLine,
  setQuantity,
  type CartLine,
  type Result,
} from '@/domain/cart';
import type { Ctx } from '@/domain/context';
import { displayName, getProduct, listProducts, type Product } from '@/domain/products';
import { forSale, listForSale, reservedCounts } from '@/domain/reserved';
import { applyQuery, DEFAULT_QUERY } from '@/features/products/model';
import { showCartProblem } from '@/features/sale/actions';
import { haptic } from '@/lib/haptics';
import { formatLyd } from '@/lib/money';
import { spacing, useTheme } from '@/theme';

/** How many pieces the list shows before a search narrows it. */
const SHOWN = 6;

/**
 * The new pieces of an exchange, picked inside the return form (M1). They are kept apart from the
 * open cart, which may be another customer's sale; the cart is taken only when its button is used.
 */
export function ExchangePieces({
  ctx,
  lines,
  onChange,
  cart,
  fromCart,
  onFromCart,
}: {
  ctx: Ctx;
  /** The pieces picked here. */
  lines: CartLine[];
  onChange: (lines: CartLine[]) => void;
  /** The open cart, offered when it holds something. */
  cart: CartLine[];
  fromCart: boolean;
  onFromCart: (on: boolean) => void;
}) {
  const { colors } = useTheme();
  const [products] = useState(() =>
    listForSale(reservedCounts(ctx), listProducts(ctx)).filter((p) => p.stock > 0),
  );
  const [search, setSearch] = useState('');

  const apply = (r: Result) => {
    if ('problem' in r) return showCartProblem(r.problem);
    haptic.light();
    onChange(r.cart);
  };
  /** The stock is read again now: what the list shows may be from before another sale. */
  const add = (p: Product) => {
    const now = getProduct(ctx, p.id);
    const name = displayName(ctx, now ?? p);
    if (!now) return showCartProblem({ kind: 'missing', name });
    apply(addToCart(lines, forSale(ctx, now), name, 1));
    setSearch('');
  };
  const change = (l: CartLine, quantity: number) => {
    const now = getProduct(ctx, l.productId);
    apply(setQuantity(lines, l.key, quantity, now ? forSale(ctx, now).stock : 0));
  };

  if (fromCart)
    return (
      <Card testID="exchange-from-cart">
        <Text variant="headline">القطعة الجديدة: ما في السلة</Text>
        {cart.map((l) => (
          <View key={l.key} style={{ flexDirection: 'row', gap: spacing.sm }}>
            <Text variant="body" style={{ flex: 1 }}>
              {`${l.name} × ${l.quantity}`}
            </Text>
            <Text variant="bodyStrong">{formatLyd(lineTotal(l))}</Text>
          </View>
        ))}
        <Text variant="caption" tone="secondary">
          تُفرغ السلة عند حفظ الاستبدال.
        </Text>
        <Button
          title="اختيار قطعة أخرى"
          variant="ghost"
          size="sm"
          onPress={() => onFromCart(false)}
          testID="exchange-pick-other"
        />
      </Card>
    );

  const matches = applyQuery(products, { ...DEFAULT_QUERY, search }).slice(0, SHOWN);
  return (
    <Card padded={false} style={{ gap: 0 }} testID="exchange-pieces">
      <View style={{ padding: spacing.md, gap: spacing.sm }}>
        <Text variant="headline">القطعة الجديدة</Text>
        {lines.map((l) => (
          <View
            key={l.key}
            style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}
            testID={`exchange-line-${l.name}`}>
            <View style={{ flex: 1 }}>
              <Text variant="bodyStrong">{l.name}</Text>
              <Text variant="subhead" tone="secondary">
                {formatLyd(lineTotal(l))}
              </Text>
            </View>
            <Stepper
              value={l.quantity}
              onChange={(q) => change(l, q)}
              testID={`exchange-qty-${l.name}`}
            />
            <Pressable
              onPress={() => onChange(removeLine(lines, l.key))}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel={`إزالة ${l.name}`}
              testID={`exchange-remove-${l.name}`}>
              <Icon name="xmark.circle.fill" size={20} color={colors.textSecondary} />
            </Pressable>
          </View>
        ))}
        {cart.length ? (
          <Button
            title={`استعمل ما في السلة: ${cartPieces(cart)} قطعة بـ ${formatLyd(cartTotal(cart))}`}
            icon="cart"
            variant="secondary"
            size="sm"
            fullWidth
            onPress={() => onFromCart(true)}
            testID="exchange-use-cart"
          />
        ) : null}
        <TextField
          value={search}
          onChangeText={setSearch}
          placeholder="ابحث بالاسم أو الكود أو الماركة"
          testID="exchange-search"
        />
        {matches.length === 0 ? (
          <Text variant="subhead" tone="secondary">
            لا توجد قطعة متوفرة بهذا البحث.
          </Text>
        ) : null}
      </View>
      {matches.map((p) => (
        <Pressable
          key={p.id}
          onPress={() => add(p)}
          accessibilityRole="button"
          testID={`exchange-pick-${displayName(ctx, p)}`}
          style={({ pressed }) => ({
            flexDirection: 'row',
            alignItems: 'center',
            gap: spacing.ms,
            paddingHorizontal: spacing.md,
            paddingVertical: spacing.sm,
            borderTopWidth: 1,
            borderTopColor: colors.separator,
            opacity: pressed ? 0.6 : 1,
          })}>
          <View style={{ flex: 1 }}>
            <Text variant="body">{displayName(ctx, p)}</Text>
            <Text variant="caption" tone="secondary">{`${p.sku} • ${formatLyd(p.price)}`}</Text>
          </View>
          <Icon name="plus.circle" size={20} color={colors.accent} />
        </Pressable>
      ))}
    </Card>
  );
}
