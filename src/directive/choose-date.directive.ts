import { Directive, inject, model } from '@angular/core';

import { Platform } from '@ionic/angular';

import { TranslateService } from '@ngx-translate/core';
import moment from 'moment';

declare const cordova: {
  plugins: {
    DateTimePicker: {
      show(_options: {
        mode: 'date';
        date: Date;
        okText: string;
        todayText: string;
        cancelText: string;
        clearText: string;
        success: (_newDate?: Date) => void;
        error: () => void;
      }): void;
    };
  };
};

@Directive({
  selector: '[choose-date-overlay]',
  host: { '(click)': 'click($event)' },
})
export class ChooseDateOverlayDirective {
  private readonly platform = inject(Platform);
  private readonly translate = inject(TranslateService);

  /** The chosen date as ISO string, '' once the picker deleted it; bound with `[(data)]`. */
  public readonly data = model<string>();

  public click(_event: Event) {
    (_event.target as HTMLElement).blur();
    _event.preventDefault();
    _event.stopImmediatePropagation();

    this.chooseDate();
  }

  public chooseDate() {
    if (this.platform.is('capacitor')) {
      cordova.plugins.DateTimePicker.show({
        mode: 'date',
        date: new Date(),
        okText: this.translate.instant('CHOOSE'),
        todayText: this.translate.instant('TODAY'),
        cancelText: this.translate.instant('CANCEL'),
        clearText: this.translate.instant('DELETE'),
        // The native picker answers outside the Angular zone. The host's
        // dataChange listener marks its view for checking, zone or not.
        success: (_newDate) => {
          this.data.set(
            _newDate === undefined ? '' : moment(_newDate).toISOString(),
          );
        },
        // Only invalid options fail; the date then stays as it was.
        error: () => undefined,
      });
    } else {
      this.data.set(moment().subtract(1, 'day').toISOString());
    }
  }
}
