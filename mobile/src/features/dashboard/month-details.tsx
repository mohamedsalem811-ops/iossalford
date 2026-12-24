import type { SystemId } from '@/theme';

import {
  BreakdownCard,
  ChartCard,
  EmptyMonth,
  LatestCard,
  StockTiles,
  type DashboardActions,
} from './cards';
import { Split } from './layout';
import type { DashboardData } from './model';
import { MonthSummary } from './month-summary';

/**
 * The chosen month: its four tiles, the daily chart, the breakdowns, the latest sales, and the
 * stock now. On iPhone it follows the home cards; on iPad it is a page of its own (M3).
 */
export function MonthDetails({
  system,
  data,
  actions,
  wide = false,
}: {
  system: SystemId;
  data: DashboardData;
  actions: Pick<DashboardActions, 'onMonth' | 'onOpenSale' | 'onOpenProducts'>;
  wide?: boolean;
}) {
  const piece = system === 'scarves' ? 'وشاح' : 'قطعة';
  const s = data.summary;
  const empty = s.transactions === 0 && s.refunds === 0;
  return (
    <>
      <MonthSummary data={data} piece={piece} wide={wide} onMonth={actions.onMonth} />
      {empty ? (
        <EmptyMonth data={data} />
      ) : (
        <>
          <ChartCard data={data} />
          <Split wide={wide}>
            <BreakdownCard system={system} data={data} piece={piece} />
            <LatestCard data={data} onOpenSale={actions.onOpenSale} />
          </Split>
        </>
      )}
      <StockTiles data={data} piece={piece} wide={wide} onOpen={actions.onOpenProducts} />
    </>
  );
}
