import type { Shot } from '../../brew-session/brew-session';
import type { SourceDevice } from '../../brew-session/rules/measure-sources';
import { storedNumber } from '../../classes/storedFields';
import type { IBaristamodeBrew } from '../../interfaces/brew/iBaristamodeBrew';
import type { IConnectedPreparationDevice } from '../../interfaces/preparationDevices/iConnectedPreparationDevice';
import { peakFlow } from '../brews/flow-stats-rules';
import { storedSeconds } from '../core/local-day';
import type { DeepReadonly } from '../core/read-only';
import { lagShotOf, targetMiss, type LagShot } from '../preparations/lag-rules';
import { baristaStops, type StopEntry } from '../preparations/machine-rules';
import { shotsNewestFirst } from './baristamode-brew-rules';

/** Rules of what the page of the barista mode shows of its shots, as pure functions. */

type StoredShot = DeepReadonly<IBaristamodeBrew>;

/** A shot as a row of its day shows it. */
export interface ShotRow {
  readonly uuid: string;
  /** Unix seconds. */
  readonly at: number;
  /** "P1", "P2", "P3" or "M"; '' where the machine has named none. */
  readonly program: string;
  /** Grams in the cup; undefined where nobody has weighed the shot. */
  readonly grams: number | undefined;
  /** Grams above the target, below it with a minus; undefined without a target or a weight. */
  readonly miss: number | undefined;
  readonly seconds: number;
}

/** How the last shot of a program hit the target that it had. */
export interface LastHit {
  readonly miss: number;
  /** Unix seconds. */
  readonly at: number;
  readonly isOfToday: boolean;
}

/** What the page needs of the shots of its machine. */
export interface MachineShots {
  /** Those of today, the newest first. */
  readonly today: readonly ShotRow[];
  /** By program, of the last shot that had a target and was weighed, whoever has stopped it. */
  readonly lastHits: ReadonlyMap<string, LastHit>;
  /** What all of them tell about the lags of the programs. */
  readonly lagShots: readonly LagShot[];
}

/** A program with the weight it stops at. */
export interface ProgramCell {
  /** Its target, 0 g for none, and how its lag does; its sheet begins with it. */
  readonly stop: StopEntry;
  readonly lastHit: LastHit | undefined;
}

/** How a whole shot has flowed, in grams per second. */
export interface FlowFigures {
  /** Over the seconds in which something flowed. */
  readonly average: number;
  readonly peak: number;
}

/** What a row takes of a shot; shotFields() gives it of one that could not be stored. */
type ShotOfRow = Pick<
  StoredShot,
  | 'config'
  | 'pressure_profile'
  | 'brew_time'
  | 'brew_beverage_quantity'
  | 'desired_beverage_quantity'
>;

/** Some numbers of older versions are stored as text. */
function missOf(shot: ShotOfRow): number | undefined {
  return targetMiss(
    storedNumber(shot.desired_beverage_quantity),
    storedNumber(shot.brew_beverage_quantity),
  );
}

export function shotRow(shot: ShotOfRow): ShotRow {
  const grams = storedNumber(shot.brew_beverage_quantity);
  return {
    uuid: shot.config.uuid,
    at: storedSeconds(shot.config.unix_timestamp) ?? 0,
    program: shot.pressure_profile ?? '',
    grams: grams > 0 ? grams : undefined,
    miss: missOf(shot),
    seconds: storedNumber(shot.brew_time),
  };
}

/**
 * The shots of the barista mode that the machine of method `preparation` has pulled. There can be
 * tens of thousands, and each one that is stored asks for this again: all of it comes from one walk
 * through them, and only those of today are sorted.
 *
 * @param today the start of the day in milliseconds, as AppClock says it
 */
export function machineShots(
  shots: readonly StoredShot[],
  preparation: string,
  today: number,
): MachineShots {
  const ofToday: StoredShot[] = [];
  const lastHits = new Map<string, LastHit>();
  const lagShots: LagShot[] = [];
  for (const shot of shots) {
    if (shot.method_of_preparation !== preparation) {
      continue;
    }
    const at = storedSeconds(shot.config?.unix_timestamp) ?? 0;
    const isOfToday = at * 1000 >= today;
    if (isOfToday) {
      ofToday.push(shot);
    }
    const miss = missOf(shot);
    const newest = lastHits.get(shot.pressure_profile)?.at ?? 0;
    if (miss !== undefined && at > newest) {
      lastHits.set(shot.pressure_profile, { miss, at, isOfToday });
    }
    const lagShot = lagShotOf(shot);
    if (lagShot) {
      lagShots.push(lagShot);
    }
  }
  return { today: shotsNewestFirst(ofToday).map(shotRow), lastHits, lagShots };
}

/** The programs of the machine in the order of its buttons. */
export function programCells(
  machine: DeepReadonly<IConnectedPreparationDevice>,
  { lastHits, lagShots }: MachineShots,
): ProgramCell[] {
  return baristaStops(machine, lagShots).map((stop) => ({
    stop,
    lastHit: lastHits.get(stop.program),
  }));
}

/**
 * Undefined where nothing flowed, and where the scale was gone by the end: what it has missed is
 * missing in both.
 *
 * @param away the devices of the shot that were gone by then
 */
export function flowFigures(
  { averageFlow, flow }: Shot,
  away: readonly SourceDevice[],
): FlowFigures | undefined {
  return averageFlow > 0 && !away.includes('scale')
    ? { average: averageFlow, peak: peakFlow(flow) }
    : undefined;
}
