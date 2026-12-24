/**
 * Typing counts as activity for the employee idle lock (audit 14): a hardware keyboard (an iPad's
 * Magic Keyboard) types without touching the screen, so the app's fields and search bars report
 * each change here, and the idle lock listens.
 */
const listeners = new Set<() => void>();

/** Something was typed. */
export function noteTyping() {
  for (const l of listeners) l();
}

/** Calls `listener` on each change typed; returns the way to stop. */
export function onTyping(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** The same handler, reporting the change first. */
export const typed =
  <A extends unknown[]>(handler: (...args: A) => void) =>
  (...args: A) => {
    noteTyping();
    handler(...args);
  };

/** Between a scanner's keys and the field that shows them. */
const MARGIN_MS = 150;
/** The last quick typing in a field: how to put back what it held before. */
let burst: { before: () => void; at: number; last: number } | null = null;
let undone = 0;

/**
 * As `typed`, for a field's own text: a Bluetooth scanner is a keyboard, so it also types its code
 * into the field in use (a cost, a customer's name). `undoTyping` takes it out again.
 */
export const typedInto =
  <T>(value: T, onChange: (next: T) => void) =>
  (next: T) => {
    noteTyping();
    const now = Date.now();
    // The change of the scan's last key, come after the scan was taken out.
    if (now - undone < MARGIN_MS) return;
    if (burst && now - burst.last <= MARGIN_MS) burst.last = now;
    else burst = { before: () => onChange(value), at: now, last: now };
    onChange(next);
  };

/** A scan that took `lasted` ms is known: what its keys typed goes, what a person typed stays. */
export function undoTyping(lasted: number) {
  const now = Date.now();
  if (burst && now - burst.at <= lasted + MARGIN_MS) {
    burst.before();
    undone = now;
  }
  burst = null;
}
