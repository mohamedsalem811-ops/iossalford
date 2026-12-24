/**
 * Telling a barcode scanner from a person typing (M4). A Bluetooth scanner is a keyboard: it types
 * the whole code in a fraction of a second, then Return. Keys come as their place on the keyboard
 * (USB key codes), so the code is right even when the iPad's keyboard is set to Arabic.
 */

const ENTER = new Set([40, 43, 88]); // Return, Tab, the number pad's Enter
const isModifier = (code: number) => code >= 224 && code <= 231;

/** The letter, digit or sign at a place of the keyboard, or null. */
export function keyChar(code: number): string | null {
  if (code >= 4 && code <= 29) return String.fromCharCode(65 + code - 4);
  if (code >= 30 && code <= 38) return String(code - 29);
  if (code === 39 || code === 98) return '0';
  if (code >= 89 && code <= 97) return String(code - 88);
  return { 44: ' ', 45: '-', 86: '-', 55: '.', 99: '.', 56: '/', 84: '/' }[code] ?? null;
}

/** The longest wait inside a scan, and the average a person can't reach over a whole code. */
const MAX_GAP_MS = 120;
const MAX_AVERAGE_MS = 50;
const MIN_LENGTH = 4;
/** Without a Return at the end, the scan is over after this long. */
export const SCAN_END_MS = 200;

/** `lasted`: how long the scan took, in ms: what it typed into a field began that long ago. */
export type Scan = { code: string; lasted: number };

export function scanReader() {
  let text = '';
  let start = 0;
  let last = 0;
  const take = (): Scan | null => {
    const lasted = last - start;
    const scan =
      text.length >= MIN_LENGTH && lasted / (text.length - 1) <= MAX_AVERAGE_MS
        ? { code: text, lasted }
        : null;
    text = '';
    return scan;
  };
  return {
    /** A key pressed at `at` (ms). A scan when this key ends one. */
    key(code: number, at: number): Scan | null {
      if (isModifier(code)) return null;
      const late = at - last > MAX_GAP_MS;
      if (ENTER.has(code)) {
        if (late) text = '';
        return take();
      }
      const char = keyChar(code);
      if (!char) {
        text = '';
        return null;
      }
      if (late || !text) {
        text = '';
        start = at;
      }
      text += char;
      last = at;
      return null;
    },
    /** Nothing came for SCAN_END_MS: what was read so far, if it was a scan. */
    end: take,
  };
}

/**
 * The camera reads the same barcode many times a second: a code counts once, and again only after
 * it was out of sight for a moment.
 */
export function codeGate(awayMs = 1200) {
  let code = '';
  let seen = 0;
  return (next: string, now: number): boolean => {
    const again = next === code && now - seen < awayMs;
    code = next;
    seen = now;
    return !again;
  };
}
