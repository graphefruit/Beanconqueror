import {
  Component,
  CUSTOM_ELEMENTS_SCHEMA,
  Directive,
  ElementRef,
  forwardRef,
  inject,
  Injector,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  ControlValueAccessor,
  FormsModule,
  NG_VALUE_ACCESSOR,
} from '@angular/forms';

import { ValueAccessor } from '@ionic/angular/common';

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

/**
 * A loaded ion-range as far as Forms meets it: setting `value` runs Ionic's
 * value watcher, which compares the values as Ionic does (and throws on null
 * once the old value has both ends) and emits ionInput at once for a new one.
 */
class LoadedRange extends HTMLElement {
  public readonly inputs: unknown[] = [];
  private current: RangeValue = 0;

  public get value(): RangeValue {
    return this.current;
  }

  public set value(value: RangeValue) {
    const old = this.current;
    this.current = value;
    const changed =
      typeof value === 'object' && typeof old === 'object'
        ? value.lower !== old.lower || value.upper !== old.upper
        : value !== old;
    if (changed) {
      this.inputs.push(value);
      this.dispatchEvent(new CustomEvent('ionInput', { detail: { value } }));
    }
  }
}

/** Ionic's own IonRange accessor without its custom element. */
@Directive({
  selector: 'loaded-range',
  host: { '(ionInput)': 'handleIonInput($event.target)' },
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => IonicRangeAccessor),
      multi: true,
    },
  ],
})
class IonicRangeAccessor extends ValueAccessor {
  constructor() {
    super(inject(Injector), inject(ElementRef));
  }

  public handleIonInput(range: LoadedRange): void {
    this.handleValueChange(range, range.value);
  }
}

/** As in the app, where RangeNameDirective brings the fix to each ion-range. */
@Directive({ selector: 'loaded-range', hostDirectives: [RangeValueDirective] })
class RangeFix {}

@Component({
  imports: [FormsModule, IonicRangeAccessor, RangeFix],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  template: `<loaded-range
    [(ngModel)]="value"
    (ngModelChange)="saved.push($event)"
  />`,
})
class SavingHostComponent {
  public value: RangeValue = { lower: 1, upper: 4 };
  /** What the settings would store: they save on ngModelChange. */
  public readonly saved: RangeValue[] = [];
}

describe("RangeValueDirective with Ionic's value accessor", () => {
  beforeAll(() => {
    if (!customElements.get('loaded-range')) {
      customElements.define('loaded-range', LoadedRange);
    }
  });

  async function bind(
    value: RangeValue,
    shown: RangeValue = 0,
  ): Promise<{ host: SavingHostComponent; range: LoadedRange }> {
    const fixture = TestBed.createComponent(SavingHostComponent);
    const range = (
      fixture.nativeElement as HTMLElement
    ).querySelector<LoadedRange>('loaded-range');
    range.value = shown;
    range.inputs.length = 0;
    fixture.componentInstance.value = value;
    await fixture.whenStable();
    return { host: fixture.componentInstance, range };
  }

  it('never reports the 0 it writes for null as a change', async () => {
    const { host, range } = await bind({ lower: 1, upper: 4 });

    expect(range.inputs).toEqual([{ lower: 1, upper: 4 }]);
    expect(range.value).toEqual({ lower: 1, upper: 4 });
    expect(host.value).toEqual({ lower: 1, upper: 4 });
    expect(host.saved).toEqual([]);
  });

  it('keeps a value the range showed before through the 0', async () => {
    const { host, range } = await bind(25, 7);

    expect(range.inputs).toEqual([0, 25]);
    expect(host.value).toBe(25);
    expect(host.saved).toEqual([]);
  });

  it('keeps both ends of a range that had both before through the 0', async () => {
    const { host, range } = await bind(
      { lower: 2, upper: 3 },
      { lower: 1, upper: 4 },
    );

    expect(range.inputs).toEqual([0, { lower: 2, upper: 3 }]);
    expect(host.value).toEqual({ lower: 2, upper: 3 });
    expect(host.saved).toEqual([]);
  });

  it('still reports a value the user sets', async () => {
    const { host, range } = await bind({ lower: 1, upper: 4 });

    range.value = { lower: 2, upper: 4 };

    expect(host.value).toEqual({ lower: 2, upper: 4 });
    expect(host.saved).toEqual([{ lower: 2, upper: 4 }]);
  });
});
