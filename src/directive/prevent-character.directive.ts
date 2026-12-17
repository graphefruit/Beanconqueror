import { Directive, HostListener, inject } from '@angular/core';
import { NG_VALUE_ACCESSOR, NgControl } from '@angular/forms';

import { typedDecimal, typedNumberText } from '../stores/core/number-text';

/**
 * A number field: shows its number with the decimal sign of the app,
 * reads a typed comma or point and the grouping of the app, and stores a
 * number when left.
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
            ? typedNumberText(value, language())
            : value,
        );
      // Code that reads the value before the field is left gets the number
      // as text with a point and no grouping, as the number it was written
      // from had; text that is no number keeps it as typed, with points.
      const register = accessor.registerOnChange.bind(accessor) as (
        change: (value: unknown) => void,
      ) => void;
      accessor.registerOnChange = (change: (value: unknown) => void) =>
        register((value: unknown) => change(readText(value)));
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
    // The value was read already while typing, so it holds no grouping.
    const parsedFloat: number = typedDecimal(val);
    if (Number.isNaN(parsedFloat)) {
      this.model.control?.setValue('');
    } else {
      this.model.control?.setValue(parsedFloat);
    }
  }
}

function language(): string {
  return document.documentElement.lang || 'en';
}

function readText(value: unknown): unknown {
  if (typeof value !== 'string') {
    return value;
  }
  const number = typedDecimal(value, language());
  return Number.isNaN(number) ? value.replace(/,/g, '.') : String(number);
}
