import { router } from 'expo-router';
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Alert, Pressable, ScrollView, View } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  Button,
  CountField,
  FilterChip,
  Icon,
  KEYBOARD_GAP,
  ListRow,
  NumberField,
  ScanCamera,
  Segmented,
  Text,
  TextField,
} from '@/components';
import { cleanBarcode, linkBarcode, pieceByCode } from '@/domain/barcodes';
import { RuleError, type Ctx } from '@/domain/context';
import { receiveDelivery, recentSuppliers } from '@/domain/deliveries';
import type { InvoiceKind } from '@/domain/original-invoices';
import { displayName, getProduct, listProducts, type Product } from '@/domain/products';
import { getRate } from '@/domain/settings';
import { pickSupplierInvoice } from '@/features/invoices/actions';
import { labelsParam } from '@/features/labels/model';
import { useLayout } from '@/hooks/use-layout';
import { useSaveOnce } from '@/hooks/use-save-once';
import { haptic } from '@/lib/haptics';
import { deletePhotoFile } from '@/lib/photos';
import { useScanner } from '@/lib/scanner';
import { useScanUndo } from '@/lib/use-scan-undo';
import { notifyDataChanged, useOnDataChanged } from '@/state/data-events';
import { useKeepDraft } from '@/state/drafts';
import { keepDelivery, onNewPieces, openDelivery } from '@/state/receiving';
import { radius, spacing, useTheme } from '@/theme';

import {
  addPiece,
  costNote,
  deliveryInput,
  deliveryTotals,
  EMPTY_DELIVERY,
  formatIn,
  rowTotal,
  setRow,
  switchCurrency,
  type DeliveryForm,
  type Row,
} from './model';
import { PieceSearch } from './piece-search';

type Done = { count: number; total: string; labels: string };

/**
 * استلام بضاعة (M4): a whole delivery on one page. Scan or find each piece, type how many came and
 * what each cost, then one press adds them all to stock.
 */
export function ReceiveScreen({ ctx }: { ctx: Ctx }) {
  const { colors } = useTheme();
  const { split } = useLayout();
  const insets = useSafeAreaInsets();
  const once = useSaveOnce();
  const [version, refresh] = useReducer((n: number) => n + 1, 0);
  useOnDataChanged(refresh);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- version asks for a fresh read
  const products = useMemo(() => listProducts(ctx), [ctx, version]);
  const pieces = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const [rate] = useState(() => getRate(ctx));
  const [suppliers] = useState(() => recentSuppliers(ctx));

  const [form, setForm] = useState(() => openDelivery(ctx.system));
  const [invoice, setInvoice] = useState<{ file: string; kind: InvoiceKind } | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const [search, setSearch] = useState('');
  const [camera, setCamera] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  /** A barcode no piece has yet: linked to one, or to a new one. */
  const [unknown, setUnknown] = useState<string | null>(null);
  const [linking, setLinking] = useState(false);

  // Leaving the page keeps the delivery; the app locking keeps it too.
  useKeepDraft(ctx.system, 'delivery', form, EMPTY_DELIVERY);
  useEffect(() => keepDelivery(ctx.system, form), [ctx.system, form]);
  // An invoice photo not saved with a delivery goes when the page closes.
  const unsaved = useRef<string | null>(null);
  useEffect(
    () => () => {
      if (unsaved.current) deletePhotoFile(ctx.system, unsaved.current);
    },
    [ctx.system],
  );

  const { type, undo } = useScanUndo(form, setForm);

  const join = (p: Product) => {
    setForm((f) => addPiece(f, p, rate));
    setNote(`أُضيفت: ${displayName(ctx, p)}`);
    haptic.light();
  };
  const fail = (title: string, error: unknown) => {
    haptic.error();
    Alert.alert(
      title,
      error instanceof RuleError ? error.message : 'حدث خطأ غير متوقع، لم يُحفظ شيء.',
    );
  };
  const scan = (raw: string) => {
    if (done) return;
    setSearch('');
    const p = pieceByCode(ctx, raw);
    if (p?.archived) {
      haptic.error();
      Alert.alert('القطعة مؤرشفة', `استعد «${displayName(ctx, p)}» من المؤرشفة أولاً.`);
    } else if (p) join(p);
    else {
      haptic.error();
      setNote(null);
      setLinking(false);
      setUnknown(cleanBarcode(raw));
    }
  };
  useScanner(({ code, lasted }) => {
    undo(lasted);
    scan(code);
  });

  const link = (p: Product) => {
    const run = () => {
      try {
        linkBarcode(ctx, p.id, unknown!);
      } catch (error) {
        return fail('لم يُربط الباركود', error);
      }
      setUnknown(null);
      setLinking(false);
      setSearch('');
      join(p);
      notifyDataChanged();
    };
    if (!p.barcode) return run();
    Alert.alert('للقطعة باركود آخر', `الباركود الجديد يحل محل ${p.barcode}.`, [
      { text: 'إلغاء', style: 'cancel' },
      { text: 'استبداله', onPress: run },
    ]);
  };
  const pick = (p: Product) => {
    if (linking && unknown) return link(p);
    setSearch('');
    join(p);
  };

  // A new piece saved in its form joins the delivery, with the barcode it was opened for.
  const newOnes = useRef<(ids: number[]) => void>(() => {});
  useLayoutEffect(() => {
    newOnes.current = (ids) => {
      const saved = ids.map((id) => getProduct(ctx, id)).filter((p): p is Product => !!p);
      if (unknown && saved.length === 1) return link(saved[0]);
      for (const p of saved) join(p);
    };
  });
  useEffect(() => onNewPieces((ids) => newOnes.current(ids)), []);
  const openNew = () =>
    router.push({
      pathname: ctx.system === 'scarves' ? '/[system]/design/[id]' : '/[system]/product/[id]',
      params: { system: ctx.system, id: 'new', receiving: '1' },
    });

  const totals = deliveryTotals(form, pieces, rate);
  const total = formatIn(totals.total, form.currency);

  const save = () => {
    const input = deliveryInput(form, pieces, rate);
    try {
      receiveDelivery(ctx, { ...input, ...(invoice ? { invoice } : {}) });
    } catch (error) {
      fail('لم تُضف البضاعة', error);
      return;
    }
    unsaved.current = null;
    setInvoice(null);
    setDone({
      count: totals.count,
      total,
      labels: labelsParam(input.lines.map((l) => ({ id: l.productId, count: l.quantity }))),
    });
    setForm(EMPTY_DELIVERY);
    setCamera(false);
    setUnknown(null);
    setSearch('');
    haptic.success();
    notifyDataChanged();
    return true;
  };

  const list = (
    <View style={{ gap: spacing.md }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm }}>
        <PieceSearch
          ctx={ctx}
          products={products}
          placeholder={
            linking ? 'ابحث عن القطعة التي تربط بها الباركود' : 'امسح الباركود أو ابحث عن قطعة'
          }
          search={search}
          onSearch={setSearch}
          onPick={pick}
          onCamera={() => {
            setNote(null);
            setCamera((on) => !on);
          }}
        />
        <View style={{ height: 52, justifyContent: 'center' }}>
          <Button
            title={ctx.system === 'scarves' ? 'تصميم جديد' : 'قطعة جديدة'}
            icon="plus"
            variant="secondary"
            onPress={openNew}
            testID="receive-new"
          />
        </View>
      </View>
      {camera ? (
        <View style={{ marginHorizontal: -spacing.md }}>
          <ScanCamera onCode={scan} onClose={() => setCamera(false)} note={note} />
        </View>
      ) : null}
      {unknown ? (
        <View
          testID="receive-unknown"
          style={{
            gap: spacing.sm,
            padding: spacing.md,
            borderRadius: radius.lg,
            borderCurve: 'continuous',
            backgroundColor: colors.surface,
          }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.ms }}>
            <Icon name="barcode.viewfinder" size={24} color={colors.warning} />
            <View style={{ flex: 1 }}>
              <Text variant="bodyStrong">باركود جديد من المصنع</Text>
              <Text variant="caption" tone="secondary">
                {linking ? `${unknown} • ابحث عن القطعة واخترها` : unknown}
              </Text>
            </View>
            <Button
              title="تجاهل"
              variant="ghost"
              size="sm"
              onPress={() => {
                setUnknown(null);
                setLinking(false);
              }}
              testID="receive-unknown-skip"
            />
          </View>
          {linking ? null : (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
              <Button
                title="ربطه بقطعة موجودة"
                variant="secondary"
                size="sm"
                onPress={() => setLinking(true)}
                testID="receive-link"
              />
              <Button
                title={ctx.system === 'scarves' ? 'تصميم جديد' : 'قطعة جديدة'}
                variant="secondary"
                size="sm"
                onPress={openNew}
                testID="receive-link-new"
              />
            </View>
          )}
        </View>
      ) : null}
      <Rows
        ctx={ctx}
        form={form}
        pieces={pieces}
        rate={rate}
        onRow={(id, patch) => type((f) => setRow(f, id, patch))}
        onRemove={(id) =>
          setForm((f) => ({ ...f, rows: f.rows.filter((r) => r.productId !== id) }))
        }
      />
    </View>
  );

  const details = done ? (
    <View style={{ alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.lg }}>
      <Icon name="checkmark.circle.fill" size={64} color={colors.accent} />
      <Text variant="title" center testID="receive-done">
        أُضيفت إلى المخزون
      </Text>
      <Text variant="body" tone="secondary" center>
        {`عدد القطع: ${done.count} • ${done.total}`}
      </Text>
    </View>
  ) : (
    <View style={{ gap: spacing.md }}>
      <View style={{ gap: spacing.sm }}>
        <TextField
          label="المورد"
          value={form.supplier}
          onChangeText={(supplier) => type((f) => ({ ...f, supplier }))}
          maxLength={60}
          testID="receive-supplier"
        />
        {suppliers.length && !form.supplier ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
            {suppliers.map((s) => (
              <FilterChip
                key={s}
                label={s}
                selected={false}
                onPress={() => setForm((f) => ({ ...f, supplier: s }))}
              />
            ))}
          </View>
        ) : null}
      </View>
      <TextField
        label="رقم الفاتورة (اختياري)"
        value={form.invoiceNo}
        onChangeText={(invoiceNo) => type((f) => ({ ...f, invoiceNo }))}
        maxLength={40}
        autoCorrect={false}
        testID="receive-number"
      />
      <View style={{ gap: spacing.xs }}>
        <Text variant="subhead" tone="secondary" style={{ paddingHorizontal: spacing.xs }}>
          عملة التكلفة
        </Text>
        <Segmented<'LYD' | 'USD'>
          options={[
            { value: 'LYD', label: 'د.ل' },
            { value: 'USD', label: 'دولار $' },
          ]}
          value={form.currency}
          onChange={(c) => setForm((f) => switchCurrency(f, c, pieces, rate))}
          testID="receive-currency"
        />
      </View>
      {ctx.system === 'jewelry' ? (
        <ListRow
          icon={invoice ? 'checkmark.circle.fill' : 'camera'}
          title="صورة الفاتورة"
          subtitle={
            invoice ? 'أُضيفت • اضغط لتغييرها' : 'تُحفظ في الفواتير الأصلية، ويراها المالك فقط'
          }
          onPress={() =>
            void pickSupplierInvoice(ctx).then((r) => {
              if (!r) return;
              if (unsaved.current) deletePhotoFile(ctx.system, unsaved.current);
              unsaved.current = r.file;
              setInvoice(r);
            })
          }
          testID="receive-invoice"
        />
      ) : null}
    </View>
  );

  const footer = done ? (
    <>
      <Button
        title="طباعة الملصقات"
        icon="printer"
        size="lg"
        fullWidth
        onPress={() =>
          router.push({
            pathname: '/[system]/products/labels',
            params: { system: ctx.system, pieces: done.labels },
          })
        }
        testID="receive-labels"
      />
      <Button
        title="استلام آخر"
        variant="secondary"
        fullWidth
        onPress={() => setDone(null)}
        testID="receive-again"
      />
    </>
  ) : (
    <>
      <Line label="القطع" value={String(totals.count)} />
      <View
        style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }}>
        <Text variant="headline">التكلفة</Text>
        <Text variant="title" tone="accent" testID="receive-total">
          {total}
        </Text>
      </View>
      <Button
        title="إضافة إلى المخزون"
        icon="checkmark.circle.fill"
        size="lg"
        fullWidth
        disabled={totals.count === 0}
        onPress={() => once(save)}
        testID="receive-save"
      />
    </>
  );

  if (!split)
    return (
      <KeyboardAwareScrollView
        bottomOffset={KEYBOARD_GAP}
        style={{ flex: 1, backgroundColor: colors.background }}
        contentContainerStyle={{
          padding: spacing.md,
          paddingBottom: insets.bottom + spacing.xxl,
          gap: spacing.md,
        }}
        keyboardShouldPersistTaps="handled">
        {done ? null : list}
        <Panel>
          {details}
          <View style={{ gap: spacing.sm }}>{footer}</View>
        </Panel>
      </KeyboardAwareScrollView>
    );

  return (
    <View
      style={{
        flex: 1,
        flexDirection: 'row',
        gap: spacing.md,
        paddingHorizontal: spacing.md,
        paddingBottom: Math.max(insets.bottom, spacing.md),
        backgroundColor: colors.background,
      }}>
      <KeyboardAwareScrollView
        bottomOffset={KEYBOARD_GAP}
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingVertical: spacing.sm }}
        keyboardShouldPersistTaps="handled">
        {list}
      </KeyboardAwareScrollView>
      <View style={{ width: 340, paddingTop: spacing.sm }}>
        <Panel fill>
          <ScrollView keyboardShouldPersistTaps="handled" style={{ flex: 1 }}>
            {details}
          </ScrollView>
          <View style={{ gap: spacing.sm }}>{footer}</View>
        </Panel>
      </View>
    </View>
  );
}

function Panel({ fill = false, children }: { fill?: boolean; children: ReactNode }) {
  const { colors } = useTheme();
  return (
    <View
      style={{
        ...(fill ? { flex: 1 } : {}),
        gap: spacing.md,
        padding: spacing.md,
        borderRadius: radius.hero,
        borderCurve: 'continuous',
        backgroundColor: colors.surface,
        boxShadow: colors.cardShadow === 'none' ? undefined : colors.cardShadow,
      }}>
      {children}
    </View>
  );
}

const Line = ({ label, value }: { label: string; value: string }) => (
  <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
    <Text variant="body" tone="secondary">
      {label}
    </Text>
    <Text variant="bodyStrong">{value}</Text>
  </View>
);

/** The pieces of the delivery: a table when there is room, two lines each on a narrow screen. */
function Rows({
  ctx,
  form,
  pieces,
  rate,
  onRow,
  onRemove,
}: {
  ctx: Ctx;
  form: DeliveryForm;
  pieces: Map<number, Product>;
  rate: number;
  onRow: (productId: number, patch: Partial<Row>) => void;
  onRemove: (productId: number) => void;
}) {
  const { colors } = useTheme();
  const [width, setWidth] = useState(0);
  const wide = width >= 560;
  const rows = form.rows.flatMap((r) => {
    const p = pieces.get(r.productId);
    return p ? [{ r, p }] : [];
  });
  return (
    <View
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={{
        paddingHorizontal: spacing.md,
        borderRadius: radius.hero,
        borderCurve: 'continuous',
        backgroundColor: colors.surface,
        boxShadow: colors.cardShadow === 'none' ? undefined : colors.cardShadow,
      }}>
      {rows.length ? null : (
        <View style={{ alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.xl }}>
          <Icon name="shippingbox" size={36} color={colors.textSecondary} />
          <Text variant="body" tone="secondary" center>
            امسح باركود كل قطعة وصلت، أو ابحث عنها بالاسم.
          </Text>
        </View>
      )}
      {rows.map(({ r, p }, i) => {
        const name = displayName(ctx, p);
        return (
          <View
            key={p.id}
            testID={`receive-row-${p.id}`}
            style={{
              paddingVertical: spacing.ms,
              gap: spacing.sm,
              borderTopWidth: i ? 1 : 0,
              borderTopColor: colors.separator,
              ...(wide ? { flexDirection: 'row', alignItems: 'center' } : {}),
            }}>
            <View
              style={{ flexDirection: 'row', alignItems: 'center', ...(wide ? { flex: 1 } : {}) }}>
              <View style={{ flex: 1 }}>
                <Text variant="bodyStrong" numberOfLines={2}>
                  {name}
                </Text>
                <Text variant="caption" tone="secondary" testID={`receive-stock-${p.id}`}>
                  {`${p.sku} • المخزون ${p.stock} ← ${p.stock + r.quantity}`}
                </Text>
              </View>
              {wide ? null : <Remove name={name} id={p.id} onRemove={onRemove} />}
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
              <CountField
                value={r.quantity}
                onChange={(quantity) => onRow(p.id, { quantity })}
                label={`كمية ${name}`}
                testID={`receive-count-${p.id}`}
              />
              <View style={wide ? { width: 132 } : { flex: 1 }}>
                <NumberField
                  value={r.cost}
                  onChangeText={(cost) => onRow(p.id, { cost })}
                  suffix={form.currency === 'USD' ? '$' : 'د.ل'}
                  placeholder="التكلفة"
                  hint={costNote(r, p, form.currency, rate)}
                  testID={`receive-cost-${p.id}`}
                />
              </View>
              <Text
                variant="bodyStrong"
                numberOfLines={1}
                adjustsFontSizeToFit
                style={{ width: 92, textAlign: 'right' }}>
                {formatIn(rowTotal(r, p, form.currency, rate), form.currency)}
              </Text>
              {wide ? <Remove name={name} id={p.id} onRemove={onRemove} /> : null}
            </View>
          </View>
        );
      })}
    </View>
  );
}

const Remove = ({
  name,
  id,
  onRemove,
}: {
  name: string;
  id: number;
  onRemove: (id: number) => void;
}) => {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`إزالة ${name} من القائمة`}
      hitSlop={6}
      onPress={() => {
        haptic.tap();
        onRemove(id);
      }}
      testID={`receive-remove-${id}`}
      style={({ pressed }) => ({
        width: 36,
        height: 36,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: pressed ? 0.5 : 1,
      })}>
      <Icon name="xmark" size={14} color={colors.textSecondary} weight="semibold" />
    </Pressable>
  );
};
