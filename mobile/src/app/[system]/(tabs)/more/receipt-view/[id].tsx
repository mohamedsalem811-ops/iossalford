import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback } from 'react';
import { Alert } from 'react-native';

import { EmptyState } from '@/components';
import { errorBoundary } from '@/components/error-screen';
import { getReceipt } from '@/domain/receipts';
import { receiptDoc } from '@/features/receipts/model';
import { ReceiptPane } from '@/features/receipts/receipt-pane';
import { printReceipt, shareReceipt } from '@/receipts/output';
import { useRead } from '@/state/data-events';
import { useCtx } from '@/state/system-db';

/** iPad, Management → الإيصالات → a receipt: as it prints, with edit, print and share. */
export default function ReceiptViewRoute() {
  const ctx = useCtx();
  const { id } = useLocalSearchParams<{ id: string }>();
  const receipt = useRead(useCallback(() => getReceipt(ctx, Number(id)), [ctx, id]));
  const fail = () => Alert.alert('تعذّر إنشاء ملف الإيصال', 'حاول مرة أخرى.');
  return (
    <>
      <Stack.Title>{receipt ? `إيصال ${receipt.receiptNo}` : 'الإيصال'}</Stack.Title>
      {receipt ? (
        <ReceiptPane
          receipt={receipt}
          onEdit={() =>
            router.push({
              pathname: '/[system]/receipt/[id]',
              params: { system: ctx.system, id },
            })
          }
          onPrint={() => printReceipt(receiptDoc(receipt)).catch(fail)}
          onShare={() => shareReceipt(receiptDoc(receipt)).catch(fail)}
        />
      ) : (
        <EmptyState icon="doc.text" title="الإيصال غير موجود" />
      )}
    </>
  );
}

/** If this screen hits an unexpected error: a retry screen, and the error goes to the log. */
export const ErrorBoundary = errorBoundary('more/receipt-view/[id]');
