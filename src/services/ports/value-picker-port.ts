import { inject, InjectionToken, Injector } from '@angular/core';

import { DatetimePicker } from '@capawesome-team/capacitor-datetime-picker';
import { TranslateService } from '@ngx-translate/core';

import { ThemeService } from '../theme/theme.service';
import { CapacitorDatePickerAdapter } from './capacitor-date-picker-adapter';
import type { PortResult } from './port-result';

/** What the person did in the picker. */
export type DatePick =
  | { readonly kind: 'chosen'; readonly date: Date }
  | { readonly kind: 'cancelled' };

/**
 * The app's only way to the native date picker; failures arrive as results. The picker cannot
 * clear a date, so a field that may be empty has its own button for that.
 */
export interface ValuePickerPort {
  /** Opens the date picker on `start`. */
  pickDate(start: Date): Promise<PortResult<DatePick>>;
}

/**
 * The stored value of a date field after a pick: an ISO date, or undefined when the field stays
 * as it is (cancelled or failed).
 */
export function pickedDateValue(
  pick: PortResult<DatePick>,
): string | undefined {
  return pick.ok && pick.value.kind === 'chosen'
    ? pick.value.date.toISOString()
    : undefined;
}

export const VALUE_PICKER_PORT = new InjectionToken<ValuePickerPort>(
  'VALUE_PICKER_PORT',
  {
    providedIn: 'root',
    factory: () => {
      const translate = inject(TranslateService);
      const injector = inject(Injector);
      return new CapacitorDatePickerAdapter(
        DatetimePicker,
        (key) => translate.instant(key) as string,
        () => injector.get(ThemeService).dark(),
      );
    },
  },
);
