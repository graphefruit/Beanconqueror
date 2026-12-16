/**
 * The stop command (key 220) toggles the shot like the YOU button: sent to a
 * machine that has already stopped, it starts a new shot. Values change only
 * every ~300 ms, and a log showed the stop ~900 ms after the command, so a
 * blind resend at 600 ms restarted the shot. We resend only when a status sent
 * after the stop could have taken effect still shows the shot running; without
 * such a status we rather report a failed stop than risk a new shot.
 */

import { SanremoStopRoute } from './sanremo-shot-reference';

/** By now a machine that took the stop shows it; only a firmware that ignores it still runs. */
export const SANREMO_STOP_DEADLINE_MS = 3000;
/**
 * The Wi-Fi stop of YOUmod takes ~200 ms and never toggles, so a fresh status
 * that still runs after this time is an ignored stop and 245 follows.
 */
export const SANREMO_WS_STOP_RESEND_MS = 1000;
/** A status received earlier than this after the stop may still show the old running shot. */
export const SANREMO_FRESH_STATUS_MS = 900;
/**
 * A restart (e.g. the machine stopped itself at its volume limit and our stop
 * toggled it on again) shows ~900 ms after the command, so a 0 is only final
 * after this time.
 */
export const SANREMO_CONFIRM_AFTER_MS = 2000;
/** How long a stop requested during a reconnect waits for the connection. */
export const SANREMO_PENDING_STOP_MS = 5000;

export type SanremoStopStep = 'wait' | 'confirmed' | 'resend' | 'failed';

export interface SanremoStopWatch {
  /** How the stop is sent; without it key 220. */
  route?: SanremoStopRoute;
  /** The single allowed second stop has been sent. */
  resent: boolean;
  /** A status without a running shot was reported since the last stop. */
  sawEnd: boolean;
  groupStatus: number;
  statusPhase?: number;
  /** Shot volume of the latest status. */
  counterVol?: number;
  /** Highest shot volume reported with a running shot since the last stop. */
  maxRunningVol?: number;
  /** When the latest status arrived, in ms after the last stop; undefined before the first one. */
  statusAfterMs?: number;
}

/** elapsedMs counts from the last stop sent. */
export function nextSanremoStopStep(
  watch: SanremoStopWatch,
  elapsedMs: number,
): SanremoStopStep {
  if (!isWatchedShotShown(watch)) {
    return elapsedMs >= SANREMO_CONFIRM_AFTER_MS ? 'confirmed' : 'wait';
  }
  // An ended shot is always a fresh value, so running after it is a real restart.
  if (!watch.sawEnd && !hasSanremoVolumeRestarted(watch)) {
    const fresh = isFreshSanremoStatus(watch);
    const resendDue =
      watch.route === 'youmodWsStop' &&
      fresh &&
      elapsedMs >= SANREMO_WS_STOP_RESEND_MS;
    if (elapsedMs < SANREMO_STOP_DEADLINE_MS && !resendDue) {
      return 'wait';
    }
    if (!fresh) {
      return 'failed';
    }
  }
  return watch.resent ? 'failed' : 'resend';
}

/**
 * 1–4 are the shot programs; 5 (rinse) and 6 (paddle) are no shot, and a stop
 * with their id would cancel them.
 */
export function isSanremoShotRunning(groupStatus: number): boolean {
  return groupStatus >= 1 && groupStatus <= 4;
}

/**
 * Whether the machine brews: it reports a program, or a slot shot, which may
 * report no program, its running phase. A value that is not a number tells
 * nothing.
 */
export function isSanremoBrewing(
  groupStatus: number | undefined,
  statusPhase: number | undefined,
): boolean {
  const reported = (value: number | undefined) =>
    Number.isFinite(value) && value !== 0;
  return reported(groupStatus) || reported(statusPhase);
}

/**
 * Whether a status shows the shot a stop is for. Key 220 needs the program,
 * its id. A slot shot started with cmd 2 may report no program, so for 245 and
 * cmd 3, which never toggle, a running phase counts too.
 */
export function isSanremoShotShown(
  route: SanremoStopRoute | undefined,
  groupStatus: number,
  statusPhase: number,
): boolean {
  return (
    isSanremoShotRunning(groupStatus) ||
    (route !== undefined &&
      route !== 'key220' &&
      groupStatus !== 5 &&
      groupStatus !== 6 &&
      Number.isFinite(statusPhase) &&
      statusPhase !== 0)
  );
}

function isWatchedShotShown(watch: SanremoStopWatch): boolean {
  return isSanremoShotShown(
    watch.route,
    watch.groupStatus,
    watch.statusPhase ?? 0,
  );
}

export function isFreshSanremoStatus(watch: SanremoStopWatch): boolean {
  return (watch.statusAfterMs ?? -1) >= SANREMO_FRESH_STATUS_MS;
}

/**
 * A new shot counts its volume from 0, so a running shot with less volume than
 * before is a restart even when no status in between showed the end. A restart
 * cannot show before the stop took effect, so earlier drops are meter jitter,
 * and a 0 may be the counter cleared on the way to the end.
 */
export function hasSanremoVolumeRestarted(watch: SanremoStopWatch): boolean {
  return (
    isWatchedShotShown(watch) &&
    isFreshSanremoStatus(watch) &&
    watch.counterVol > 0 &&
    watch.counterVol < (watch.maxRunningVol ?? -1)
  );
}

/** Takes a status into the watch; the volume of an ended shot does not count. */
export function noteSanremoStopStatus(
  watch: SanremoStopWatch,
  groupStatus: number,
  counterVol: number,
  statusPhase?: number,
): void {
  watch.groupStatus = groupStatus;
  watch.statusPhase = statusPhase;
  watch.counterVol = counterVol;
  if (isWatchedShotShown(watch) && Number.isFinite(counterVol)) {
    watch.maxRunningVol = Math.max(
      watch.maxRunningVol ?? counterVol,
      counterVol,
    );
  }
}
