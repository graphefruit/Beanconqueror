import { Settings } from '../../classes/settings/settings';
import { PreparationDeviceType } from '../../enums/preparationDevice/preparationDeviceType';
import { ISettings } from '../../interfaces/settings/iSettings';
import {
  IncompleteExportError,
  NotABackupError,
} from '../../services/backup-format-rules';
import { toPlainData } from '../core/read-only';

/** The content of a backup file: a list for each stored collection. */
export type BackupContent = Record<string, unknown>;

/** A chosen file read for an import, or why it is not imported. */
export type BackupReading =
  | { readonly kind: 'backup'; readonly content: BackupContent }
  | {
      readonly kind: 'refused';
      readonly messageKey:
        | 'IMPORT_NOT_A_BACKUP'
        | 'IMPORT_ONLY_PART_OF_BACKUP'
        | 'INVALID_FILE_DATA';
      readonly problem: string | Error;
    };

/** The reading of a file that is not imported, with the text to show. */
export function refused(
  messageKey: Extract<BackupReading, { kind: 'refused' }>['messageKey'],
  problem: string | Error,
): BackupReading {
  return { kind: 'refused', messageKey, problem };
}

/**
 * Why a zip whose reading failed with `error` is not imported: it holds no
 * backup, or only a part of a split one. Undefined for any other error,
 * such as one of the file system, which is no answer about the file.
 */
export function zipRefusal(error: unknown): BackupReading | undefined {
  if (error instanceof NotABackupError) {
    return refused('IMPORT_NOT_A_BACKUP', error.message);
  }
  if (error instanceof IncompleteExportError) {
    return refused('IMPORT_ONLY_PART_OF_BACKUP', error.message);
  }
  return undefined;
}

type Fields = Record<string, unknown>;

/**
 * The content of `backup` as it is imported: each list of `lists` the file
 * lacks is an empty one, the filters are the empty ones for the highest
 * ratings of `current`, as the imported ones can name entries that are
 * gone, the brew view is text, and an order of the brew fields in the
 * structure before `before` gives way to the one of this version; a flat
 * list of the brew fields that is no list of texts is left out.
 * `backup` stays as it is. Throws a TypeError when it holds no settings.
 */
export function backupToImport(
  backup: BackupContent,
  lists: readonly string[],
  current: Pick<ISettings, 'brew_rating' | 'bean_rating'>,
): BackupContent {
  const content: BackupContent = { ...backup };
  for (const list of lists) {
    content[list] ??= [];
  }
  const [settings, ...others] = content.SETTINGS as unknown[];
  if (settings === null || typeof settings !== 'object') {
    throw new TypeError('The file holds no settings');
  }
  const fresh = new Settings();
  fresh.brew_rating = current.brew_rating;
  fresh.bean_rating = current.bean_rating;
  const imported = settings as Fields;
  const order = imported.brew_order as
    { before?: unknown; fields?: unknown } | undefined;
  content.SETTINGS = [
    {
      ...imported,
      brew_filter: {
        ARCHIVED: fresh.GET_BREW_FILTER(),
        OPEN: fresh.GET_BREW_FILTER(),
      },
      bean_filter: {
        OPEN: fresh.GET_BEAN_FILTER(),
        ARCHIVED: fresh.GET_BEAN_FILTER(),
      },
      // An export stores the view as a number.
      brew_view: `${imported.brew_view as string}`,
      brew_order:
        order?.before === undefined
          ? toPlainData(new Settings().brew_order)
          : withTextFields(order),
    },
    ...others,
  ];
  return content;
}

/**
 * `order` with its flat list of the brew fields only when that is a list of
 * texts; otherwise the parts give the order.
 */
function withTextFields(order: { fields?: unknown }): object {
  const { fields, ...parts } = order;
  return Array.isArray(fields) &&
    fields.every((field) => typeof field === 'string')
    ? order
    : parts;
}

/** The machines whose brews can be exported with what stopped them. */
export type BrewByWeightMachine = 'xenia' | 'sanremo';

const MACHINE_TYPES: Record<BrewByWeightMachine, PreparationDeviceType> = {
  xenia: PreparationDeviceType.XENIA,
  sanremo: PreparationDeviceType.SANREMO_YOU,
};

interface ConnectedPreparation {
  readonly config: { readonly uuid: string };
  readonly connectedPreparationDevice?: {
    readonly type: PreparationDeviceType;
  };
}

interface MachineBrew {
  readonly method_of_preparation: string;
  readonly flow_profile?: string | null;
  readonly preparationDeviceBrew?: {
    readonly params?: {
      readonly brew_by_weight_active?: boolean;
      readonly stopAtWeight?: number;
    };
  };
}

function machinesOf(
  machine: BrewByWeightMachine,
  preparations: readonly ConnectedPreparation[],
): ConnectedPreparation[] {
  return preparations.filter(
    (preparation) =>
      preparation.connectedPreparationDevice?.type === MACHINE_TYPES[machine],
  );
}

/** Whether a preparation method is connected to a machine of the kind. */
export function hasMachine(
  machine: BrewByWeightMachine,
  preparations: readonly ConnectedPreparation[],
): boolean {
  return machinesOf(machine, preparations).length > 0;
}

/**
 * The brews with a graph that were made on a machine of the kind and
 * stopped by weight; of more than `max`, the `max` newest, newest first.
 */
export function brewsStoppedByWeight<B extends MachineBrew>(
  machine: BrewByWeightMachine,
  preparations: readonly ConnectedPreparation[],
  brews: readonly B[],
  max = 200,
): B[] {
  const uuids = new Set(
    machinesOf(machine, preparations).map((each) => each.config.uuid),
  );
  const stopped = brews.filter((brew) => {
    const params = brew.preparationDeviceBrew?.params;
    return (
      !!brew.flow_profile &&
      uuids.has(brew.method_of_preparation) &&
      (machine === 'xenia'
        ? params?.brew_by_weight_active === true
        : (params?.stopAtWeight ?? 0) > 0)
    );
  });
  // The Excel file grows too large with more.
  return stopped.length > max ? stopped.reverse().slice(0, max) : stopped;
}

/** What a chosen file holds, as its type tells: a zip, a JSON or an Excel file. */
export type ImportKind = 'zip' | 'json' | 'xlsx';

/**
 * What a file chosen for an import is: by the type the device reports, or,
 * where the browser chose it and no type is passed, by the ending of its
 * name. Undefined for anything else.
 */
export function importKind(
  name: string,
  mime?: string,
): ImportKind | undefined {
  if (mime === undefined) {
    const ending = name.substring(name.lastIndexOf('.') + 1).toLowerCase();
    return (['zip', 'json', 'xlsx'] as const).find((kind) => kind === ending);
  }
  // At position 0 the type would lack its "application/vnd." part.
  if (mime.indexOf('openxmlformats-officedocument.spreadsheetml.sheet') > 0) {
    return 'xlsx';
  }
  if (mime.includes('zip')) {
    return 'zip';
  }
  return mime.includes('json') ? 'json' : undefined;
}
