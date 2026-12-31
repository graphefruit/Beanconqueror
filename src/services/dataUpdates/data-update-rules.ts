/** The data updates, in the order they run at the start. */
export const DATA_UPDATES: readonly string[] = [
  'UPDATE_1',
  'UPDATE_2',
  'UPDATE_3',
  'UPDATE_4',
  'UPDATE_5',
  'UPDATE_6',
  'UPDATE_7',
  'UPDATE_8',
  'UPDATE_9',
  'UPDATE_10',
  'UPDATE_11',
  'UPDATE_12',
  'UPDATE_13',
  'UPDATE_14',
  'UPDATE_15',
  'UPDATE_16',
  'UPDATE_17',
  'UPDATE_18',
  'UPDATE_19',
  'UPDATE_20',
  'UPDATE_21',
  'UPDATE_22',
];

/**
 * Whether a backup written before `_update` at an earlier start is kept
 * instead of a new one. An update runs once, so such a backup holds the
 * data before it. Data without a done update can lose its VERSION again
 * after its updates finished: then that backup is of older data, and it is
 * kept only when `_previousFailed`, what the last start stored by
 * nextFailedDataUpdate(), says `_update` stayed open.
 */
export function keepsEarlierMigrationBackup(
  _update: string,
  _noneDone: boolean,
  _previousFailed: unknown,
): boolean {
  return (
    !_noneDone ||
    (_previousFailed as Partial<FailedDataUpdate> | null | undefined)
      ?.update === _update
  );
}

/**
 * The data update that stayed open at the last starts in a row, stored on
 * this installation only.
 */
export interface FailedDataUpdate {
  update: string;
  starts: number;
}

/**
 * What is stored after a start at which `_failed` stayed open, undefined
 * when every update finished. `_previous` is what was stored before, of
 * any shape.
 */
export function nextFailedDataUpdate(
  _previous: unknown,
  _failed: string | undefined,
): FailedDataUpdate | undefined {
  if (_failed === undefined) {
    return undefined;
  }
  const previous = _previous as Partial<FailedDataUpdate> | null | undefined;
  const starts = previous?.starts;
  return {
    update: _failed,
    starts:
      previous?.update === _failed && Number.isInteger(starts)
        ? Number(starts) + 1
        : 1,
  };
}

/**
 * The hint shows once, at the second start in a row at which the same
 * update stayed open: one start can fail for a passing reason, such as
 * the app being closed.
 */
export function showsFailedDataUpdateHint(
  _failed: FailedDataUpdate | undefined,
): boolean {
  return _failed?.starts === 2;
}

/** What a start reports to Matomo about its data updates. */
export type DataUpdateSignal = 'done' | 'backup_failed' | `open:${string}`;

/**
 * The outcome of the data updates at a start, for the stop criteria of a
 * staged rollout. Undefined when no update was open on existing data at the
 * start: every later start and every new install would report done and
 * hide the few starts at which an update stayed open.
 */
export function dataUpdateSignal(
  _openAtStart: boolean,
  _backedUp: boolean,
  _firstOpen: string | undefined,
): DataUpdateSignal | undefined {
  if (!_openAtStart) {
    return undefined;
  }
  if (!_backedUp) {
    return 'backup_failed';
  }
  return _firstOpen === undefined ? 'done' : `open:${_firstOpen}`;
}

/** Whether the data was backed up before the data updates of a start. */
export function backedUpForUpdate(
  _signal: DataUpdateSignal | undefined,
): boolean {
  return _signal !== undefined && _signal !== 'backup_failed';
}

/**
 * The highest position in a brew order, `undefined` without one. Positions
 * that are null, undefined or NaN are skipped.
 */
export function highestOrderPosition(
  _order: Record<string, number>,
): number | undefined {
  let highest: number | undefined;
  for (const position of Object.values(_order)) {
    if (
      position !== null &&
      position !== undefined &&
      !Number.isNaN(position) &&
      (highest === undefined || position > highest)
    ) {
      highest = position;
    }
  }
  return highest;
}

/**
 * A crack time of a roast in seconds, as UPDATE_15 stores it; until then it
 * was entered in minutes. No roast cracks in its first minute or after an
 * hour, so a time from 60 on is in seconds already and stays. So the update
 * can run again on beans it has converted: when another one was not stored,
 * the app was closed before it was recorded, or VERSION was lost.
 */
export function crackInSeconds(_time: number | undefined): number | undefined {
  return _time > 0 && _time < 60 ? Math.round(_time * 60) : _time;
}
