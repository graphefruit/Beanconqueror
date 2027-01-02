import { IBean } from '../../interfaces/bean/iBean';
import { storedSeconds } from '../core/local-day';
import { DeepReadonly } from '../core/read-only';
import { field, isStoredObject, textField } from '../core/stored-entry-fields';
import { burrIdOfBrew, BurrMill, shownBurrName } from '../mills/burr-rules';
import { brewSeconds, LastGrind, laterGrind } from '../mills/last-grind';
import { storedTime } from './bean-rules';
import { bagKey } from './pack-group-rules';

/** What the brews of several bags of one coffee tell about them. */

type PackBean = Pick<
  DeepReadonly<IBean>,
  'config' | 'frozenGroupId' | 'roastingDate'
>;

/** A grind size as it was entered, and the bag it was for. */
export interface PackGrindOf<T> {
  readonly text: string;
  readonly bean: T;
}

/** The grind sizes of the bags with one method, grinder and its burrs. */
export interface PackGrind<T> {
  /** Method, grinder and burrs in one key. */
  readonly key: string;
  readonly preparation: string;
  readonly mill: string;
  /** Only of a grinder with several burrs. */
  readonly burr: string;
  /** The one entered last. */
  readonly last: PackGrindOf<T>;
  /** The last one of other bags, the latest roast first, three at most. */
  readonly earlier: readonly PackGrindOf<T>[];
}

const EARLIER = 3;

/**
 * The stored `brews` with one of `beans` as their bean: a brew of several beans counts for
 * the one in this field alone, as in the statistics of a grinder. One whose grinder or
 * method is gone is left out.
 */
export function packGrinds<T extends PackBean>(
  brews: readonly unknown[],
  beans: readonly T[],
  mills: ReadonlyMap<string, BurrMill>,
  preparations: ReadonlyMap<string, unknown>,
): PackGrind<T>[] {
  const byUuid = new Map(beans.map((bean) => [bean.config.uuid, bean]));
  const uses = new Map<
    string,
    Pick<PackGrind<T>, 'preparation' | 'mill' | 'burr'> & {
      readonly bags: Map<string, LastGrind & { readonly bean: T }>;
    }
  >();
  for (const brew of brews) {
    if (!isStoredObject(brew)) {
      continue;
    }
    const bean = byUuid.get(textField(brew, 'bean'));
    const mill = mills.get(textField(brew, 'mill'));
    const preparation = textField(brew, 'method_of_preparation');
    if (!bean || !mill || !preparations.has(preparation)) {
      continue;
    }
    const burrs = { mill_burr: field(brew, 'mill_burr', '') };
    const key = [preparation, mill.config.uuid, burrIdOfBrew(mill, burrs)].join(
      '\u0000',
    );
    const use = uses.get(key) ?? {
      preparation,
      mill: mill.config.uuid,
      burr: shownBurrName(mill, burrs),
      bags: new Map<string, LastGrind & { readonly bean: T }>(),
    };
    uses.set(key, use);
    const bag = bagKey(bean);
    const kept = use.bags.get(bag);
    const later = laterGrind(kept, brew, brewSeconds(brew));
    if (later && later !== kept) {
      use.bags.set(bag, { ...later, bean });
    }
  }
  return [...uses]
    .flatMap(([key, { bags, ...use }]) => {
      const [last, ...others] = [...bags.values()].sort((a, b) => b.at - a.at);
      return last ? [{ key, ...use, last, earlier: latestRoasts(others) }] : [];
    })
    .sort((a, b) => b.last.at - a.last.at);
}

function latestRoasts<T extends PackBean>(
  grinds: readonly PackGrindOf<T>[],
): PackGrindOf<T>[] {
  const roasted = ({ bean }: PackGrindOf<T>) =>
    storedTime(bean.roastingDate) ?? -Infinity;
  return [...grinds]
    .sort((a, b) => roasted(b) - roasted(a) || 0)
    .slice(0, EARLIER);
}

/** The first and the last of these brews in unix seconds; undefined where none has a time. */
export function brewPeriod(
  brews: readonly unknown[],
): { readonly from: number; readonly to: number } | undefined {
  let period: { from: number; to: number } | undefined;
  for (const brew of brews) {
    const config = isStoredObject(brew) ? field(brew, 'config', null) : null;
    const at = storedSeconds(
      (config as { unix_timestamp?: unknown } | null)?.unix_timestamp,
    );
    if (at !== undefined) {
      period = {
        from: Math.min(period?.from ?? at, at),
        to: Math.max(period?.to ?? at, at),
      };
    }
  }
  return period;
}
