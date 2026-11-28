import { Directive, HostListener, inject } from '@angular/core';
import { NgControl } from '@angular/forms';

@Directive({
  selector:
    '[ngModel][remove-empty-number], [formControl][remove-empty-number]',
})
export class RemoveEmptyNumberDirective {
  private readonly model = inject(NgControl);

  @HostListener('ionFocus')
  public focus(): void {
    const val: any = this.model.value;
    // Emit worked aswell but I don't know what its doing in depth
    // this.ngModelChange.emit(parseFloat(val));

    if (
      val === null ||
      val === undefined ||
      val === 0 ||
      val === '0' ||
      val === ''
    ) {
      this.model.control?.setValue('');
    }
  }
}
