import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { FieldRowComponent } from '../field-row.component';

@Component({
  imports: [FieldRowComponent],
  template: `<div [style.width.px]="320">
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
class HostComponent {}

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
    const value = element.querySelector('.amount-in').getBoundingClientRect();

    expect(Math.round(value.top)).toBeLessThan(Math.round(label.bottom));
    expect(value.left).toBeGreaterThan(label.left);
  });
});
