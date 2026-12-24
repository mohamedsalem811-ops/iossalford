import { useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';

import {
  Button,
  Card,
  EmptyState,
  FilterChip,
  FormHeader,
  Icon,
  KEYBOARD_GAP,
  NumberField,
  Stepper,
  Text,
  TextField,
  useSheetBottomSpace,
} from '@/components';
import type { Ctx } from '@/domain/context';
import { displayName, listProducts, type Product } from '@/domain/products';
import { cartTotal, type CartLine } from '@/domain/cart';
import {
  ApprovalNeeded,
  CreditCodeNeeded,
  discountMessage,
  PAYMENT_LABELS,
  type PaymentMethod,
} from '@/domain/checkout';
import { differenceText, exchange } from '@/domain/exchange';
import { backText, mainBack } from '@/domain/payment-parts';
import { getPolicies } from '@/domain/policies';
import {
  addReturn,
  addReturnWithoutSale,
  creditLeftOfLine,
  getSaleLine,
  hoursSince,
  soldAtOfLine,
  maxRefund,
  REFUND_CHOICE_LABELS,
  refundChoicesForLine,
  refundPreview,
  ReturnRefused,
  type RefundChoice,
  type ReturnInput,
} from '@/domain/sales';
import { PhotoPicker } from '@/features/products/photo-picker';
import { putCart, useCart } from '@/state/cart';
import { askCode, askOwner, chooseReason } from '@/staff/approvals';
import { useActor, useCan } from '@/staff/use-can';
import { showError } from '@/features/products/actions';
import { applyQuery, DEFAULT_QUERY } from '@/features/products/model';
import { editableDinars, formatLyd } from '@/lib/money';
import { notifyDataChanged } from '@/state/data-events';
import { spacing, useTheme } from '@/theme';

import { ExchangePieces } from './exchange-pieces';
import { checkReturn, EXCHANGE_REASON, returnable, RETURN_REASONS } from './model';
import { haptic } from '@/lib/haptics';
import { useSaveOnce } from '@/hooks/use-save-once';

const PICK_LIMIT = 20;

/**
 * A return. From a sale line: up to the pieces not yet returned, refunding what the customer paid
 * (or less). Without a sale (sold before the app): pick the piece and type the amount given back.
 * The pieces go back into stock. An exchange picks the new piece here (M1), and only the difference
 * is paid or given back.
 */
export function ReturnForm({
  ctx,
  saleLineId,
  onDone,
}: {
  ctx: Ctx;
  saleLineId?: number;
  onDone: () => void;
}) {
  const { colors } = useTheme();
  const once = useSaveOnce();
  const saveOnce = () => once(save);
  const bottomSpace = useSheetBottomSpace();
  const [line] = useState(() => (saleLineId ? getSaleLine(ctx, saleLineId) : undefined));
  const [products] = useState(() => (saleLineId ? [] : listProducts(ctx)));
  const [product, setProduct] = useState<Product | null>(null);
  const [search, setSearch] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [refund, setRefund] = useState('');
  const [reason, setReason] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  const [answers, setAnswers] = useState<Record<string, boolean>>({});
  const [swap, setSwap] = useState(false);
  const [swapMethod, setSwapMethod] = useState<PaymentMethod>('cash');
  const [policies] = useState(() => getPolicies(ctx));
  const [soldAt] = useState(() => (saleLineId ? soldAtOfLine(ctx, saleLineId) : undefined));
  // How the money goes back (J2): it starts on how the sale was paid.
  const [ways] = useState<RefundChoice[]>(() =>
    saleLineId ? refundChoicesForLine(ctx, saleLineId) : ['cash', 'card', 'transfer'],
  );
  const [refundMethod, setRefundMethod] = useState<RefundChoice>(ways[0]);
  // A split sale's آجل part still on her account (M4): an exchange keeps it there.
  const [creditLeft] = useState(() =>
    saleLineId && ways[0] === 'paid' ? creditLeftOfLine(ctx, saleLineId) : 0,
  );
  const owner = useActor()?.kind === 'owner';
  const maySwap = useCan('sales.create') && !!line;
  const { cart } = useCart(ctx.system);
  const [picked, setPicked] = useState<CartLine[]>([]);
  const [useOpenCart, setUseOpenCart] = useState(false);
  // The cart may be emptied elsewhere (a sale on the other half of the screen).
  const fromCart = useOpenCart && cart.length > 0;
  const fresh = fromCart ? cart : picked;
  const swapTotal = cartTotal(fresh);
  const chooseKind = (exchange: boolean) => {
    setSwap(exchange);
    setReason((r) => (exchange ? r || EXCHANGE_REASON : r === EXCHANGE_REASON && swap ? '' : r));
  };

  if (saleLineId && !line) return <EmptyState icon="cart" title="البيعة غير موجودة" />;
  const left = line ? returnable(line) : Number.MAX_SAFE_INTEGER;
  if (line && left === 0)
    return <EmptyState icon="arrow.uturn.backward" title="كل قطع هذه البيعة مُرتجعة بالفعل" />;

  /** Saves the return (or the exchange); on a refusal by the rules, asks the owner. */
  const commit = (
    override?: ReturnInput['override'],
    extra: { discountReason?: string; approval?: string; creditApproval?: string } = {},
  ) => {
    const check = checkReturn(line ?? null, quantity, owner ? refund : '');
    if (!check.ok) {
      haptic.error();
      Alert.alert('لم يتم الحفظ', check.message);
      return;
    }
    try {
      if (line) {
        const input: ReturnInput = {
          saleLineId: line.id,
          quantity,
          refund: check.refund,
          reason,
          photo: photo ?? undefined,
          answers,
          override,
          refundMethod,
        };
        if (swap) {
          const r = exchange(ctx, {
            ret: input,
            sale: { cart: fresh, paymentMethod: swapMethod, ...extra },
          });
          if (fromCart) putCart(ctx.system, []);
          Alert.alert('تم الاستبدال', differenceText(r.difference));
        } else addReturn(ctx, input);
      } else
        addReturnWithoutSale(ctx, {
          productId: product!.id,
          quantity,
          refund: check.refund!,
          reason,
          photo: photo ?? undefined,
          refundMethod: refundMethod === 'paid' ? undefined : refundMethod,
        });
    } catch (error) {
      if (error instanceof ReturnRefused && !override) {
        haptic.error();
        askToOverride(error);
        return;
      }
      // The new piece of an exchange has a discount over the limits: the owner, on the spot.
      if (error instanceof ApprovalNeeded && !extra.approval) {
        askForDiscount(error, override, extra);
        return;
      }
      // The difference left on her account (آجل): the owner's credit code (rule B).
      if (error instanceof CreditCodeNeeded && !extra.creditApproval) {
        haptic.medium();
        askCode(ctx, 'credit', 'استبدال بالآجل: الفرق على حساب الزبونة').then(
          (token) => token && commit(override, { ...extra, creditApproval: token }),
        );
        return;
      }
      showError(error);
      return;
    }
    haptic.success();
    notifyDataChanged();
    onDone();
    return true;
  };

  /** Past the rules: the owner allows it with a reason (signed in, or on the spot). */
  const askToOverride = (e: ReturnRefused) =>
    Alert.alert('المرتجع مرفوض', e.problems.join('\n'), [
      { text: 'إغلاق', style: 'cancel' },
      {
        text: owner ? 'السماح به' : 'موافقة المالك',
        onPress: async () => {
          const why = await chooseReason('سبب السماح بالمرتجع', [
            'زبون دائم',
            'عيب من المصنع',
            'خطأ في البيع',
          ]);
          if (!why) return;
          if (owner) return commit({ reason: why });
          const approval = await askOwner(
            ctx.system,
            'return',
            `مرتجع «${line?.name ?? ''}»: ${e.problems.join(' ')}\nالسبب: ${why}`,
          );
          if (approval) commit({ reason: why, approval });
        },
      },
    ]);

  const askForDiscount = async (
    e: ApprovalNeeded,
    override?: ReturnInput['override'],
    extra: { creditApproval?: string } = {},
  ) => {
    const why = await chooseReason(
      `سبب الخصم (${formatLyd(e.discount.total)})`,
      policies.discountReasons,
    );
    if (!why) return;
    const approval = await askOwner(
      ctx.system,
      'discount',
      `${discountMessage(e.discount, policies)}\nالسبب: ${why}`,
    );
    if (approval) commit(override, { ...extra, discountReason: why, approval });
  };

  const save = () => {
    if (!line && !product) {
      haptic.error();
      Alert.alert('لم يتم الحفظ', 'اختر القطعة المرتجعة');
      return;
    }
    if (swap && fresh.length === 0) {
      haptic.error();
      Alert.alert('لم يتم الحفظ', 'اختر القطعة الجديدة التي يأخذها الزبون.');
      return;
    }
    if (!photo) {
      haptic.error();
      Alert.alert('لم يتم الحفظ', 'صوّر القطعة المرتجعة قبل الحفظ.');
      return;
    }
    return commit();
  };

  // What comes back for the piece: the amount typed by the owner, or what the customer paid.
  const typedRefund = checkReturn(line ?? null, quantity, owner ? refund : '');
  const back = line
    ? ((typedRefund.ok ? typedRefund.refund : undefined) ?? maxRefund(line, quantity))
    : 0;

  // A sale paid more than one way (M4): where the money goes, before it is saved.
  const parts = line && ways[0] === 'paid' ? refundPreview(ctx, line.id, back, refundMethod) : null;

  const matches = line
    ? []
    : applyQuery(products, { ...DEFAULT_QUERY, search }).slice(0, PICK_LIMIT);

  return (
    <>
      <FormHeader title={swap ? 'استبدال' : 'مرتجع'} onCancel={onDone} onSave={saveOnce} />
      <KeyboardAwareScrollView
        bottomOffset={KEYBOARD_GAP}
        style={{ flex: 1, backgroundColor: colors.background }}
        contentContainerStyle={{ padding: spacing.md, paddingBottom: bottomSpace, gap: spacing.md }}
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled">
        {line ? (
          <Card>
            <Text variant="headline">{line.name}</Text>
            <Text variant="subhead" tone="secondary">
              {`بيعة رقم ${line.saleId} • بيعت ${line.quantity} • أُرجع ${line.returned} • دفع الزبون ${formatLyd(line.lineTotal)}`}
            </Text>
          </Card>
        ) : product ? (
          <Card>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
              <View style={{ flex: 1 }}>
                <Text variant="headline">{displayName(ctx, product)}</Text>
                <Text variant="subhead" tone="secondary">
                  {`${product.sku} • ${formatLyd(product.price)} • مرتجع بدون فاتورة`}
                </Text>
              </View>
              <Pressable
                onPress={() => setProduct(null)}
                accessibilityRole="button"
                accessibilityLabel="اختيار قطعة أخرى">
                <Text variant="subhead" tone="accent">
                  تغيير
                </Text>
              </Pressable>
            </View>
          </Card>
        ) : (
          <Card padded={false} style={{ gap: 0 }}>
            <View style={{ padding: spacing.ms, gap: spacing.xs }}>
              <Text variant="subhead" tone="secondary">
                قطعة بيعت قبل استخدام التطبيق: اخترها
              </Text>
              <TextField
                value={search}
                onChangeText={setSearch}
                placeholder="ابحث بالاسم أو الكود أو الماركة"
                testID="return-search"
              />
            </View>
            {matches.map((p) => (
              <Pressable
                key={p.id}
                onPress={() => {
                  setProduct(p);
                  setRefund('');
                }}
                accessibilityRole="button"
                testID={`return-pick-${displayName(ctx, p)}`}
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
                  <Text
                    variant="caption"
                    tone="secondary">{`${p.sku} • ${formatLyd(p.price)}`}</Text>
                </View>
                <Icon name="chevron.left" size={14} color={colors.chevron} />
              </Pressable>
            ))}
          </Card>
        )}

        {maySwap ? (
          <Card testID="return-kind">
            <Text variant="subhead" tone="secondary">
              ماذا يريد الزبون؟
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
              <FilterChip
                label="إرجاع المبلغ"
                selected={!swap}
                onPress={() => chooseKind(false)}
                testID="return-money"
              />
              <FilterChip
                label="استبدال بقطعة أخرى"
                selected={swap}
                onPress={() => chooseKind(true)}
                testID="return-swap"
              />
            </View>
          </Card>
        ) : null}

        {swap ? (
          <ExchangePieces
            ctx={ctx}
            lines={picked}
            onChange={setPicked}
            cart={cart}
            fromCart={fromCart}
            onFromCart={setUseOpenCart}
          />
        ) : null}

        {line && swap && fresh.length ? (
          <Card testID="return-exchange">
            <Text variant="headline" testID="return-difference">
              {differenceText(swapTotal - back)}
            </Text>
            <Text variant="caption" tone="secondary">
              {`القطعة الجديدة ${formatLyd(swapTotal)}، والمرتجعة ${formatLyd(back)}.`}
            </Text>
            {ways[0] === 'debt' ? (
              <Text variant="caption" tone="secondary" testID="return-swap-credit">
                بيعة آجل: يُخصم المرتجع من دينها وتُضاف القطعة الجديدة إليه.
              </Text>
            ) : (
              <>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
                  {(['cash', 'card', 'transfer'] as const).map((m) => (
                    <FilterChip
                      key={m}
                      label={PAYMENT_LABELS[m]}
                      selected={swapMethod === m}
                      onPress={() => setSwapMethod(m)}
                    />
                  ))}
                </View>
                <Text variant="caption" tone="secondary">
                  {creditLeft > 0
                    ? `${formatLyd(creditLeft)} من هذه البيعة آجل: يبقى على حسابها، وإن كانت القطعة الجديدة أرخص يُخصم الفرق منه أولاً. والباقي بهذه الطريقة.`
                    : 'يُدفع الفرق أو يُعاد بهذه الطريقة فقط، وقيمة القطعة المرتجعة تُحسب منها.'}
                </Text>
              </>
            )}
          </Card>
        ) : null}

        <Card>
          <Text variant="subhead" tone="secondary">
            {swap ? 'الكمية المرتجعة' : 'الكمية'}
          </Text>
          <Stepper value={quantity} onChange={setQuantity} max={left} testID="return-quantity" />
          {owner || !line ? (
            <NumberField
              label="المبلغ المُعاد للزبون"
              hint={
                line
                  ? `اتركه فارغاً لإعادة ما دفعه: ${formatLyd(maxRefund(line, quantity))}`
                  : 'المبلغ الذي أُعيد للزبون'
              }
              value={refund}
              onChangeText={setRefund}
              suffix="د.ل"
              placeholder={line ? editableDinars(maxRefund(line, quantity)) : ''}
              testID="return-refund"
            />
          ) : (
            <Text variant="headline" testID="return-refund-fixed">
              {`يُعاد للزبون ${formatLyd(maxRefund(line, quantity))}: ما دفعه`}
            </Text>
          )}
          <Text variant="subhead" tone="secondary">
            السبب
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
            {RETURN_REASONS.map((r) => (
              <FilterChip key={r} label={r} selected={reason === r} onPress={() => setReason(r)} />
            ))}
          </View>
          <TextField
            value={reason}
            onChangeText={setReason}
            placeholder="أو اكتب السبب"
            testID="return-reason"
          />
        </Card>

        {swap ? null : (
          <Card testID="return-method">
            <Text variant="subhead" tone="secondary">
              طريقة إعادة المبلغ
            </Text>
            {ways.length === 1 && ways[0] === 'debt' ? (
              <Text variant="body" testID="return-method-debt">
                بيعة آجل: يُخصم المبلغ من دين الزبون.
              </Text>
            ) : (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
                {ways.map((m) => (
                  <FilterChip
                    key={m}
                    label={REFUND_CHOICE_LABELS[m]}
                    selected={refundMethod === m}
                    onPress={() => setRefundMethod(m)}
                    testID={`return-method-${m}`}
                  />
                ))}
              </View>
            )}
            <Text variant="caption" tone="secondary">
              {parts
                ? `يُعاد: ${backText({ refundMethod: mainBack(parts), back: parts })}.`
                : refundMethod === 'cash'
                  ? 'يخرج من الدرج.'
                  : refundMethod === 'balance'
                    ? 'يُضاف إلى رصيد الزبون، يستعمله عند الدفع لاحقاً.'
                    : refundMethod === 'debt'
                      ? 'لا يخرج مال من الدرج.'
                      : 'لا يخرج من الدرج: يُعاد على البطاقة أو بالتحويل.'}
            </Text>
          </Card>
        )}

        {line ? (
          <Card testID="return-conditions">
            <Text variant="subhead" tone="secondary">
              {soldAt
                ? `الشروط • بيعت قبل ${Math.max(0, Math.floor(hoursSince(soldAt, ctx.now())))} ساعة، المدة ${policies.returnHours} ساعة`
                : 'الشروط'}
            </Text>
            {policies.returnConditions.map((c, i) => (
              <View key={c} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                <Text variant="body" style={{ flex: 1 }}>
                  {c}
                </Text>
                <FilterChip
                  label="نعم"
                  selected={answers[c] === true}
                  onPress={() => setAnswers((a) => ({ ...a, [c]: true }))}
                  testID={`cond-yes-${i}`}
                />
                <FilterChip
                  label="لا"
                  selected={answers[c] === false}
                  onPress={() => setAnswers((a) => ({ ...a, [c]: false }))}
                  testID={`cond-no-${i}`}
                />
              </View>
            ))}
          </Card>
        ) : null}

        <Card testID="return-photo">
          <Text variant="subhead" tone="secondary">
            صورة القطعة المرتجعة (مطلوبة)
          </Text>
          <PhotoPicker
            ctx={ctx}
            imageFile={photo}
            onPicked={setPhoto}
            onRemove={() => setPhoto(null)}
            placeholder="صوّر القطعة كما أعادها الزبون"
          />
        </Card>

        <Card>
          <Text variant="caption" tone="secondary">
            تعود القطع إلى المخزون عند الحفظ.
          </Text>
          <Button
            title={swap ? 'حفظ الاستبدال' : 'حفظ المرتجع'}
            icon="checkmark.circle.fill"
            fullWidth
            onPress={saveOnce}
            testID="return-save"
          />
        </Card>
      </KeyboardAwareScrollView>
    </>
  );
}
