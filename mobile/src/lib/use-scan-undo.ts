import { useRef } from 'react';

/** Between the scanner's keys and the field that shows them. */
const MARGIN_MS = 150;

/**
 * A Bluetooth scanner also types its code into the field in use (a cost, a quantity). `type` is
 * how fields change the form; when a scan is known, `undo` puts back the form as it was before the
 * scan's own keys. What a person typed before it stays: nobody types and scans at once.
 */
export function useScanUndo<T>(value: T, setValue: (next: T | ((v: T) => T)) => void) {
  const before = useRef<{ value: T; at: number; last: number } | null>(null);
  return {
    type: (next: (v: T) => T) => {
      const now = Date.now();
      const b = before.current;
      if (!b || now - b.last > MARGIN_MS) before.current = { value, at: now, last: now };
      else b.last = now;
      setValue(next);
    },
    /** `lasted`: how long the scan took, in ms. */
    undo: (lasted: number) => {
      const b = before.current;
      before.current = null;
      if (b && Date.now() - b.at <= lasted + MARGIN_MS) setValue(b.value);
    },
  };
}
