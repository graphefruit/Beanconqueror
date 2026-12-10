import { Service } from '@angular/core';

import { numberText } from '../../stores/core/number-text';
import { VesselWords } from '../../stores/vessels/vessel-rules';
import { WaterWording } from '../water-section/water/water-wording';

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
