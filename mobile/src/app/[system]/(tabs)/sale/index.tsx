import { router, Stack } from 'expo-router';
import { useMemo, useState } from 'react';

import { View } from 'react-native';

import { EmptyState, ScanCamera } from '@/components';
import { PanelBeside } from '@/components/split-view';
import { sectionHref } from '@/features/management/management-menu';
import { useSellLock } from '@/features/sale/sell-lock';
import { BelowHeader } from '@/components/below-header';
import { listForSale } from '@/domain/reserved';
import { firstOfEachDesign, useProducts } from '@/features/products/use-products';
import { addPiece, addScanned } from '@/features/sale/actions';
import { DEFAULT_SALE_QUERY, type SaleItem, type SaleQuery } from '@/features/sale/model';
import { SalePanel } from '@/features/sale/sale-panel';
import { SaleGrid } from '@/features/sale/sale-grid';
import { useLayout } from '@/hooks/use-layout';
import { useCart } from '@/state/cart';
import { useCtx } from '@/state/system-db';
import { errorBoundary } from '@/components/error-screen';
import { useSearchShortcut } from '@/lib/key-commands';
import { haptic } from '@/lib/haptics';
import { useScanner } from '@/lib/scanner';
import { typed } from '@/lib/typing';

/**
 * Selling: search, brand and category, then the products as a grid. Tap adds one piece (a scarf
 * opens its sizes); long-press chooses quantity and price. On iPad the sale is made in
 * the panel beside the products, from the cart to the receipt (M2); otherwise the cart bar above the tabs opens it.
 */
export default function SaleRoute() {
  const ctx = useCtx();
  const system = ctx.system;
  const searchRef = useSearchShortcut();
  const [query, setQuery] = useState<SaleQuery>(DEFAULT_SALE_QUERY);
  const data = useProducts(ctx, setQuery, system === 'scarves' ? firstOfEachDesign : undefined);
  // Pieces held for customers by a deposit are not free to sell (I2).
  const forSaleList = useMemo(
    () => listForSale(data.reserved, data.products),
    [data.reserved, data.products],
  );
  const { cart } = useCart(system);
  // An employee sells only with a shift open (S5, I3).
  const locked = useSellLock(ctx);
  const { cartBeside } = useLayout();
  // The camera window (M4), and what its last scan added. A Bluetooth scanner needs no window.
  const [camera, setCamera] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const scan = (code: string) => setNote(addScanned(ctx, code));
  useScanner(({ code }) => {
    // A search bar in use took the code's letters too.
    searchRef.current?.clearText();
    setQuery((q) => ({ ...q, search: '' }));
    scan(code);
  }, !locked);

  const openSizes = (designId: string) =>
    router.push({ pathname: '/[system]/sizes/[id]', params: { system, id: designId } });
  const onTap = (item: SaleItem) =>
    item.kind === 'design' ? openSizes(item.design.id) : addPiece(ctx, item.product);
  const onLongPress = (item: SaleItem) => {
    haptic.medium();
    return item.kind === 'design'
      ? openSizes(item.design.id)
      : router.push({
          pathname: '/[system]/add/[id]',
          params: { system, id: String(item.product.id) },
        });
  };
  const openReceipt = (id: number) =>
    router.push({ pathname: '/[system]/receipt/[id]', params: { system, id: String(id) } });

  const grid = (
    <View style={{ flex: 1 }}>
      {camera && !locked ? (
        <ScanCamera onCode={scan} onClose={() => setCamera(false)} note={note} />
      ) : null}
      <SaleGrid
        system={system}
        products={forSaleList}
        brandImages={data.brandImages}
        query={query}
        onQuery={setQuery}
        cart={cart}
        onTap={onTap}
        onLongPress={onLongPress}
      />
    </View>
  );

  return (
    <>
      <Stack.Title>بيع</Stack.Title>
      <Stack.SearchBar
        ref={searchRef}
        placeholder={
          system === 'scarves'
            ? 'التصميم أو الماركة أو اللون أو الكود'
            : 'اسم القطعة أو الكود أو الماركة'
        }
        cancelButtonText="إلغاء"
        hideWhenScrolling={false}
        onChangeText={typed((e) => setQuery((q) => ({ ...q, search: e.nativeEvent.text })))}
        onCancelButtonPress={() => setQuery((q) => ({ ...q, search: '' }))}
      />
      <Stack.Toolbar placement="right">
        {locked ? null : (
          <Stack.Toolbar.Button
            icon="barcode.viewfinder"
            accessibilityLabel="مسح الباركود"
            onPress={() => {
              setNote(null);
              setCamera((on) => !on);
            }}>
            مسح
          </Stack.Toolbar.Button>
        )}
        <Stack.Toolbar.Button
          icon="square.stack.3d.up"
          accessibilityLabel="إضافة طقم"
          onPress={() => router.push({ pathname: '/[system]/sets', params: { system } })}>
          إضافة طقم
        </Stack.Toolbar.Button>
      </Stack.Toolbar>
      <BelowHeader>
        {locked ? (
          <View style={{ flex: 1, justifyContent: 'center' }} testID="sale-locked">
            <EmptyState
              icon="lock"
              title="البيع مقفل حتى تفتح الوردية"
              message="عدّ النقد في الدرج وافتح ورديتك، ثم ارجع للبيع."
              action="فتح الوردية"
              onAction={() => router.push(sectionHref('shift', system))}
            />
          </View>
        ) : cartBeside ? (
          <PanelBeside panel={<SalePanel ctx={ctx} onReceipt={openReceipt} />}>{grid}</PanelBeside>
        ) : (
          grid
        )}
      </BelowHeader>
    </>
  );
}

/** If this screen hits an unexpected error: a retry screen, and the error goes to the log. */
export const ErrorBoundary = errorBoundary('sale');
