import { useEffect, useMemo, useReducer, useState, type ReactNode } from 'react';
import { Alert, View } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';

import {
  Button,
  CountField,
  KEYBOARD_GAP,
  letScreenDraw,
  ScanCamera,
  Segmented,
  Text,
} from '@/components';
import { pieceByCode } from '@/domain/barcodes';
import type { Ctx } from '@/domain/context';
import { displayName, listProducts, type Product } from '@/domain/products';
import { PieceSearch } from '@/features/receiving/piece-search';
import { useLayout } from '@/hooks/use-layout';
import { canBarcode } from '@/lib/code128';
import { haptic } from '@/lib/haptics';
import { formatLyd } from '@/lib/money';
import { useScanner } from '@/lib/scanner';
import { useScanUndo } from '@/lib/use-scan-undo';
import { cardFontCss } from '@/receipts/fonts';
import { useOnDataChanged } from '@/state/data-events';
import { radius, spacing, useTheme } from '@/theme';

import {
  LABEL_PAPERS,
  labelsHtml,
  labelTotal,
  sheetsOf,
  type LabelCount,
  type LabelPaper,
} from './model';
import { printLabels } from './output';

/** More than this at once is a typing slip. */
const MOST = 1000;

/** طباعة الملصقات (M4): how many labels of each piece, the paper, and what comes out. */
export function LabelsScreen({ ctx, start }: { ctx: Ctx; start: LabelCount[] }) {
  const { colors } = useTheme();
  const { split } = useLayout();
  const insets = useSafeAreaInsets();
  const [printing, setPrinting] = useState(false);
  const [version, refresh] = useReducer((n: number) => n + 1, 0);
  useOnDataChanged(refresh);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- version asks for a fresh read
  const products = useMemo(() => listProducts(ctx), [ctx, version]);
  const pieces = useMemo(
    () => new Map(products.map((p) => [p.id, { ...p, name: displayName(ctx, p) }])),
    [ctx, products],
  );
  const [counts, setCounts] = useState(start);
  const [paper, setPaper] = useState<LabelPaper>('a4');
  const [price, setPrice] = useState<'on' | 'off'>('on');
  const [search, setSearch] = useState('');
  const [camera, setCamera] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [fontCss, setFontCss] = useState('');
  useEffect(() => {
    let live = true;
    void cardFontCss(ctx.system).then((css) => live && setFontCss(css));
    return () => {
      live = false;
    };
  }, [ctx.system]);

  const add = (p: Product) => {
    setSearch('');
    setNote(`أُضيفت: ${displayName(ctx, p)}`);
    haptic.light();
    setCounts((list) =>
      list.some((c) => c.id === p.id)
        ? list.map((c) => (c.id === p.id ? { ...c, count: c.count + 1 } : c))
        : [{ id: p.id, count: 1 }, ...list],
    );
  };
  const scan = (code: string) => {
    setSearch('');
    const p = pieceByCode(ctx, code);
    if (p && !p.archived) return add(p);
    haptic.error();
    setNote(null);
    Alert.alert('باركود غير معروف', 'اربطه بقطعته من صفحة استلام البضاعة.');
  };
  const { type, undo } = useScanUndo(counts, setCounts);
  useScanner(({ code, lasted }) => {
    undo(lasted);
    scan(code);
  });

  const shown = counts.filter((c) => pieces.has(c.id));
  const total = labelTotal(shown);
  const noBars = shown.filter((c) => c.count > 0 && !canBarcode(pieces.get(c.id)!.sku));

  const print = async () => {
    setPrinting(true);
    await letScreenDraw();
    try {
      const html = labelsHtml(pieces, shown, {
        paper,
        price: price === 'on',
        // Read here too: a press before the preview's fonts came still prints with them.
        fontCss: await cardFontCss(ctx.system),
      });
      await printLabels(html, paper);
    } catch {
      haptic.error();
      Alert.alert('لم تتم الطباعة', 'حدث خطأ أثناء تجهيز الملصقات. حاول مرة أخرى.');
    }
    setPrinting(false);
  };

  const controls = (
    <>
      <PieceSearch
        ctx={ctx}
        products={products}
        placeholder="امسح أو ابحث لإضافة قطعة"
        search={search}
        onSearch={setSearch}
        onPick={add}
        onCamera={() => {
          setNote(null);
          setCamera((on) => !on);
        }}
      />
      {camera ? (
        <View style={{ marginHorizontal: -spacing.md }}>
          <ScanCamera onCode={scan} onClose={() => setCamera(false)} note={note} />
        </View>
      ) : null}
      <View
        style={{
          gap: spacing.md,
          padding: spacing.md,
          borderRadius: radius.hero,
          borderCurve: 'continuous',
          backgroundColor: colors.surface,
          boxShadow: colors.cardShadow === 'none' ? undefined : colors.cardShadow,
        }}>
        {shown.length ? (
          <View>
            {shown.map((c, i) => {
              const p = pieces.get(c.id)!;
              return (
                <View
                  key={c.id}
                  style={{
                    minHeight: 68,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: spacing.sm,
                    borderTopWidth: i ? 1 : 0,
                    borderTopColor: colors.separator,
                  }}>
                  <View style={{ flex: 1 }}>
                    <Text variant="bodyStrong" numberOfLines={2}>
                      {p.name}
                    </Text>
                    <Text variant="caption" tone="secondary">
                      {`${p.sku} • ${formatLyd(p.price)}`}
                    </Text>
                  </View>
                  <CountField
                    value={c.count}
                    onChange={(count) =>
                      type((list) => list.map((x) => (x.id === c.id ? { ...x, count } : x)))
                    }
                    label={`ملصقات ${p.name}`}
                    testID={`label-count-${c.id}`}
                  />
                </View>
              );
            })}
          </View>
        ) : (
          <Text variant="body" tone="secondary" center style={{ paddingVertical: spacing.md }}>
            امسح قطعة أو ابحث عنها لطباعة ملصقها.
          </Text>
        )}
        <Choice label="الورق">
          <Segmented<LabelPaper>
            options={[
              { value: 'a4', label: 'ورق ملصقات A4' },
              { value: 'roll', label: 'طابعة ملصقات' },
            ]}
            value={paper}
            onChange={setPaper}
            testID="label-paper"
          />
          <Text variant="caption" tone="secondary" style={{ paddingHorizontal: spacing.xs }}>
            {paper === 'a4' ? '24 ملصقاً في الورقة، 70 × 37 مم' : 'ملصق 50 × 25 مم'}
          </Text>
        </Choice>
        <Choice label="السعر على الملصق">
          <Segmented<'on' | 'off'>
            options={[
              { value: 'on', label: 'يظهر' },
              { value: 'off', label: 'مخفي' },
            ]}
            value={price}
            onChange={setPrice}
            testID="label-price"
          />
        </Choice>
        {noBars.length ? (
          <Text variant="caption" tone="warning" testID="label-no-bars">
            {`كود «${pieces.get(noBars[0].id)!.name}» فيه حروف عربية: يُطبع بلا باركود.`}
          </Text>
        ) : null}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text variant="headline">عدد الملصقات</Text>
          <Text variant="headline" testID="label-total">
            {paper === 'a4' && sheetsOf(total) > 1
              ? `${total} • ${sheetsOf(total)} ورقات`
              : String(total)}
          </Text>
        </View>
        {paper === 'a4' && sheetsOf(total) > 1 ? (
          <Text variant="caption" tone="secondary">
            في نافذة الطباعة أوقف «الطباعة على الوجهين».
          </Text>
        ) : null}
        {total > MOST ? (
          <Text variant="caption" tone="warning">{`${MOST} ملصق على الأكثر في المرة`}</Text>
        ) : null}
        <Button
          title="طباعة"
          icon="printer"
          size="lg"
          fullWidth
          disabled={total === 0 || total > MOST}
          loading={printing}
          onPress={() => void print()}
          testID="label-print"
        />
      </View>
    </>
  );

  const preview = total ? (
    <Preview
      paper={paper}
      html={(previewWidth) =>
        labelsHtml(pieces, shown, { paper, price: price === 'on', fontCss, previewWidth })
      }
    />
  ) : null;

  const scroll = (
    <KeyboardAwareScrollView
      bottomOffset={KEYBOARD_GAP}
      style={{ ...(split ? { width: 420 } : { flex: 1 }), backgroundColor: colors.background }}
      contentContainerStyle={{
        padding: spacing.md,
        paddingTop: spacing.sm,
        paddingBottom: insets.bottom + spacing.xl,
        gap: spacing.md,
      }}
      keyboardShouldPersistTaps="handled">
      {controls}
      {split ? null : preview}
    </KeyboardAwareScrollView>
  );
  if (!split) return scroll;
  return (
    <View style={{ flex: 1, flexDirection: 'row', backgroundColor: colors.background }}>
      {scroll}
      <View
        style={{
          flex: 1,
          alignItems: 'center',
          justifyContent: 'center',
          paddingEnd: spacing.md,
          paddingBottom: Math.max(insets.bottom, spacing.md),
        }}>
        {preview}
      </View>
    </View>
  );
}

const Choice = ({ label, children }: { label: string; children: ReactNode }) => (
  <View style={{ gap: spacing.xs }}>
    <Text variant="subhead" tone="secondary" style={{ paddingHorizontal: spacing.xs }}>
      {label}
    </Text>
    {children}
  </View>
);

/** The first page as it prints: the sheet, or one label. */
function Preview({ paper, html }: { paper: LabelPaper; html: (width: number) => string }) {
  const { colors } = useTheme();
  const [room, setRoom] = useState({ width: 0, height: 0 });
  const size = LABEL_PAPERS[paper];
  const width = Math.floor(
    Math.min(
      room.width,
      paper === 'a4' ? 560 : 400,
      // On iPad the whole sheet is in view.
      room.height > 200 ? (room.height * size.width) / size.height : Infinity,
    ),
  );
  return (
    <View
      style={{ alignSelf: 'stretch', flexGrow: 1, alignItems: 'center', justifyContent: 'center' }}
      onLayout={(e) => setRoom(e.nativeEvent.layout)}>
      {width > 0 ? (
        <View
          accessibilityLabel="معاينة الملصقات كما ستُطبع"
          style={{
            width,
            height: Math.floor((width * size.height) / size.width),
            overflow: 'hidden',
            borderRadius: radius.sm,
            borderWidth: 1,
            borderColor: colors.separator,
            backgroundColor: '#fff',
          }}>
          <WebView
            testID="label-preview"
            originWhitelist={['*']}
            javaScriptEnabled={false}
            onShouldStartLoadWithRequest={(r) =>
              r.url === 'about:blank' || r.url.startsWith('data:')
            }
            source={{ html: html(width) }}
            style={{ backgroundColor: '#fff' }}
            scrollEnabled={false}
            automaticallyAdjustContentInsets={false}
            contentInsetAdjustmentBehavior="never"
          />
        </View>
      ) : null}
    </View>
  );
}
