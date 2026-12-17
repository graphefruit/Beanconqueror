import { Directive, HostListener, inject, Input } from '@angular/core';
import { NgModel } from '@angular/forms';

import { typedDecimal } from '../stores/core/number-text';

@Directive({ selector: '[ngModel][max-number-value]' })
export class MaxNumberValueDirective {
  private readonly model = inject(NgModel);

  @Input('max-number-value') public value: number;

  @HostListener('ionBlur')
  public blur(): void {
    let val: any = this.model.control.value;

    // Value needs to be combined as a string
    val = val + '';
    if (val === '') {
      val = '0';
    }
    // Its fields are also number fields, which have read the grouping.
    const parsedFloat: number = typedDecimal(val);
    if (parsedFloat > this.value) {
      this.model.control.setValue(0);
    } else {
      if (parsedFloat < 0) {
        this.model.control.setValue(0);
      } else {
        if (Number.isNaN(parsedFloat)) {
          this.model.control.setValue('');
        } else {
          this.model.control.setValue(parsedFloat);
        }
      }
    }
  }
}
