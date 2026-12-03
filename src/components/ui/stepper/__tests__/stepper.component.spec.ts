import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { TranslateModule, TranslateService } from '@ngx-translate/core';

import { LIVE_REGION } from '../../../../services/a11y/live-region';
import {
  parseStepperValue,
  STEPPER_VALUE_KEY,
  StepperComponent,
} from '../stepper.component';

@Component({
  imports: [StepperComponent],
  template: `<app-stepper
    label="Timer-Start ab"
    unit="g"
    unitName="Gramm"
    [min]="0.1"
    [max]="1"
    [step]="0.1"
    [(value)]="weight"
  />`,
})
class HostComponent {
  public readonly weight = signal(0.5);
}

describe('StepperComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  let heard: { message: string; key?: string }[];

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function buttons(): HTMLButtonElement[] {
    return [...element().querySelectorAll('button')];
  }

  function field(): HTMLInputElement {
    return element().querySelector('input');
  }

  async function settle(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
  }

  async function type(text: string): Promise<void> {
    field().value = text;
    field().dispatchEvent(new Event('change'));
    await settle();
  }

  beforeEach(async () => {
    heard = [];
    TestBed.configureTestingModule({
      imports: [HostComponent, TranslateModule.forRoot()],
      providers: [
        {
          provide: LIVE_REGION,
          useValue: {
            announce: (message: string, _politeness: string, key?: string) =>
              heard.push({ message, key }),
          },
        },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', {
      A11Y: {
        STEPPER_DECREASE: '{{name}} {{value}}, verringern',
        STEPPER_INCREASE: '{{name}} {{value}}, erhöhen',
      },
    });
    translate.use('de');
    fixture = TestBed.createComponent(HostComponent);
    await settle();
  });

  it('names the buttons with the value instead of minus and plus', () => {
    expect(
      buttons().map((button) => button.getAttribute('aria-label')),
    ).toEqual([
      'Timer-Start ab 0,5 Gramm, verringern',
      'Timer-Start ab 0,5 Gramm, erhöhen',
    ]);
    expect(field().value).toBe('0,5');
    expect(field().getAttribute('aria-label')).toBe('Timer-Start ab, Gramm');
    expect(field().inputMode).toBe('decimal');
    expect(element().querySelector('.unit')?.getAttribute('aria-hidden')).toBe(
      'true',
    );
  });

  it('is operated in the order −, value, + with native buttons', () => {
    const order = [...element().querySelectorAll('button, input')].map(
      (control) => control.tagName,
    );
    expect(order).toEqual(['BUTTON', 'INPUT', 'BUTTON']);
    for (const button of buttons()) {
      expect(button.type).toBe('button');
    }
  });

  it('steps the value and announces it', async () => {
    buttons()[1].click();
    await settle();
    expect(fixture.componentInstance.weight()).toBe(0.6);
    expect(heard).toEqual([
      { message: 'Timer-Start ab 0,6 Gramm', key: STEPPER_VALUE_KEY },
    ]);
    expect(buttons()[1].getAttribute('aria-label')).toBe(
      'Timer-Start ab 0,6 Gramm, erhöhen',
    );
    buttons()[0].click();
    await settle();
    buttons()[0].click();
    await settle();
    expect(fixture.componentInstance.weight()).toBe(0.4);
  });

  it('keeps a button at its end focusable and does nothing there', async () => {
    fixture.componentInstance.weight.set(1);
    await settle();
    const increase = buttons()[1];
    expect(increase.getAttribute('aria-disabled')).toBe('true');
    expect(increase.disabled).toBeFalse();
    increase.click();
    await settle();
    expect(fixture.componentInstance.weight()).toBe(1);
    expect(heard).toEqual([]);
    expect(buttons()[0].getAttribute('aria-disabled')).toBe('false');
  });

  it('takes a typed value within its bounds', async () => {
    await type('0,8');
    expect(fixture.componentInstance.weight()).toBe(0.8);
    expect(heard.map(({ message }) => message)).toEqual([
      'Timer-Start ab 0,8 Gramm',
    ]);
    await type('7');
    expect(fixture.componentInstance.weight()).toBe(1);
    expect(field().value).toBe('1');
  });

  it('shows the current value again for a typed text that is no number', async () => {
    await type('viel');
    expect(fixture.componentInstance.weight()).toBe(0.5);
    expect(field().value).toBe('0,5');
    expect(heard).toEqual([]);
  });
});

describe('parseStepperValue', () => {
  const bounds = { min: 0, max: 10, step: 0.5 };

  it('reads a decimal comma or point', () => {
    expect(parseStepperValue('2,5', bounds)).toBe(2.5);
    expect(parseStepperValue(' 2.5 ', bounds)).toBe(2.5);
  });

  it('keeps the value within the bounds and the decimals of the step', () => {
    expect(parseStepperValue('-3', bounds)).toBe(0);
    expect(parseStepperValue('12', bounds)).toBe(10);
    expect(parseStepperValue('2,345', bounds)).toBe(2.3);
  });

  it('gives undefined for an empty or wrong text', () => {
    expect(parseStepperValue('', bounds)).toBeUndefined();
    expect(parseStepperValue('aus', bounds)).toBeUndefined();
  });
});
