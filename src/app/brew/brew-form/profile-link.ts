import { inject, Injectable } from '@angular/core';

import { UIHelper } from '../../../services/uiHelper';
import { BrewEntryState } from './brew-entry-state';

/** The page that the brew profile names, in the browser of the phone. */
@Injectable()
export class ProfileLink {
  private readonly brew = inject(BrewEntryState);
  private readonly uiHelper = inject(UIHelper);

  public open(): void {
    const { pressure_profile } = this.brew.shown().values;
    this.uiHelper.openExternalWebpage(pressure_profile);
  }
}
