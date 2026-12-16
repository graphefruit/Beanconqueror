import { inject, Pipe, PipeTransform } from '@angular/core';

import { vesselText } from '../../stores/vessels/vessel-rules';
import { VesselWording } from './vessel-wording';

/** A vessel in one line on brew card and detail: "Carafe · 238 g" (V5-26 a). */
@Pipe({ name: 'vesselText' })
export class VesselTextPipe implements PipeTransform {
  private readonly words = inject(VesselWording);

  public transform(
    vessel: { readonly name?: unknown; readonly weight?: unknown } | undefined,
  ): string {
    return vessel ? vesselText(vessel, (value) => this.words.grams(value)) : '';
  }
}
