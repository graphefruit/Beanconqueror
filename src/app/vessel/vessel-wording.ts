import { Service } from '@angular/core';

import { numberText } from '../../stores/core/number-text';
import {
  VesselLabel,
  vesselLabel,
  VesselWords,
} from '../../stores/vessels/vessel-rules';
import { WaterWording } from '../water-section/water/water-wording';

interface Shown {
  readonly name?: unknown;
  readonly weight?: unknown;
}

/**
 * The words of the vessel screens: those of the waters (brews, the last
 * use) and the empty weight as shown, "238 g", and as said, "238 grams".
 */
@Service()
export class VesselWording extends WaterWording {
  public grams(value: number): string {
    return `${numberText(value, this.language(), { max: 1 })}\u00a0g`;
  }

  public gramsSaid(value: number): string {
    return `${numberText(value, this.language(), { max: 1 })} ${this.t('SETTINGS_STEPPER.UNIT_GRAMS')}`;
  }

  /** Name and weight as shown (vesselLabel): "Carafe" over "238 g". */
  public label(vessel: Shown): VesselLabel {
    return vesselLabel(vessel, (value) => this.grams(value));
  }

  /** "Carafe, 238 grams", as a screen reader says it. */
  public labelSaid(vessel: Shown): string {
    const label = vesselLabel(vessel, (value) => this.gramsSaid(value));
    return [label.name, label.weight].filter((part) => part !== '').join(', ');
  }

  public shownWords(): VesselWords {
    return {
      grams: (value) => this.grams(value),
      brews: (count) => this.brews(count),
    };
  }

  public saidWords(): VesselWords {
    return {
      grams: (value) => this.gramsSaid(value),
      brews: (count) => this.brews(count),
    };
  }
}
