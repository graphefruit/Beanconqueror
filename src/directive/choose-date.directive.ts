import { Directive, inject, model } from '@angular/core';

import { Platform } from '@ionic/angular';

import moment from 'moment';

import {
  pickedDateValue,
  VALUE_PICKER_PORT,
} from '../services/ports/value-picker-port';

@Directive({
  selector: '[choose-date-overlay]',
  host: { '(click)': 'click($event)' },
})
export class ChooseDateOverlayDirective {
  private readonly platform = inject(Platform);
  private readonly picker = inject(VALUE_PICKER_PORT);

  /** The chosen date as ISO string, '' for none; bound with `[(data)]`. */
  public readonly data = model<string>();

  public click(_event: Event) {
    (_event.target as HTMLElement).blur();
    _event.preventDefault();
    _event.stopImmediatePropagation();

    void this.chooseDate();
  }

  public async chooseDate(): Promise<void> {
    if (!this.platform.is('capacitor')) {
      this.data.set(moment().subtract(1, 'day').toISOString());
      return;
    }
    const current = this.data();
    const picked = pickedDateValue(
      await this.picker.pickDate(current ? new Date(current) : new Date()),
    );
    if (picked !== undefined) {
      this.data.set(picked);
    }
  }
}
