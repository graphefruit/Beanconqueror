/**
 * Connection rules (sections 2.3, 4 and 5.5 of the Acaia Open Protocol), as constants and
 * small pure helpers for the app's Bluetooth layer, which owns the timers and the writes.
 *
 * The sequence:
 * 1. Connect, discover the service (see SCALE_SERVICES), request an MTU (Android) BEFORE
 *    enabling notifications, then enable notifications on the notify characteristic.
 * 2. If `rules.needsHeartbeat`, send the heartbeat now and every HEARTBEAT_INTERVAL_MS.
 * 3. Send identify.
 * 4. After NOTIFICATION_REQUEST_DELAY_MS, send the notification request.
 * 5. While no frame has arrived, repeat 3 and 4 every IDENTIFY_RETRY_INTERVAL_MS.
 * Treat the connection as lost after CONNECTION_TIMEOUT_MS without a valid frame, and
 * disconnect.
 */

/** An MTU to request on Android, where the stack does not exchange it on its own. */
export const REQUESTED_MTU = 247;

/** Heartbeat period, only for names starting with PROCHBT (section 5.1). */
export const HEARTBEAT_INTERVAL_MS = 2000;

/** Wait between identify and the notification request (section 4, step 4). */
export const NOTIFICATION_REQUEST_DELAY_MS = 150;

/** Re-identify this often until the first message arrives (section 4, step 5). */
export const IDENTIFY_RETRY_INTERVAL_MS = 1000;

/** No valid frame for this long means the connection is lost (section 4). */
export const CONNECTION_TIMEOUT_MS = 5000;

/** Minimum gap between two timer commands, e.g. reset then start (section 5.5). */
export const TIMER_COMMAND_GAP_MS = 250;

/**
 * Whether the connection counts as lost: no valid frame for CONNECTION_TIMEOUT_MS or more.
 * The clock starts when the sequence starts, so a scale that never answers identify is
 * also lost after 5 s, while the identify retries run (as in Acaia's reference session).
 *
 * @param lastFrameAt when the last valid frame arrived, or null before the first one
 * @param startedAt when the connection sequence started (step 2 or 3)
 */
export function isConnectionLost(
  lastFrameAt: number | null,
  startedAt: number,
  now: number,
): boolean {
  return now - (lastFrameAt ?? startedAt) >= CONNECTION_TIMEOUT_MS;
}

/** How long to wait before the next timer command may be written. */
export function timerCommandDelay(
  lastTimerCommandAt: number | null,
  now: number,
): number {
  if (lastTimerCommandAt === null) {
    return 0;
  }
  return Math.max(0, lastTimerCommandAt + TIMER_COMMAND_GAP_MS - now);
}
