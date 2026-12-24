import { router, Stack, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { firstBackup, lastCopied } from '@/backup/store';
import { Page } from '@/components';
import { errorBoundary } from '@/components/error-screen';
import { readDashboard } from '@/features/dashboard/model';
import { MonthDetails } from '@/features/dashboard/month-details';
import { useLayout } from '@/hooks/use-layout';
import { monthKey, type MonthKey } from '@/lib/dates';
import { useOnDataChanged } from '@/state/data-events';
import { useCtx } from '@/state/system-db';

/**
 * Management → تفاصيل الشهر (M3), and from iPad's home: a month's figures, its chart, the
 * breakdowns, the latest sales and the stock. On iPhone the home screen shows the same.
 */
export default function MonthRoute() {
  const ctx = useCtx();
  const system = ctx.system;
  const wide = useLayout().dashboardColumns > 1;
  const [month, setMonth] = useState<MonthKey>(() => monthKey(ctx.now()));
  const read = useCallback(
    () =>
      readDashboard(ctx, month, {
        lastCopied: lastCopied(system),
        firstBackup: firstBackup(system),
      }),
    [ctx, month, system],
  );
  const [data, setData] = useState(read);
  const refresh = useCallback(() => setData(read()), [read]);
  useFocusEffect(refresh);
  useOnDataChanged(refresh);
  return (
    <>
      <Stack.Title>تفاصيل الشهر</Stack.Title>
      <Page>
        <MonthDetails
          system={system}
          data={data}
          wide={wide}
          actions={{
            onMonth: setMonth,
            onOpenSale: (id) =>
              router.push({
                pathname: '/[system]/more/sale/[id]',
                params: { system, id: String(id) },
              }),
            onOpenProducts: () =>
              router.push({ pathname: '/[system]/products', params: { system } }),
          }}
        />
      </Page>
    </>
  );
}

/** If this screen hits an unexpected error: a retry screen, and the error goes to the log. */
export const ErrorBoundary = errorBoundary('more/month');
