import { CameraView, useCameraPermissions } from 'expo-camera';
import { useEffect, useRef } from 'react';
import { Linking, Pressable, View } from 'react-native';

import { haptic } from '@/lib/haptics';
import { codeGate } from '@/lib/scan-keys';
import { noteTyping } from '@/lib/typing';
import { radius, spacing, touchTarget, useTheme } from '@/theme';

import { Button } from './button';
import { Icon } from './icon';
import { Text } from './text';

/** The barcodes on jewelry and clothes tags, and on the shop's own labels (Code 128). */
const TYPES = ['ean13', 'ean8', 'upc_a', 'upc_e', 'code128', 'code39', 'itf14'] as const;
const FRAME = '#FFFFFF';

/**
 * The camera window over a list (M4): each barcode shown to it goes to `onCode` once. It stays
 * open for the next piece. `note` says what the last one did.
 */
export function ScanCamera({
  onCode,
  onClose,
  note,
}: {
  onCode: (code: string) => void;
  onClose: () => void;
  note?: string | null;
}) {
  const { colors } = useTheme();
  const [permission, ask] = useCameraPermissions();
  const fresh = useRef(codeGate());
  const mayAsk = permission !== null && !permission.granted && permission.canAskAgain;
  useEffect(() => {
    if (mayAsk) void ask();
  }, [mayAsk, ask]);

  return (
    <View
      testID="scan-camera"
      style={{
        height: 300,
        marginHorizontal: spacing.md,
        marginBottom: spacing.sm,
        borderRadius: radius.hero,
        borderCurve: 'continuous',
        overflow: 'hidden',
        backgroundColor: '#1B1C26',
      }}>
      {permission?.granted ? (
        <>
          <CameraView
            style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0 }}
            facing="back"
            barcodeScannerSettings={{ barcodeTypes: [...TYPES] }}
            onBarcodeScanned={({ data }) => {
              if (!data || !fresh.current(data, Date.now())) return;
              noteTyping();
              onCode(data);
            }}
          />
          <View
            pointerEvents="none"
            style={{
              flex: 1,
              alignItems: 'center',
              justifyContent: 'center',
            }}>
            <View
              style={{
                width: '60%',
                maxWidth: 330,
                height: 130,
                borderWidth: 3,
                borderColor: FRAME,
                borderRadius: radius.lg,
              }}
            />
          </View>
        </>
      ) : permission && !permission.canAskAgain ? (
        <View
          style={{
            flex: 1,
            alignItems: 'center',
            justifyContent: 'center',
            gap: spacing.md,
            padding: spacing.lg,
          }}>
          <Text variant="body" center style={{ color: FRAME }}>
            اسمح للتطبيق باستخدام الكاميرا من الإعدادات لمسح الباركود.
          </Text>
          <Button title="فتح الإعدادات" onPress={() => void Linking.openSettings()} />
        </View>
      ) : null}
      <View
        pointerEvents="box-none"
        style={{
          position: 'absolute',
          top: spacing.md,
          left: spacing.md,
          right: spacing.md,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: spacing.sm,
        }}>
        <Text variant="bodyStrong" style={{ color: FRAME, flexShrink: 1 }}>
          وجّه الكاميرا إلى الباركود
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="إغلاق الكاميرا"
          onPress={() => {
            haptic.tap();
            onClose();
          }}
          testID="scan-close"
          style={({ pressed }) => ({
            width: touchTarget,
            height: touchTarget,
            borderRadius: radius.full,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: '#3A3B47',
            opacity: pressed ? 0.7 : 1,
          })}>
          <Icon name="xmark" size={18} color={FRAME} weight="semibold" />
        </Pressable>
      </View>
      {note ? (
        <View
          pointerEvents="none"
          accessibilityLiveRegion="polite"
          style={{
            position: 'absolute',
            bottom: spacing.md,
            left: spacing.md,
            right: spacing.md,
            alignItems: 'center',
          }}>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: spacing.sm,
              paddingHorizontal: spacing.md,
              paddingVertical: spacing.ms,
              borderRadius: radius.full,
              backgroundColor: colors.surface,
            }}>
            <Icon name="checkmark" size={18} color={colors.accent} weight="semibold" />
            <Text variant="bodyStrong" tone="accent" numberOfLines={1} testID="scan-note">
              {note}
            </Text>
          </View>
        </View>
      ) : null}
    </View>
  );
}
