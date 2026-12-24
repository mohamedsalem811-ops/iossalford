/**
 * Code 128 (M4): the bars printed on the shop's labels, for a piece's own code (RNG-0007). Set B:
 * every letter, digit and sign of a keyboard.
 */

/** The widths of bar, space, bar… of each symbol: 0-102 values, 103-105 starts, 106 stop. */
const SYMBOLS =
  '212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 114131 311141 411131 211412 211214 211232 2331112'.split(
    ' ',
  );
const START_B = 104;
const STOP = 106;
/** The white space a reader needs on each side, in modules. */
export const QUIET = 10;

/** True when the code can be printed as bars. */
export const canBarcode = (code: string) => /^[ -~]{1,40}$/.test(code);

/** The symbols of a code: start, its letters, the check symbol and the stop. */
export function code128Values(code: string): number[] {
  if (!canBarcode(code)) throw new Error('not a Code 128 text');
  const data = [...code].map((ch) => ch.charCodeAt(0) - 32);
  const check = data.reduce((sum, v, i) => sum + v * (i + 1), START_B) % 103;
  return [START_B, ...data, check, STOP];
}

/** The bars as an SVG path one unit high, and the width in modules with the white sides. */
export function code128Path(code: string): { path: string; width: number } {
  let x = QUIET;
  let path = '';
  for (const v of code128Values(code))
    [...SYMBOLS[v]].forEach((w, i) => {
      if (i % 2 === 0) path += `M${x} 0h${w}v1h-${w}z`;
      x += Number(w);
    });
  return { path, width: x + QUIET };
}
