import { inject, Service } from '@angular/core';

import { numberText } from '../../stores/core/number-text';
import {
  isUnnamedVessel,
  vesselGrams,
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
 * The words of the vessel screens: the brews and the last use as the water
 * screens word them, and the empty weight as shown, "238 g", and as said,
 * "238 grams".
 */
@Service()
export class VesselWording {
  private readonly water = inject(WaterWording);
  public readonly language = this.water.language;
  public readonly t = this.water.t;

  public number(value: number): string {
    return this.water.number(value);
  }

  public brews(count: number): string {
    return this.water.brews(count);
  }

  public lastUsed(
    lastBrew: Record<string, unknown> | undefined,
  ): ReturnType<WaterWording['lastUsed']> {
    return this.water.lastUsed(lastBrew);
  }

  /** "238.5", without its unit. */
  public weight(value: number): string {
    return numberText(value, this.language(), { max: 1 });
  }

  public grams(value: number): string {
    return `${this.weight(value)}\u00a0g`;
  }

  public gramsSaid(value: number): string {
    return `${this.weight(value)} ${this.t('SETTINGS_STEPPER.UNIT_GRAMS')}`;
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

  /** The name of a vessel where its weight stands beside it: one without says so. */
  public title(vessel: Shown): string {
    return isUnnamedVessel(vessel)
      ? this.t('VESSEL.UNNAMED')
      : this.label(vessel).name;
  }

  /** The same where nothing else tells vessels without a name apart. */
  public titleSaid(vessel: Shown): string {
    const grams = vesselGrams(vessel);
    return isUnnamedVessel(vessel) && grams > 0
      ? this.t('VESSEL.UNNAMED_WEIGHT_SCREEN_READER', {
          weightInGrams: this.gramsSaid(grams),
        })
      : this.title(vessel);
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
