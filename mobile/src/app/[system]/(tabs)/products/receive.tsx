import { Stack } from 'expo-router';

import { BelowHeader } from '@/components/below-header';
import { errorBoundary } from '@/components/error-screen';
import { ReceiveScreen } from '@/features/receiving/receive-screen';
import { Allowed } from '@/staff/allowed';
import { useCtx } from '@/state/system-db';

function Receive() {
  const ctx = useCtx();
  return (
    <>
      <Stack.Title>استلام بضاعة</Stack.Title>
      <BelowHeader>
        <ReceiveScreen ctx={ctx} />
      </BelowHeader>
    </>
  );
}

/** Products → استلام بضاعة (M4): the owner's, as it sets costs and stock. */
export default function ReceiveRoute() {
  return (
    <Allowed permission="stock.adjust" title="استلام بضاعة">
      <Receive />
    </Allowed>
  );
}

/** If this screen hits an unexpected error: a retry screen, and the error goes to the log. */
export const ErrorBoundary = errorBoundary('products/receive');
