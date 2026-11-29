import { PREPARATION_TYPES } from '../../enums/preparations/preparationTypes';
import { IBean } from '../../interfaces/bean/iBean';
import { IMill } from '../../interfaces/mill/iMill';
import { IPreparation } from '../../interfaces/preparation/iPreparation';
import { DeepReadonly } from '../core/read-only';
import { millLists } from '../mills/mill-rules';
import { hasDeviceConnection } from '../preparations/preparation-rules';

/** Rules of the barista mode's machine screen, as pure functions of store data. */

export interface BaristaPreselection {
  bean: string | undefined;
  preparation: string | undefined;
  mill: string | undefined;
}

/**
 * What a shot starts with: the first open bean and mill by name, and the first
 * open Sanremo YOU with its machine connected, in stored order.
 */
export function baristaPreselection(
  beans: readonly DeepReadonly<IBean>[],
  preparations: readonly DeepReadonly<IPreparation>[],
  mills: readonly DeepReadonly<IMill>[],
): BaristaPreselection {
  const bean = beans
    .filter((entry) => !entry.finished)
    .sort((a, b) => (a.name ?? '').localeCompare(b.name ?? ''))[0];
  const preparation = preparations.find(
    (entry) =>
      !entry.finished &&
      hasDeviceConnection(entry) &&
      entry.type === PREPARATION_TYPES.SANREMO_YOU,
  );
  return {
    bean: bean?.config.uuid,
    preparation: preparation?.config.uuid,
    mill: millLists(mills).open[0]?.config.uuid,
  };
}

/**
 * The status a screen reader announces when a connection changes: none for
 * the first reading, which the screen shows when it opens, and none while it
 * stays the same.
 */
export function connectionAnnouncement(
  previous: boolean | undefined,
  next: boolean,
): 'CONNECTED' | 'DISCONNECTED' | undefined {
  if (previous === undefined || previous === next) {
    return undefined;
  }
  return next ? 'CONNECTED' : 'DISCONNECTED';
}
