import { Directive, inject } from '@angular/core';
import { NG_VALUE_ACCESSOR } from '@angular/forms';

/**
 * Never hands null or undefined to an ion-range bound with ngModel, but 0,
 * which the range shows for a missing value anyway. Forms writes null first
 * and the model's value right after. Once Ionic has loaded the range, a
 * two-knob range compares the new value with the old one by `lower` and
 * `upper` and throws a TypeError on null. With zone.js the first writes come
 * before Ionic has loaded the range, without it they come after.
 */
@Directive()
export class RangeValueDirective {
  constructor() {
    // Ionic's value accessor of the element; Forms picks it when it binds.
    for (const accessor of inject(NG_VALUE_ACCESSOR, {
      self: true,
      optional: true,
    }) ?? []) {
      const write = accessor.writeValue.bind(accessor);
      accessor.writeValue = (value: unknown) => {
        write(value ?? 0);
      };
    }
  }
}
