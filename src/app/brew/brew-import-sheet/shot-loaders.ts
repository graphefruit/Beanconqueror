import { GaggimateDevice } from '../../../classes/preparationDevice/gaggimate/gaggimateDevice';
import { GaggiuinoDevice } from '../../../classes/preparationDevice/gaggiuino/gaggiuinoDevice';
import { MeticulousDevice } from '../../../classes/preparationDevice/meticulous/meticulousDevice';
import {
  gaggimateShotImport,
  gaggiuinoShotImport,
  meticulousShotImport,
  ShotImport,
  ShotSource,
} from '../../../stores/brews/shot-import-rules';

/** A shot in the list of the sheet "Import brew". */
export interface ShotEntry {
  readonly id: number | string;
  /** Unix seconds; 0 when the machine does not say. */
  readonly timestamp: number;
  readonly profile: string;
  /** Length and weight, when the list knows them already. */
  readonly ms?: number;
  readonly weight?: number;
  /** The whole shot; machines that list without the curve load it here. */
  readonly load: () => Promise<ShotImport>;
}

export interface ShotPage {
  readonly entries: readonly ShotEntry[];
  /** Older shots of a machine that lists in pages (Meticulous). */
  readonly more?: () => Promise<ShotPage>;
  /** Shots were there, but none could be read (GaggiMate firmware). */
  readonly problem?: { readonly key: string; readonly params?: object };
}

/** Lists the shots of one machine; a failing connection rejects. */
export interface ShotLoader {
  readonly source: ShotSource;
  /** The name of the machine, as the texts show it. */
  readonly machine: string;
  /** The text shown when the machine cannot be reached. */
  readonly unreachableKey: string;
  list(
    progress: (current: number, total: number) => void,
    cancelled: () => boolean,
  ): Promise<ShotPage>;
}

/** How a shot of the GaggiMate is taken over, from the settings of the app. */
export interface GaggimateImportOptions {
  readonly threshold: number;
  readonly targetTemperature: boolean;
  readonly maxRating: number;
  readonly step: number;
  /** The shot already imported into this brew, listed even when it is older. */
  readonly importedId: number;
  readonly importedTimestamp: number;
}

function entryOf(_shot: ShotImport): ShotEntry {
  return {
    id: _shot.id,
    timestamp: _shot.timestamp,
    profile: _shot.profile,
    ms: _shot.ms,
    weight: _shot.beverageQuantity,
    load: () => Promise.resolve(_shot),
  };
}

interface GaggimateIndexShot {
  readonly id: number | string;
  readonly timestamp: number;
  readonly profile: string;
  readonly profileId: string;
  readonly duration: number;
  readonly avgTemp: number;
  readonly rating?: number;
}

/**
 * The latest shots of the GaggiMate with their curve and notes, loaded one
 * by one (slow, so with progress); the shot imported into this brew first.
 */
export function gaggimateLoader(
  _device: GaggimateDevice,
  _options: GaggimateImportOptions,
): ShotLoader {
  return {
    source: 'GAGGIMATE',
    machine: 'GaggiMate',
    unreachableKey:
      'PREPARATION_DEVICE.TYPE_GAGGIMATE.ERROR_CONNECTION_COULD_NOT_BE_ESTABLISHED',
    async list(progress, cancelled) {
      const recent = await _device.getRecentShots();
      if (!recent) {
        throw new Error('GaggiMate shot list is not available');
      }
      const recentShots = JSON.parse(recent) as GaggimateIndexShot[];
      if (recentShots.length === 0) {
        return { entries: [] };
      }
      const toFetch = recentShots.slice(0, _device.getLatestShotsToImport());
      await addImportedShot(_device, _options, toFetch, recentShots);
      const entries: ShotEntry[] = [];
      for (let i = 0; i < toFetch.length && !cancelled(); i++) {
        progress(i + 1, toFetch.length);
        try {
          entries.push(
            entryOf(await gaggimateShot(_device, _options, toFetch[i])),
          );
        } catch (error) {
          // One unreadable shot does not hide the others.
          console.error('There was a problem fetching from GaggiMate:', error);
        }
      }
      return entries.length > 0 || cancelled()
        ? { entries }
        : {
            entries,
            problem: {
              key: 'PREPARATION_DEVICE.TYPE_GAGGIMATE.ERROR_RECENT_SHOT_LIST_EMPTY_POSSIBLE_VERSION_MISMATCH',
              params: {
                maxShotVersionSupported: _device.maxShotVersionSupported,
              },
            },
          };
    },
  };
}

async function gaggimateShot(
  _device: GaggimateDevice,
  _options: GaggimateImportOptions,
  _shot: GaggimateIndexShot,
): Promise<ShotImport> {
  const slog = await _device.getShotSlog(Number(_shot.id));
  return gaggimateShotImport(
    {
      id: Number(_shot.id),
      timestamp: _shot.timestamp,
      profile: _shot.profile,
      profileId: _shot.profileId,
      duration: _shot.duration,
      avgTemp: _shot.avgTemp,
      targetTemp: GaggimateDevice.returnTargetTemperatureForShotData(
        slog.samples,
      ),
      rating: _shot.rating ?? 0,
      brewFlow: GaggimateDevice.returnBrewFlowForShotData(
        slog.samples,
        slog.version,
      ),
      notes: await _device.getShotNotesFile(Number(_shot.id)),
    },
    _options,
  );
}

/**
 * Puts the shot imported into this brew first. Not among the recent shots
 * any more, it is looked up in the whole index; ids come anew after a reset
 * of the history, so a known timestamp has to match as well.
 */
async function addImportedShot(
  _device: GaggimateDevice,
  _options: GaggimateImportOptions,
  _toFetch: GaggimateIndexShot[],
  _recent: readonly GaggimateIndexShot[],
): Promise<void> {
  if (!_options.importedId) {
    return;
  }
  const isImported = (shot: GaggimateIndexShot) =>
    Number(shot.id) === Number(_options.importedId) &&
    (!_options.importedTimestamp ||
      shot.timestamp === _options.importedTimestamp);
  const index = _toFetch.findIndex(isImported);
  let imported =
    index >= 0 ? _toFetch.splice(index, 1)[0] : _recent.find(isImported);
  if (!imported) {
    try {
      imported = ((await _device.getAllShots()) as GaggimateIndexShot[]).find(
        isImported,
      );
    } catch (error) {
      console.error('There was a problem fetching from GaggiMate:', error);
    }
  }
  if (imported) {
    _toFetch.unshift(imported);
  }
}

/** The last six shots of the Gaggiuino, each with its curve. */
export function gaggiuinoLoader(
  _device: GaggiuinoDevice,
  _threshold: number,
): ShotLoader {
  return {
    source: 'GAGGIUINO',
    machine: 'Gaggiuino',
    unreachableKey:
      'PREPARATION_DEVICE.TYPE_GAGGIUINO.ERROR_CONNECTION_COULD_NOT_BE_ESTABLISHED',
    async list(progress, cancelled) {
      const lastId = await _device.getLastShotId();
      if (lastId === null || Number.isNaN(lastId)) {
        throw new Error('Gaggiuino is not reachable');
      }
      const ids: number[] = [];
      for (let id = lastId; id >= Math.max(1, lastId - 5); id--) {
        ids.push(id);
      }
      const entries: ShotEntry[] = [];
      for (let i = 0; i < ids.length && !cancelled(); i++) {
        progress(i + 1, ids.length);
        const data = await _device.getShotData(ids[i]);
        if (data?.datapoints) {
          entries.push(
            entryOf(
              gaggiuinoShotImport(
                {
                  id: ids[i],
                  timestamp: data.timestamp,
                  brewFlow: GaggiuinoDevice.returnBrewFlowForShotData(data),
                  rawData: data,
                },
                _threshold,
              ),
            ),
          );
        }
      }
      return { entries };
    },
  };
}

/** The whole history of the Meticulous in pages; the curve on choosing. */
export function meticulousLoader(
  _device: MeticulousDevice,
  _threshold: number,
): ShotLoader {
  const page = async (_before?: number): Promise<ShotPage> => {
    const history = (await _device.getHistory(_before)) ?? [];
    const last = history[history.length - 1]?.time;
    return {
      entries: history.map((_entry) => ({
        id: _entry.id,
        timestamp: Number(_entry.time) || 0,
        profile: _entry.profile?.name ?? _entry.name ?? '',
        load: async () => {
          const details = await _device.getHistoryEntryDetails(_entry.id);
          if (!details?.data) {
            throw new Error('Meticulous shot has no data');
          }
          return meticulousShotImport(details, _threshold);
        },
      })),
      more:
        history.length >= MeticulousDevice.PAGE_SIZE && last !== undefined
          ? () => page(last)
          : undefined,
    };
  };
  return {
    source: 'METICULOUS',
    machine: 'Meticulous',
    unreachableKey:
      'PREPARATION_DEVICE.TYPE_METICULOUS.ERROR_CONNECTION_COULD_NOT_BE_ESTABLISHED',
    list: () => page(),
  };
}
