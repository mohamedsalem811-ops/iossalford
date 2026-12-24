import { Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { fonts, useTheme, type SystemId } from '@/theme';

/** The four-point star from both logos. */
function Star({ size, color, style }: { size: number; color: string; style?: object }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" style={style}>
      <Path
        d="M12 0C13 8 16 11 24 12C16 13 13 16 12 24C11 16 8 13 0 12C8 11 11 8 12 0Z"
        fill={color}
      />
    </Svg>
  );
}

const BASE_W = 260;
const BASE_H = 230;

/**
 * The SALFORD logos redrawn as lettering (docs/DESIGN.md): SJ + SALFORD + stars + "jewelry",
 * or SS + stars + divider + SALFORD + "scarfs". Drawn at 260×230 and scaled to `width`.
 * Ink follows the theme's text colour; the accent colours "jewelry", "scarfs" and the divider.
 * `backdrop` is the colour behind the logo (the J is cut out of the S with it); it defaults to
 * the page background, so pass the card colour when the logo sits on a card.
 */
export function Logo({
  system,
  width = 120,
  markOnly = false,
  backdrop,
}: {
  system: SystemId;
  width?: number;
  markOnly?: boolean;
  backdrop?: string;
}) {
  const { colors } = useTheme();
  const scale = width / BASE_W;
  const ink = colors.text;
  const accent = colors.accent;

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={system === 'jewelry' ? 'SALFORD jewelry' : 'SALFORD scarfs'}
      style={{ width, height: BASE_H * scale, direction: 'ltr' }}>
      <View
        style={{
          width: BASE_W,
          height: BASE_H,
          transform: [{ scale }],
          transformOrigin: 'top left',
        }}>
        {system === 'jewelry' ? (
          <JewelryMark
            ink={ink}
            accent={accent}
            gap={backdrop ?? colors.background}
            markOnly={markOnly}
          />
        ) : (
          <ScarvesMark ink={ink} accent={accent} markOnly={markOnly} />
        )}
      </View>
    </View>
  );
}

function JewelryMark({
  ink,
  accent,
  gap,
  markOnly,
}: {
  ink: string;
  accent: string;
  gap: string;
  markOnly: boolean;
}) {
  const top = markOnly ? 50 : 4;
  // A thin outline in the backdrop colour separates the J from the S, as in the original mark.
  const cut = {
    textShadowColor: gap,
    textShadowRadius: 2.5,
    textShadowOffset: { width: 0, height: 0 },
  };
  return (
    <>
      <View
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top,
          height: 124,
          alignItems: 'center',
        }}>
        <View style={{ width: 96, height: 124 }}>
          <Text
            allowFontScaling={false}
            numberOfLines={1}
            style={{
              position: 'absolute',
              left: 6,
              top: -18,
              width: 90,
              textAlign: 'center',
              fontFamily: fonts.logoJewelry,
              fontSize: 128,
              lineHeight: 150,
              color: ink,
            }}>
            S
          </Text>
          <Text
            allowFontScaling={false}
            numberOfLines={1}
            style={{
              position: 'absolute',
              left: 8,
              top: -6,
              width: 90,
              textAlign: 'center',
              fontFamily: fonts.logoJewelryLight,
              fontSize: 104,
              lineHeight: 124,
              color: ink,
              ...cut,
            }}>
            J
          </Text>
        </View>
      </View>
      {markOnly ? null : (
        <View style={{ position: 'absolute', left: 0, right: 0, top: 138, alignItems: 'center' }}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
            <Star size={13} color={ink} style={{ marginTop: 4, marginRight: 4 }} />
            <Text
              allowFontScaling={false}
              numberOfLines={1}
              style={{
                fontFamily: fonts.logoJewelryText,
                fontSize: 42,
                lineHeight: 50,
                letterSpacing: 0.5,
                color: ink,
              }}>
              SALFORD
            </Text>
            <Star size={22} color={ink} style={{ marginTop: -10, marginLeft: -2 }} />
          </View>
          <Text
            allowFontScaling={false}
            numberOfLines={1}
            style={{
              fontFamily: fonts.logoJewelryLight,
              fontSize: 18,
              lineHeight: 22,
              marginTop: 2,
              color: accent,
            }}>
            jewelry
          </Text>
        </View>
      )}
    </>
  );
}

function ScarvesMark({
  ink,
  accent,
  markOnly,
}: {
  ink: string;
  accent: string;
  markOnly: boolean;
}) {
  const top = markOnly ? 60 : 0;
  return (
    <>
      <View
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top,
          height: 110,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 4,
        }}>
        <Star size={12} color={ink} style={{ marginTop: 10 }} />
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Text
            allowFontScaling={false}
            style={{ fontFamily: fonts.logoScarves, fontSize: 118, lineHeight: 120, color: ink }}>
            S
          </Text>
          <Text
            allowFontScaling={false}
            style={{
              fontFamily: fonts.logoScarves,
              fontSize: 118,
              lineHeight: 120,
              marginLeft: -34,
              color: ink,
              opacity: 0.72,
            }}>
            S
          </Text>
        </View>
        <Star size={12} color={ink} style={{ marginTop: 26 }} />
      </View>
      {markOnly ? null : (
        <View
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            top: 122,
            alignItems: 'center',
            gap: 10,
          }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <View style={{ width: 46, height: 1, backgroundColor: accent }} />
            <Star size={8} color={accent} />
            <View style={{ width: 46, height: 1, backgroundColor: accent }} />
          </View>
          <Text
            allowFontScaling={false}
            numberOfLines={1}
            style={{
              fontFamily: fonts.logoScarvesText,
              fontSize: 40,
              lineHeight: 48,
              letterSpacing: 9,
              marginRight: -9,
              color: ink,
            }}>
            SALFORD
          </Text>
          <Text
            allowFontScaling={false}
            numberOfLines={1}
            style={{
              fontFamily: fonts.logoScarvesItalic,
              fontSize: 19,
              lineHeight: 24,
              letterSpacing: 6,
              marginRight: -6,
              color: accent,
            }}>
            scarfs
          </Text>
        </View>
      )}
    </>
  );
}

/** The shop's name alone, small enough for the corner of a screen (iPad's home, M3). */
export function LogoName({ system }: { system: SystemId }) {
  const { colors } = useTheme();
  const jewelry = system === 'jewelry';
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={jewelry ? 'SALFORD jewelry' : 'SALFORD scarfs'}
      style={{ direction: 'ltr', alignItems: 'center' }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 2 }}>
        <Text
          allowFontScaling={false}
          numberOfLines={1}
          style={{
            fontFamily: jewelry ? fonts.logoJewelryText : fonts.logoScarvesText,
            fontSize: 24,
            lineHeight: 28,
            letterSpacing: jewelry ? 0.3 : 3,
            color: colors.text,
          }}>
          SALFORD
        </Text>
        <Star size={11} color={colors.text} />
      </View>
      <Text
        allowFontScaling={false}
        numberOfLines={1}
        style={{
          fontFamily: jewelry ? fonts.logoJewelryLight : fonts.logoScarvesItalic,
          fontSize: 13,
          lineHeight: 16,
          letterSpacing: jewelry ? 0 : 2,
          color: colors.accent,
        }}>
        {jewelry ? 'jewelry' : 'scarfs'}
      </Text>
    </View>
  );
}
