import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef } from 'react';

import KeyCommands from '../../modules/key-commands/src/KeyCommandsModule';

import { SCAN_END_MS, scanReader, type Scan } from './scan-keys';
import { noteTyping, undoTyping } from './typing';

type OnScan = (scan: Scan) => void;

/** The screens that scan, the one in front last: it alone gets the scan. */
let screens: OnScan[] = [];

/** Gives a scan to the screen in front (the scanner's keys end here; tests start here). */
export function runScan(scan: Scan) {
  noteTyping();
  undoTyping(scan.lasted);
  screens[screens.length - 1]?.(scan);
}

const reader = scanReader();
let ending: ReturnType<typeof setTimeout> | undefined;
let listening = false;
/** Once: the keys of a Bluetooth scanner, in the installed app only. */
function listen() {
  if (listening || !KeyCommands) return;
  listening = true;
  KeyCommands.addListener('onKey', ({ code, at }) => {
    clearTimeout(ending);
    const scan = reader.key(code, at);
    if (scan) return runScan(scan);
    ending = setTimeout(() => {
      const late = reader.end();
      if (late) runScan({ ...late, lasted: late.lasted + SCAN_END_MS });
    }, SCAN_END_MS);
  });
}

/** While this screen is in front, a Bluetooth scanner's code goes to `onScan`. */
export function useScanner(onScan: OnScan, enabled = true) {
  const latest = useRef(onScan);
  useEffect(() => {
    latest.current = onScan;
  });
  useFocusEffect(
    useCallback(() => {
      if (!enabled) return;
      const run: OnScan = (scan) => latest.current(scan);
      screens = [...screens, run];
      listen();
      KeyCommands?.watchKeys(true);
      return () => {
        screens = screens.filter((s) => s !== run);
        if (!screens.length) KeyCommands?.watchKeys(false);
      };
    }, [enabled]),
  );
}
