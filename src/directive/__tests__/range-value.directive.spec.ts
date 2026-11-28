import { Component, CUSTOM_ELEMENTS_SCHEMA, Directive } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  ControlValueAccessor,
  FormsModule,
  NG_VALUE_ACCESSOR,
} from '@angular/forms';

import { RangeValueDirective } from '../range-value.directive';

type RangeValue = number | { lower: number; upper: number } | null;

/** Hands each value Forms writes to the element, as Ionic's accessor does. */
@Directive({
  selector: 'test-range',
  providers: [
    { provide: NG_VALUE_ACCESSOR, useExisting: TestAccessor, multi: true },
  ],
  hostDirectives: [RangeValueDirective],
})
class TestAccessor implements ControlValueAccessor {
  public readonly written: unknown[] = [];

  public writeValue(value: unknown): void {
    this.written.push(value);
  }

  public registerOnChange(): void {
    // The tests write values only.
  }

  public registerOnTouched(): void {
    // The tests write values only.
  }
}

@Component({
  imports: [FormsModule, TestAccessor],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  template: `<test-range [(ngModel)]="value" />`,
})
class HostComponent {
  public value: RangeValue = { lower: 1, upper: 4 };
}

@Component({
  imports: [TestAccessor],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  template: `<test-range />`,
})
class WithoutModelComponent {}

describe('RangeValueDirective', () => {
  async function written(value: RangeValue): Promise<unknown[]> {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.value = value;
    await fixture.whenStable();
    return fixture.debugElement.children[0].injector.get(TestAccessor).written;
  }

  it('writes 0 instead of the null that Forms writes first', async () => {
    expect(await written({ lower: 1, upper: 4 })).toEqual([
      0,
      { lower: 1, upper: 4 },
    ]);
  });

  it('writes 0 for a model without a value', async () => {
    expect(await written(null)).toEqual([0, 0]);
  });

  it('passes numbers through, 0 included', async () => {
    expect(await written(0)).toEqual([0, 0]);
    expect(await written(3)).toEqual([0, 3]);
  });

  it('writes nothing to a range without ngModel', async () => {
    const fixture = TestBed.createComponent(WithoutModelComponent);
    await fixture.whenStable();
    expect(
      fixture.debugElement.children[0].injector.get(TestAccessor).written,
    ).toEqual([]);
  });
});
