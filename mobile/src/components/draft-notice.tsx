import { View } from 'react-native';

import { spacing } from '@/theme';

import { Button } from './button';
import { Card } from './card';
import { Text } from './text';

/** Says that a form came back as it was when the app locked, and lets it start empty (M1). */
export function DraftNotice({ note, onClear }: { note?: string; onClear: () => void }) {
  return (
    <Card testID="draft-notice">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        <View style={{ flex: 1 }}>
          <Text variant="bodyStrong">أعدنا ما كتبته قبل القفل</Text>
          {note ? (
            <Text variant="caption" tone="secondary">
              {note}
            </Text>
          ) : null}
        </View>
        <Button
          title="ابدأ من جديد"
          variant="ghost"
          size="sm"
          onPress={onClear}
          testID="draft-clear"
        />
      </View>
    </Card>
  );
}
