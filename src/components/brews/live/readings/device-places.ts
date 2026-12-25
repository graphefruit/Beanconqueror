import type { AppText } from '../../../../interfaces/i18n/appText';
import type { ReadingCell } from '../../../../stores/brews/device-line-rules';
import { liveValueName } from '../../../../stores/brews/live-view-rules';
import { figureWidth } from './figure-width';
import { saidTogether, type ReadingPlace } from './reading-place';

/** How the places of a card stand there. */
export interface DevicePlacesLook {
  /** What tells them apart, see cellsNamedBy(). */
  readonly names: 'device' | 'value';
  /** Something below them says already what is wrong with a device. */
  readonly isWarned: boolean;
}

/**
 * The places of what the devices of a brew send, each a key that leads to them. One that
 * stands alone has the room to say how its device stands.
 */
export function devicePlaces(
  cells: readonly ReadingCell[],
  { names, isWarned }: DevicePlacesLook,
  t: AppText,
): ReadingPlace[] {
  const weighsTwo = cells.some(({ value }) => value === 'secondWeight');
  const suppliers = { secondWeight: weighsTwo ? ('scale' as const) : null };
  const isAlone = cells.length === 1;
  return cells.map(({ value, name: device, state, note, longest, away }) => {
    const { label, unit, unitSaid } = liveValueName(value, suppliers);
    const name = names === 'device' ? device : t(label);
    return {
      value,
      unit,
      width: figureWidth({ text: longest }),
      name: note && !isAlone ? [`${name} `, { strong: note }] : name,
      ...(isAlone && !isWarned && { state }),
      said: {
        before: t(label),
        unit: t(unitSaid),
        after: saidTogether(device, state),
      },
      isAway: away,
      isQuiet: false,
      tap: 'devices',
    };
  });
}
