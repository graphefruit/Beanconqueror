import { Directive, HostListener, inject } from '@angular/core';
import { NgControl } from '@angular/forms';

@Directive({
  selector: '[ngModel][prevent-characters], [formControl][prevent-characters]',
})
export class PreventCharacterDirective {
  private readonly model = inject(NgControl);

  @HostListener('ionBlur')
  public blur(): void {
    let val: any = this.model.value;

    // Value needs to be combined as a string
    val = val + '';
    if (val === '') {
      val = '0';
    }
    val = val.replace(/,/g, '.');

    // Emit worked aswell but I don't know what its doing in depth
    // this.ngModelChange.emit(parseFloat(val));

    const parsedFloat: number = parseFloat(val);
    if (Number.isNaN(parsedFloat)) {
      this.model.control?.setValue('');
    } else {
      this.model.control?.setValue(parsedFloat);
    }
  }
}
