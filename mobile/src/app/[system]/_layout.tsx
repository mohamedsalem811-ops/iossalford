import { Redirect, router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, type ReactNode } from 'react';

import { ReminderSync } from '@/features/notifications/scheduler';
import { AutoBackup } from '@/backup/auto-backup';
import { KeyboardBar } from '@/components/keyboard-bar';
import { DbErrorScreen } from '@/screens/db-error';
import { SignInScreen, type SignInDeps } from '@/screens/sign-in';
import { employeesOf, OWNER, setMustChangePin, type Actor } from '@/staff/model';
import { shareWithOther, whenOpen, type SharedEvent } from '@/staff/guards';
import { LogGuard } from '@/staff/log-guard';
import {
  EMERGENCY_USED,
  EMERGENCY_WRONG,
  personOf,
  pinResetText,
  recordEmergency,
  recordEmergencyWrong,
  recordPinReset,
  recordSignIn,
  recordWrongPin,
} from '@/domain/activity';
import type { Ctx } from '@/domain/context';
import type { PinAccount } from '@/security/pin';
import { IdleLock } from '@/staff/idle-lock';
import { getStaff, saveStaff, useStaff } from '@/staff/store';
import { askFaceId, faceIdStatus, pinVault, rememberSystem } from '@/security/device';
import { useLock } from '@/state/lock';
import { CtxProvider, useCtx, useSystemDb } from '@/state/system-db';
import { fonts, ThemeProvider, useTheme, type SystemId } from '@/theme';
import { errorBoundary } from '@/components/error-screen';

/** Who a PIN account belongs to (for the log line of a wrong PIN). */
function actorOf(account: PinAccount): Actor {
  if (!account.startsWith('user.')) return OWNER;
  const id = account.slice('user.'.length);
  const e = getStaff().employees.find((x) => x.id === id);
  return { kind: 'employee', id, name: e?.name ?? 'موظف' };
}

/**
 * The PIN checks of one system. Wrong PINs and the emergency code happen before its database is
 * open: their log lines wait and are written when it opens (phase S3).
 */
const SYSTEM_NAMES = { jewelry: 'المجوهرات', scarves: 'الأوشحة' } as const;

/** A line for this system's log, and kept for the other's (K10: the owner sees it in either). */
function bothLogs(
  system: SystemId,
  write: (ctx: Ctx) => void,
  event: SharedEvent,
  who: Actor,
  summary: string,
) {
  whenOpen<Ctx>(system, write);
  shareWithOther(system, {
    event,
    person: personOf(who),
    summary: `${summary} (في نظام ${SYSTEM_NAMES[system]})`,
  });
}

const depsOf = (system: SystemId): SignInDeps => ({
  verify: async (account, pin) => {
    const r = await pinVault.verify(account, pin);
    // An attempt while locked is refused unchecked: not a wrong PIN.
    if (!r.ok && !('locked' in r)) {
      const who = actorOf(account);
      const lockedFor = r.lockedUntil ? r.lockedUntil - Date.now() : undefined;
      whenOpen<Ctx>(system, (ctx) => recordWrongPin(ctx, who, lockedFor));
    }
    return r;
  },
  lockedUntil: (account) => pinVault.lockedUntil(account),
  clearFailures: (account) => pinVault.clearFailures(account),
  faceIdStatus,
  askFaceId,
  hasPin: (account) => pinVault.hasPin(account),
  setPin: (account, pin) => pinVault.setPin(account, pin),
  emergencyKind: () => pinVault.emergencyKind(),
  checkEmergencyCode: async (code) => {
    const r = await pinVault.checkEmergencyCode(code);
    if (r.ok) bothLogs(system, recordEmergency, 'pin.emergency', OWNER, EMERGENCY_USED);
    else if (!('locked' in r))
      bothLogs(system, recordEmergencyWrong, 'pin.emergency.wrong', OWNER, EMERGENCY_WRONG);
    return r;
  },
  pinChanged: (id) => saveStaff(setMustChangePin(getStaff(), id, false)),
  pinReset: (who) =>
    bothLogs(system, (ctx) => recordPinReset(ctx, who), 'pin.reset', who, pinResetText(who)),
});
const signInDeps = { jewelry: depsOf('jewelry'), scarves: depsOf('scarves') };

const toChooser = () => router.replace('/');

/** A sheet opened from a link (or after a reload) still has the tabs under it. */
export const unstable_settings = { anchor: '(tabs)' };

/**
 * Everything inside one system: its colours, then its PIN (or Face ID), then its database.
 * Locking (background, switch, lock button) shows the login again in place of the screens.
 */
export default function SystemLayout() {
  const { system } = useLocalSearchParams<{ system: string }>();
  if (system !== 'jewelry' && system !== 'scarves') return <Redirect href="/" />;
  return (
    <ThemeProvider system={system}>
      <SystemGate key={system} system={system} />
    </ThemeProvider>
  );
}

function SystemGate({ system }: { system: SystemId }) {
  const { unlocked, unlock, lock, active } = useLock();
  // Coming straight from the other system (the switch, M1, or a link) locks it: going back to it
  // asks for its PIN again.
  const cameFromOther = unlocked !== null && unlocked !== system;
  useEffect(() => {
    if (cameFromOther) lock();
  }, [cameFromOther, lock]);
  const staff = useStaff();
  const onUnlock = useCallback(
    (who: Actor) => {
      rememberSystem(system);
      whenOpen<Ctx>(system, (ctx) => recordSignIn(ctx, who));
      unlock(system, who);
    },
    [system, unlock],
  );

  if (unlocked !== system) {
    return (
      <SignInScreen
        system={system}
        employees={employeesOf(staff, system)}
        deps={signInDeps[system]}
        onUnlock={onUnlock}
        onBack={toChooser}
        active={active}
      />
    );
  }
  return <SystemDb system={system} />;
}

/** The database opens only after the PIN; an error never deletes it (see DbErrorScreen). */
function SystemDb({ system }: { system: SystemId }) {
  const { result, retry } = useSystemDb(system);
  if (result.status !== 'ok') {
    return <DbErrorScreen system={system} result={result} onRetry={retry} onBack={toChooser} />;
  }
  return (
    <CtxProvider db={result.db} system={system}>
      <AutoBackupOfOpenSystem />
      <LogGuardOfOpenSystem />
      <ReminderSyncOfOpenSystem />
      <IdleLockOfSession>
        <SystemStack />
      </IdleLockOfSession>
    </CtxProvider>
  );
}

/** An employee (and the owner, if chosen) is locked after some minutes without a touch. */
function IdleLockOfSession({ children }: { children: ReactNode }) {
  const { actor, lock } = useLock();
  const settings = useStaff().lock;
  const enabled = actor?.kind === 'employee' || (actor?.kind === 'owner' && settings.ownerToo);
  return (
    <IdleLock enabled={enabled} lock={settings} onLock={lock}>
      {children}
    </IdleLock>
  );
}

/** The activity log's waiting lines and its check (phase S3). */
function LogGuardOfOpenSystem() {
  return <LogGuard ctx={useCtx()} />;
}

/** The open system's reminders on the device while the app is closed (J6). */
function ReminderSyncOfOpenSystem() {
  return <ReminderSync ctx={useCtx()} />;
}

/** A backup of the open system each time the app goes to the background. */
function AutoBackupOfOpenSystem() {
  return <AutoBackup ctx={useCtx()} />;
}

/**
 * The tabs, with forms, photos, the cart, checkout and receipts opening over them as iOS sheets with their
 * own header. Management screens open inside the Management tab (its own stack), so the tab bar stays.
 */
function SystemStack() {
  const { colors } = useTheme();
  const sheet = {
    presentation: 'modal' as const,
    headerShown: true,
    headerShadowVisible: false,
    headerStyle: { backgroundColor: colors.background },
    headerTintColor: colors.accent,
    headerTitleStyle: { fontFamily: fonts.semibold, color: colors.text },
    contentStyle: { backgroundColor: colors.background },
  };
  const halfSheet = {
    ...sheet,
    presentation: 'formSheet' as const,
    sheetGrabberVisible: true,
    sheetAllowedDetents: [0.7, 1],
  };
  return (
    <Stack
      screenOptions={{ headerShown: false }}
      // A sheet is drawn above the app, so the "تم" bar of the root layout would sit behind it:
      // each sheet gets its own, so a number pad (no return key) can always be closed.
      screenLayout={({ children, options }) =>
        options.presentation === 'modal' || options.presentation === 'formSheet' ? (
          <>
            {children}
            <KeyboardBar />
          </>
        ) : (
          children
        )
      }>
      <Stack.Screen name="product/[id]" options={sheet} />
      <Stack.Screen name="photo/[id]" options={sheet} />
      <Stack.Screen name="invoices/[id]" options={sheet} />
      <Stack.Screen name="design/[id]" options={sheet} />
      <Stack.Screen name="stock/[id]" options={halfSheet} />
      <Stack.Screen name="customer-form/[id]" options={sheet} />
      <Stack.Screen name="payment/[id]" options={halfSheet} />
      <Stack.Screen name="order-form" options={sheet} />
      <Stack.Screen name="order-pay/[id]" options={halfSheet} />
      <Stack.Screen name="order-buy/[id]" options={halfSheet} />
      <Stack.Screen name="repair-form" options={sheet} />
      <Stack.Screen name="repair-ticket/[id]" options={sheet} />
      <Stack.Screen name="return/[id]" options={sheet} />
      <Stack.Screen name="return-detail/[id]" options={sheet} />
      <Stack.Screen name="change-pin" options={sheet} />
      <Stack.Screen name="send" options={sheet} />
      <Stack.Screen name="set/[id]" options={sheet} />
      <Stack.Screen name="sets" options={sheet} />
      <Stack.Screen name="cart" options={sheet} />
      <Stack.Screen name="checkout" options={sheet} />
      <Stack.Screen name="sold/[id]" options={{ ...sheet, gestureEnabled: false }} />
      <Stack.Screen name="receipt/[id]" options={sheet} />
      <Stack.Screen name="add/[id]" options={halfSheet} />
      <Stack.Screen name="sizes/[id]" options={halfSheet} />
    </Stack>
  );
}

/** If this screen hits an unexpected error: a retry screen, and the error goes to the log. */
export const ErrorBoundary = errorBoundary('system');
