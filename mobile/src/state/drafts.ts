/**
 * What was typed in a new form when the app locked (M1). Leaving the app, or the idle lock, closes
 * every screen, so a half-filled piece, order, repair, customer or checkout is kept and offered
 * again when the same person opens the same form. Closing a form by hand keeps nothing.
 *
 * Only new entries: an edit kept for hours could put an old stock or price back over newer ones.
 * Kept in a small file in the app's private folder (like the open cart), for half a day.
 */
import { File } from 'expo-file-system';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';

import { privateRoot } from '@/lib/storage';
import type { SystemId } from '@/theme';

import { currentActorKey, getActor } from './session';

const KEEP_MS = 12 * 3600_000;

type Kept = Record<string, { at: number; value: unknown }>;

const draftsFile = (system: SystemId, person: string) =>
  new File(privateRoot(), `drafts-${system}-${person.replace(/[^\w-]/g, '-')}.json`);

/** The drafts of a person, without the old ones; none when the file is missing or unreadable. */
function readAll(system: SystemId, person: string): Kept {
  try {
    const file = draftsFile(system, person);
    if (!file.exists) return {};
    const all = JSON.parse(file.textSync()) as Kept;
    const now = Date.now();
    return Object.fromEntries(
      Object.entries(all).filter(([, d]) => now - d.at >= 0 && now - d.at < KEEP_MS),
    );
  } catch {
    return {};
  }
}

function writeAll(system: SystemId, person: string, all: Kept) {
  try {
    const file = draftsFile(system, person);
    if (Object.keys(all).length > 0) file.writeSync(JSON.stringify(all));
    else if (file.exists) file.delete();
  } catch {
    // Only a convenience: the form simply opens empty.
  }
}

/**
 * Keeps `value` when the app locks with the form open, if it differs from `empty`. `name` null: a
 * form that keeps nothing (an edit). Used with `readDraft`, which gives it back.
 */
export function useKeepDraft<T extends object>(
  system: SystemId,
  name: string | null,
  value: T,
  empty: T,
) {
  const [person] = useState(currentActorKey);
  const latest = useRef({ value, empty });
  useLayoutEffect(() => {
    latest.current = { value, empty };
  });
  // The form has it now: it is not offered twice.
  useEffect(() => {
    if (!name) return;
    const { [name]: mine, ...rest } = readAll(system, person);
    if (mine) writeAll(system, person, rest);
  }, [system, name, person]);
  // A layout effect: it runs as the screens close, before iOS puts the app to sleep.
  useLayoutEffect(
    () => () => {
      // Someone still signed in: the form was saved or closed by hand.
      if (!name || getActor() !== null) return;
      const now = latest.current;
      if (JSON.stringify(now.value) === JSON.stringify(now.empty)) return;
      writeAll(system, person, {
        ...readAll(system, person),
        [name]: { at: Date.now(), value: now.value },
      });
    },
    [system, name, person],
  );
}

/** What this person had typed in this form when the app locked, or null. */
export function readDraft<T extends object>(system: SystemId, name: string | null): T | null {
  if (!name) return null;
  return (readAll(system, currentActorKey())[name]?.value as T | undefined) ?? null;
}

/**
 * A new form's state, given back as it was when the app locked. Photos are not kept (the file goes
 * with the form): `withoutPhotos` empties them in what is kept.
 */
export function useDraftForm<T extends object>(
  system: SystemId,
  name: string | null,
  start: () => T,
  withoutPhotos: (form: T) => T = (f) => f,
) {
  const [empty] = useState(start);
  const [draft] = useState(() => readDraft<T>(system, name));
  const [form, setForm] = useState<T>(() => ({ ...empty, ...draft }));
  const [restored, setRestored] = useState(draft !== null);
  useKeepDraft(system, name, withoutPhotos(form), withoutPhotos(empty));
  const startOver = () => {
    setForm(empty);
    setRestored(false);
  };
  return { form, setForm, restored, startOver };
}
