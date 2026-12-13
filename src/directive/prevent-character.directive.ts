import { Directive, HostListener, inject } from '@angular/core';
import { NG_VALUE_ACCESSOR, NgControl } from '@angular/forms';

import { typedNumberText } from '../stores/core/number-text';

/**
 * A number field: shows its number with the decimal sign of the app,
 * reads a typed comma as a point, and stores a number when left.
 */
@Directive({
  selector: '[ngModel][prevent-characters], [formControl][prevent-characters]',
})
export class PreventCharacterDirective {
  private readonly model = inject(NgControl);

  public constructor() {
    // The form picks one of the field's accessors only later, so each is set.
    for (const accessor of inject(NG_VALUE_ACCESSOR, { self: true })) {
      const write = accessor.writeValue.bind(accessor) as (
        value: unknown,
      ) => void;
      accessor.writeValue = (value: unknown) =>
        write(
          typeof value === 'number'
            ? typedNumberText(value, document.documentElement.lang || 'en')
            : value,
        );
      // Code that reads the value before the field is left gets a point, as
      // the number it was written from had.
      const register = accessor.registerOnChange.bind(accessor) as (
        change: (value: unknown) => void,
      ) => void;
      accessor.registerOnChange = (change: (value: unknown) => void) =>
        register((value: unknown) =>
          change(typeof value === 'string' ? value.replace(/,/g, '.') : value),
        );
    }
  }

  @HostListener('ionBlur')
  public blur(): void {
    let val: any = this.model.value;

    // Value needs to be combined as a string
    val = val + '';
    if (val === '') {
      val = '0';
    }
    val = val.replace(/,/g, '.');

    const parsedFloat: number = parseFloat(val);
    if (Number.isNaN(parsedFloat)) {
      this.model.control?.setValue('');
    } else {
      this.model.control?.setValue(parsedFloat);
    }
  }
}
