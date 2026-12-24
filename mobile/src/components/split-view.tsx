import type { ReactNode } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { radius, spacing, useTheme } from '@/theme';

/** Width of the list pane beside a detail pane on iPad, at most. */
export const LIST_PANE_WIDTH = 400;

/**
 * The list pane's width for a window: about a third of it, between 300 and 400 pt, so a narrow
 * Split View or Stage Manager window still leaves the detail most of the room.
 */
export function listPaneWidth(windowWidth: number): number {
  return Math.round(Math.min(LIST_PANE_WIDTH, Math.max(300, windowWidth * 0.36)));
}

export function useListPaneWidth(): number {
  return listPaneWidth(useWindowDimensions().width);
}

/**
 * iPad: a list and its detail side by side. The list is on the leading side (the right, in
 * Arabic), as in the iOS apps when they are set to Arabic.
 */
export function SplitView({ list, detail }: { list: ReactNode; detail: ReactNode }) {
  const { colors } = useTheme();
  const width = useListPaneWidth();
  return (
    <View style={{ flex: 1, flexDirection: 'row', backgroundColor: colors.background }}>
      <View
        style={{
          width,
          borderEndWidth: 1,
          borderEndColor: colors.separator,
        }}>
        {list}
      </View>
      <View style={{ flex: 1 }}>{detail}</View>
    </View>
  );
}

/**
 * iPad: a panel on the leading side (the right, in Arabic) as a card of its own, with the screen's
 * content beside it (the sale's cart and payment, M2).
 */
export function PanelBeside({ panel, children }: { panel: ReactNode; children: ReactNode }) {
  const { colors } = useTheme();
  const width = useListPaneWidth();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, flexDirection: 'row', backgroundColor: colors.background }}>
      <View
        style={{
          width,
          paddingStart: spacing.md,
          paddingTop: spacing.sm,
          paddingBottom: Math.max(insets.bottom, spacing.md),
        }}>
        <View
          style={{
            flex: 1,
            borderRadius: radius.hero,
            borderCurve: 'continuous',
            boxShadow: colors.cardShadow === 'none' ? undefined : colors.cardShadow,
          }}>
          <View
            style={{
              flex: 1,
              overflow: 'hidden',
              borderRadius: radius.hero,
              borderCurve: 'continuous',
              backgroundColor: colors.surface,
            }}>
            {panel}
          </View>
        </View>
      </View>
      <View style={{ flex: 1 }}>{children}</View>
    </View>
  );
}
