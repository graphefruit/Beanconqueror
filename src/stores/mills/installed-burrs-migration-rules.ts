import { IMillBurr } from '../../interfaces/mill/iMill';
import { isStoredObject } from '../core/stored-entry-fields';
import {
  activeBurrs,
  BurrMill,
  burrSeconds,
  burrsOf,
  burrUses,
  installedBurr,
} from './burr-rules';

/**
 * The burrs that counted as installed until 9.0: of the active ones, the one
 * used, installed or added last; of equal times not the base burrs.
 */
function installedBefore(
  mill: BurrMill,
  storedBrews: readonly unknown[],
): { readonly burr: IMillBurr; readonly at: number } | undefined {
  const uses = burrUses(storedBrews, mill);
  let best: { burr: IMillBurr; at: number } | undefined;
  for (const burr of activeBurrs(mill)) {
    const at = Math.max(
      burrSeconds(uses.get(burr.config.uuid)?.lastAt),
      burrSeconds(burr.installed_at),
      burrSeconds(burr.config.unix_timestamp),
    );
    const base = burr.config.uuid === mill.config.uuid;
    if (!best || at > best.at || (at === best.at && !base)) {
      best = { burr, at };
    }
  }
  return best;
}

/**
 * Keeps the burrs installed that counted as installed so far, in place: stores
 * when they were, where the rule of `installedBurr` names others. It is asked
 * for all burrs, so archived ones do not take their place once they are
 * restored either. Returns how many grinders it changed; a second run on the
 * same brews changes nothing.
 */
export function keepInstalledBurrs(
  mills: readonly unknown[],
  storedBrews: readonly unknown[],
): number {
  let kept = 0;
  for (const mill of mills as readonly BurrMill[]) {
    if (!isStoredObject(mill) || !mill.config || burrsOf(mill).length < 2) {
      continue;
    }
    const before = installedBefore(mill, storedBrews);
    const burrs = burrsOf(mill);
    const now = installedBurr({
      config: mill.config,
      burrs: burrs.map((burr) => ({ ...burr, archived: false })),
    });
    if (before && before.burr.config.uuid !== now?.config.uuid) {
      const last = Math.max(
        ...burrs.map((burr) => burrSeconds(burr.installed_at)),
      );
      before.burr.installed_at = Math.max(before.at, last + 1);
      kept++;
    }
  }
  return kept;
}
