import { Stack, useLocalSearchParams } from 'expo-router';

import { BelowHeader } from '@/components/below-header';
import { errorBoundary } from '@/components/error-screen';
import { LabelsScreen } from '@/features/labels/labels-screen';
import { parseLabels } from '@/features/labels/model';
import { Allowed } from '@/staff/allowed';
import { useCtx } from '@/state/system-db';

function Labels() {
  const ctx = useCtx();
  const { pieces } = useLocalSearchParams<{ pieces?: string }>();
  return (
    <>
      <Stack.Title>طباعة الملصقات</Stack.Title>
      <BelowHeader>
        <LabelsScreen key={pieces ?? ''} ctx={ctx} start={parseLabels(pieces)} />
      </BelowHeader>
    </>
  );
}

/** Products → طباعة الملصقات (M4), also opened with the pieces of a delivery: ?pieces=12-6.13-2 */
export default function LabelsRoute() {
  return (
    <Allowed permission="stock.adjust" title="طباعة الملصقات">
      <Labels />
    </Allowed>
  );
}

/** If this screen hits an unexpected error: a retry screen, and the error goes to the log. */
export const ErrorBoundary = errorBoundary('products/labels');
