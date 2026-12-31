import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { StepperComponent } from '../../stepper/stepper.component';
import { FieldRowComponent } from '../field-row.component';

@Component({
  imports: [FieldRowComponent],
  template: `<div [style.width.px]="320" [style.font-size.px]="fontSize()">
    <app-field-row #row label="BEAN_DATA_DECAFFEINATED">
      <button
        type="button"
        role="switch"
        aria-checked="false"
        [attr.aria-labelledby]="row.labelId"
      >
        off
      </button>
    </app-field-row>
  </div>`,
})
class HostComponent {
  public readonly fontSize = signal(16);
}

@Component({
  imports: [FieldRowComponent, StepperComponent],
  template: `<div [style.width.px]="320" [style.font-size.px]="32">
    <app-field-row label="BREW_DATA_RATING">
      <app-stepper label="Rating" [value]="5" [min]="0" [max]="10" />
    </app-field-row>
  </div>`,
})
class SteppedHostComponent {}

describe('FieldRowComponent', () => {
  let fixture: ComponentFixture<HostComponent>;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [provideTranslateService()],
    });
    TestBed.inject(TranslateService).setTranslation('en', {
      BEAN_DATA_DECAFFEINATED: 'Decaffeinated',
    });
    TestBed.inject(TranslateService).use('en');
    fixture = TestBed.createComponent(HostComponent);
    document.body.append(fixture.nativeElement as HTMLElement);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  afterEach(() => (fixture.nativeElement as HTMLElement).remove());

  it('names the control in it by its label', () => {
    const control = (fixture.nativeElement as HTMLElement).querySelector(
      '[role="switch"]',
    );
    const label = document.getElementById(
      control.getAttribute('aria-labelledby'),
    );

    expect(label?.textContent).toBe('Decaffeinated');
  });

  it('sets the label at the start and the value at the end of one line', () => {
    const element = fixture.nativeElement as HTMLElement;
    const label = element
      .querySelector('.amount-label')
      .getBoundingClientRect();
    const value = element
      .querySelector('.amount-in > *')
      .getBoundingClientRect();

    expect(Math.round(value.top)).toBeLessThan(Math.round(label.bottom));
    expect(value.left).toBeGreaterThan(label.left);
  });

  it('stands the value below the label at large text', async () => {
    fixture.componentInstance.fontSize.set(32);
    fixture.detectChanges();
    await fixture.whenStable();
    for (let frame = 0; frame < 2; frame++) {
      await new Promise((done) => requestAnimationFrame(done));
    }
    fixture.detectChanges();
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const label = element
      .querySelector('.amount-label')
      .getBoundingClientRect();
    const value = element
      .querySelector('.amount-in > *')
      .getBoundingClientRect();

    expect(element.querySelector('.amount')?.classList).toContain('stacked');
    expect(value.top).toBeGreaterThanOrEqual(label.bottom - 1);
  });

  it('gives a stepper in it the whole row at large text', async () => {
    const stepped = TestBed.createComponent(SteppedHostComponent);
    const element = stepped.nativeElement as HTMLElement;
    document.body.append(element);
    await stepped.whenStable();
    const width = (selector: string) =>
      element.querySelector(selector).getBoundingClientRect().width;

    expect(width('app-stepper')).toBe(width('.amount'));
    element.remove();
  });
});
