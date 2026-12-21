import { ImportProgress } from './folder-import-rules';

/** The collections the import sheet compares, with their row headings. */
export const SUMMARY_COLLECTIONS = [
  { collection: 'BREWS', labelKey: 'NAV_BREWS' },
  { collection: 'BEANS', labelKey: 'NAV_BEANS' },
  { collection: 'PREPARATION', labelKey: 'NAV_PREPARATION' },
  { collection: 'MILL', labelKey: 'NAV_MILL' },
] as const;

export type SummaryCollection =
  (typeof SUMMARY_COLLECTIONS)[number]['collection'];

/**
 * How many entries a backup or the device holds, and when the newest of them
 * was changed last, in milliseconds (undefined when no entry tells).
 */
export interface DataSummary {
  readonly counts: Readonly<Record<SummaryCollection, number>>;
  readonly newest: number | undefined;
}

export type ImportSummary =
  | { readonly kind: 'summary'; readonly summary: DataSummary }
  | { readonly kind: 'broken'; readonly problem: string };

interface ChangedEntry {
  readonly config?: {
    readonly updated_at?: unknown;
    readonly unix_timestamp?: unknown;
  };
}

/** When an entry was changed last: its change info, else its time in seconds. */
function changedAt(entry: unknown): number | undefined {
  const config = (entry as ChangedEntry | null)?.config;
  const updated = config?.updated_at;
  if (typeof updated === 'number' && updated > 0) {
    return updated;
  }
  const created = config?.unix_timestamp;
  return typeof created === 'number' && created > 0
    ? created * 1000
    : undefined;
}

/** What `lists` hold: the entries of each and when the newest was changed. */
export function summarize(
  lists: Readonly<Record<SummaryCollection, readonly unknown[]>>,
): DataSummary {
  const counts = {} as Record<SummaryCollection, number>;
  let newest: number | undefined;
  for (const { collection } of SUMMARY_COLLECTIONS) {
    counts[collection] = lists[collection].length;
    for (const entry of lists[collection]) {
      const at = changedAt(entry);
      if (at !== undefined && (newest === undefined || at > newest)) {
        newest = at;
      }
    }
  }
  return { counts, newest };
}

/**
 * What a backup holds, read before anything is replaced (summarize); a
 * collection the file lacks holds none. A file whose content is no object,
 * or one of whose compared collections is no list, is broken. Nothing is
 * imported or changed.
 */
export function importSummary(content: unknown): ImportSummary {
  if (content === null || typeof content !== 'object') {
    return { kind: 'broken', problem: 'The file holds no data' };
  }
  const file = content as Record<string, unknown>;
  const lists = {} as Record<SummaryCollection, readonly unknown[]>;
  for (const { collection } of SUMMARY_COLLECTIONS) {
    const entries = file[collection] ?? [];
    if (!Array.isArray(entries)) {
      return { kind: 'broken', problem: `${collection} is no list` };
    }
    lists[collection] = entries;
  }
  return { kind: 'summary', summary: summarize(lists) };
}

/** Translation key and parameters of the warning about an older file. */
export interface OlderFileWarning {
  readonly key: string;
  readonly params: { brews: number; beans: number };
}

/**
 * The warning when the file is older than the data on the device: its newest
 * entry is older, or it holds fewer brews or beans. Names how many brews and
 * beans of the device it lacks, when it lacks any.
 */
export function olderFileWarning(
  file: DataSummary,
  device: DataSummary,
): OlderFileWarning | undefined {
  const brews = Math.max(0, device.counts.BREWS - file.counts.BREWS);
  const beans = Math.max(0, device.counts.BEANS - file.counts.BEANS);
  const older =
    file.newest !== undefined &&
    device.newest !== undefined &&
    file.newest < device.newest;
  if (brews > 0 || beans > 0) {
    return { key: 'DATA_BACKUP.FILE_LACKS', params: { brews, beans } };
  }
  return older
    ? { key: 'DATA_BACKUP.FILE_OLDER', params: { brews, beans } }
    : undefined;
}

/**
 * The sentence about the backup before the import: in the browser none is
 * written; a device without entries saves only its settings, so the
 * sentence names only them.
 */
export function backupHintKey(
  device: DataSummary,
  savesBackup: boolean,
): string {
  if (!savesBackup) {
    return 'PRE_IMPORT_BACKUP_HINT_BROWSER';
  }
  return SUMMARY_COLLECTIONS.some(
    ({ collection }) => device.counts[collection] > 0,
  )
    ? 'PRE_IMPORT_BACKUP_HINT'
    : 'DATA_BACKUP.SETTINGS_BACKED_UP_FIRST';
}

/** A step of an import as the sheet lists it, in the order the app runs it. */
export type ImportStep = 'folder' | 'backup' | 'replace' | 'files';

export type StepState = 'waiting' | 'running' | 'done' | 'failed' | 'notRun';

/**
 * The steps of an import: reading the photos and graphs of a picked folder,
 * saving the current data where the app can (not in the browser), replacing
 * the data and putting the photos and graphs into the app.
 */
export function importSteps(
  fromFolder: boolean,
  savesBackup: boolean,
): ImportStep[] {
  return [
    ...(fromFolder ? (['folder'] as const) : []),
    ...(savesBackup ? (['backup'] as const) : []),
    'replace',
    'files',
  ];
}

const STEP_OF_PHASE: Readonly<Record<ImportProgress['phase'], ImportStep>> = {
  load: 'folder',
  backup: 'backup',
  save: 'replace',
  apply: 'files',
};

/** The step the import is in while it reports `phase`. */
export function stepOfPhase(phase: ImportProgress['phase']): ImportStep {
  return STEP_OF_PHASE[phase];
}

/**
 * The state of each step while `current` runs: the ones before are done,
 * the later ones wait. When the import failed in `current`, that step failed
 * and none after it ran, so no data is replaced after a failed backup.
 * `current` undefined means every step is done.
 */
export function stepStates(
  steps: readonly ImportStep[],
  current: ImportStep | undefined,
  failed = false,
): StepState[] {
  const at = current === undefined ? steps.length : steps.indexOf(current);
  return steps.map((_step, index) => {
    if (index < at) {
      return 'done';
    }
    if (index > at) {
      return failed ? 'notRun' : 'waiting';
    }
    return failed ? 'failed' : 'running';
  });
}

/**
 * The messages of a failed import after which the data is as it was. After
 * the others, the data may be imported in part or completely.
 */
const NOTHING_CHANGED = new Set([
  'PRE_IMPORT_BACKUP_FAILED',
  'IMPORT_UNSUCCESSFULLY_DATA_NOT_CHANGED',
  'FULL_IMPORT_FROM_DIRECTORY_NOT_READ',
]);

/** Whether the data is as it was after an import failed with `messageKey`. */
export function nothingChanged(messageKey: string): boolean {
  return NOTHING_CHANGED.has(messageKey);
}

/** When the newest automatic backup was written, for the sentence on top. */
export type BackupDay = 'none' | 'today' | 'yesterday' | 'earlier';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Whole calendar days in the local time zone from `written` to `now`, never
 * negative: a clock set back counts as today.
 */
export function calendarDaysSince(written: number, now: number): number {
  const startOfDay = (time: number) => new Date(time).setHours(0, 0, 0, 0);
  // Rounded: a day with a clock change has 23 or 25 hours.
  return Math.max(
    0,
    Math.round((startOfDay(now) - startOfDay(written)) / DAY_MS),
  );
}

export function backupDay(written: number | undefined, now: number): BackupDay {
  if (written === undefined) {
    return 'none';
  }
  const days = calendarDaysSince(written, now);
  return days === 0 ? 'today' : days === 1 ? 'yesterday' : 'earlier';
}
