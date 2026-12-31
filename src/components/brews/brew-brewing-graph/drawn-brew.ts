import type { Signal } from '@angular/core';

import type { Suppliers } from '../../../brew-session/rules/measure-sources';
import type { PreparationDeviceType } from '../../../enums/preparationDevice/preparationDeviceType';
import type { MarkOptions } from '../graph/brew-marks';

/**
 * What the live graph draws of a brew besides what its session tells. The form says it, and the
 * graph knows nothing else of the form.
 */
export interface DrawnBrew {
  /**
   * What kind of device delivers each value. One of the brew that runs keeps its place while it
   * is away: its values go on once it is back.
   */
  readonly suppliers: Signal<Suppliers>;
  /** The machine that is connected; that of a brew that runs also while it is out of reach. */
  readonly machine: Signal<PreparationDeviceType | undefined>;
  /** The scale has come back and has sent nothing since. */
  readonly scaleIsSilent: Signal<boolean>;
  /** What its stop weight is marked by; asked on each check, as most of it is plain. */
  readonly stop: () => Omit<MarkOptions, 'firstDripTappable'>;
  /** The form has a field for the first drip, which it builds later than the graph. */
  readonly hasFirstDripField: () => boolean;
  /** Opens that field, from a tap on the mark. */
  readonly changeFirstDrip: (tap: Event) => void;
}
