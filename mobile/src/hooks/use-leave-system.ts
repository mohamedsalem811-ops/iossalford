import { router } from 'expo-router';

import { saveBackup } from '@/backup/store';
import { logError } from '@/lib/error-log';
import { useLock } from '@/state/lock';
import { useCtx } from '@/state/system-db';

/** Leaving the open system by hand: to the other one's sign-in (M1), or to this one's. */
export function useLeaveSystem() {
  const ctx = useCtx();
  const { lock } = useLock();
  /** A backup first (skipped when nothing changed). */
  const backupNow = () => {
    try {
      saveBackup(ctx, 'auto');
    } catch (error) {
      // Never block locking or switching; the next backup tries again.
      logError('نسخة عند القفل أو التبديل', error);
    }
  };
  return {
    switchSystem: () => {
      backupNow();
      // The gate of the other system locks this one (see [system]/_layout).
      const system = ctx.system === 'jewelry' ? 'scarves' : 'jewelry';
      router.replace({ pathname: '/[system]', params: { system } });
    },
    lockSystem: () => {
      backupNow();
      lock();
    },
  };
}
