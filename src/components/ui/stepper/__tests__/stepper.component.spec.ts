import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { StepperComponent } from '../stepper.component';

@Component({
  imports: [StepperComponent],
  template: `<app-stepper
    label="Timer-Start ab"
    unit="g"
    unitName="Gramm"
    language="de"
    controlId="scale.startAtWeight"
    [min]="0.1"
    [max]="max()"
    [step]="step()"
    [decimals]="decimals()"
    [value]="weight() ?? 0.1"
    [unset]="weight() === null"
    [off]="off()"
    [start]="start()"
    [clears]="clears()"
    [stepMin]="stepMin()"
    [fixedDecimals]="fixed()"
    [big]="big()"
    (typed)="follows() && changed($event)"
    (valueChange)="changed($event)"
    (announce)="heard.push($event)"
  />`,
})
class HostComponent {
  public readonly weight = signal<number | null>(0.5);
  public readonly max = signal(1);
  public readonly step = signal(0.1);
  public readonly decimals = signal<number | null>(null);
  public readonly off = signal<boolean | null>(null);
  public readonly start = signal<number | null>(null);
  public readonly clears = signal(false);
  public readonly stepMin = signal<number | null>(null);
  public readonly fixed = signal(false);
  public readonly follows = signal(false);
  public readonly big = signal(false);
  public readonly heard: string[] = [];

  public changed(next: number | null): void {
    if (next === null && this.start() !== null) {
      this.weight.set(null);
      return;
    }
    if (next === null) {
      this.off.set(true);
      return;
    }
    if (this.off() !== null) {
      this.off.set(false);
    }
    this.weight.set(next);
  }
}

describe('StepperComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  let deviceLanguage: jasmine.Spy<() => string>;

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function host(): HostComponent {
    return fixture.componentInstance;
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
    TestBed.configureTestingModule({
      providers: [provideTranslateService()],
      imports: [HostComponent],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', {
      STEPPER: { VALUE_OFF: 'Aus' },
      A11Y: {
        STEPPER_DECREASE: '{{name}} {{value}}, verringern',
        STEPPER_INCREASE: '{{name}} {{value}}, erhöhen',
        STEPPER_OFF_DECREASE: '{{name}}: aus, verringern',
        STEPPER_OFF_INCREASE: '{{name}}: aus, erhöhen',
        STEPPER_OFF_SAID: '{{name}}: aus',
        STEPPER_SWITCH_OFF: '{{name}}: ausschalten',
        STEPPER_UNSET: 'nicht gesetzt',
      },
    });
    translate.use('de');
    deviceLanguage = spyOnProperty(navigator, 'language').and.returnValue(
      'de-DE',
    );
    fixture = TestBed.createComponent(HostComponent);
    await settle();
  });

  it('says the value in the language of the device, whose voice reads it', async () => {
    deviceLanguage.and.returnValue('en-US');
    fixture = TestBed.createComponent(HostComponent);
    await settle();

    expect(buttons()[1].getAttribute('aria-label')).toBe(
      'Timer-Start ab 0.5 Gramm, erhöhen',
    );
    expect(field().value).toBe('0,5');
    buttons()[1].click();
    await settle();
    expect(host().heard).toEqual(['Timer-Start ab 0.6 Gramm']);
  });

  describe('with decimals finer than its step', () => {
    beforeEach(async () => {
      host().max.set(200);
      host().step.set(1);
      host().decimals.set(1);
      host().stepMin.set(1);
      host().weight.set(20);
      await settle();
    });

    it('keeps a typed half in value, field and words, and steps on from it', async () => {
      await type('18,5');
      expect(host().weight()).toBe(18.5);
      expect(field().value).toBe('18,5');
      expect(buttons()[1].getAttribute('aria-label')).toBe(
        'Timer-Start ab 18,5 Gramm, erhöhen',
      );

      buttons()[1].click();
      await settle();
      expect(host().weight()).toBe(19.5);
      for (let step = 0; step < 2; step++) {
        buttons()[0].click();
        await settle();
      }
      expect(host().weight()).toBe(17.5);
      expect(host().heard).toEqual([
        'Timer-Start ab 18,5 Gramm',
        'Timer-Start ab 19,5 Gramm',
        'Timer-Start ab 18,5 Gramm',
        'Timer-Start ab 17,5 Gramm',
      ]);
    });

    it('rounds what is typed finer than them', async () => {
      await type('18,46');
      expect(host().weight()).toBe(18.5);
    });

    it('steps to the end of an uneven range and back', async () => {
      host().max.set(20.5);
      await settle();
      buttons()[1].click();
      await settle();
      expect(host().weight()).toBe(20.5);
      buttons()[0].click();
      await settle();
      expect(host().weight()).toBe(19.5);
    });
  });

  it('keeps to the decimals of its step without them', async () => {
    host().max.set(200);
    host().step.set(1);
    await settle();
    await type('18,5');
    expect(host().weight()).toBe(19);
    expect(field().value).toBe('19');
  });

  it('names the buttons with the value instead of minus and plus', () => {
    expect(
      buttons().map((button) => button.getAttribute('aria-label')),
    ).toEqual([
      'Timer-Start ab 0,5 Gramm, verringern',
      'Timer-Start ab 0,5 Gramm, erhöhen',
    ]);
    expect(field().value).toBe('0,5');
    expect(field().id).toBe('scale.startAtWeight');
    expect(field().getAttribute('aria-label')).toBe('Timer-Start ab, Gramm');
    expect(field().inputMode).toBe('decimal');
    expect(element().querySelector('.unit')?.getAttribute('aria-hidden')).toBe(
      'true',
    );
  });

  it('gives the field no id without one', async () => {
    @Component({
      imports: [StepperComponent],
      template: `<app-stepper
        label="Drehzahl"
        [value]="1500"
        [min]="0"
        [max]="3000"
      />`,
    })
    class WithoutId {}
    const plain = TestBed.createComponent(WithoutId);
    await plain.whenStable();

    expect(
      (plain.nativeElement as HTMLElement)
        .querySelector('input')
        ?.hasAttribute('id'),
    ).toBeFalse();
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

  it('steps the value and reports what to announce', async () => {
    buttons()[1].click();
    await settle();
    expect(host().weight()).toBe(0.6);
    expect(host().heard).toEqual(['Timer-Start ab 0,6 Gramm']);
    expect(buttons()[1].getAttribute('aria-label')).toBe(
      'Timer-Start ab 0,6 Gramm, erhöhen',
    );
    buttons()[0].click();
    await settle();
    buttons()[0].click();
    await settle();
    expect(host().weight()).toBe(0.4);
  });

  it('keeps a button at its end focusable and does nothing there', async () => {
    host().weight.set(1);
    await settle();
    const increase = buttons()[1];
    expect(increase.getAttribute('aria-disabled')).toBe('true');
    expect(increase.disabled).toBeFalse();
    increase.click();
    await settle();
    expect(host().weight()).toBe(1);
    expect(host().heard).toEqual([]);
    expect(buttons()[0].getAttribute('aria-disabled')).toBe('false');
  });

  it('stops at the smallest value when it cannot be switched off', async () => {
    host().weight.set(0.1);
    await settle();
    expect(buttons()[0].getAttribute('aria-disabled')).toBe('true');
    buttons()[0].click();
    await settle();
    expect(host().weight()).toBe(0.1);
  });

  it('takes a typed value within its bounds', async () => {
    await type('0,8');
    expect(host().weight()).toBe(0.8);
    expect(host().heard).toEqual(['Timer-Start ab 0,8 Gramm']);
    await type('7');
    expect(host().weight()).toBe(1);
    expect(field().value).toBe('1');
  });

  it('gives the field the width of the shown value or of the word for off', async () => {
    const chars = () => field().style.getPropertyValue('--bq-stepper-chars');
    expect(chars()).toBe('3');
    host().weight.set(12.5);
    await settle();
    expect(field().value).toBe('12,5');
    expect(chars()).toBe('4');
    host().off.set(true);
    await settle();
    expect(chars()).toBe(String(field().value.length));
  });

  it('shows all decimals of the step where asked, so its width stays', async () => {
    host().weight.set(1);
    await settle();
    expect(field().value).toBe('1');

    host().fixed.set(true);
    await settle();
    expect(field().value).toBe('1,0');
  });

  it('shows the current value again for a typed text that is no number', async () => {
    await type('viel');
    expect(host().weight()).toBe(0.5);
    expect(field().value).toBe('0,5');
    expect(host().heard).toEqual([]);
  });

  describe('while a number is typed', () => {
    async function press(text: string): Promise<void> {
      field().value = text;
      field().dispatchEvent(new Event('input'));
      await settle();
    }

    beforeEach(() => host().follows.set(true));

    it('tells the number so far without touching the text, and says it once at the end', async () => {
      await press('0,');
      expect(field().value).toBe('0,');
      await press('0,8');
      expect(host().weight()).toBe(0.8);
      await press('7');
      expect(host().weight()).toBe(1);
      expect(field().value).toBe('7');
      expect(host().heard).toEqual([]);

      await type('7');
      expect(field().value).toBe('1');
      expect(host().heard).toEqual(['Timer-Start ab 1 Gramm']);
    });

    it('goes back to the value before when the text ends as no number', async () => {
      await press('0,8');
      await type('');
      expect(host().weight()).toBe(0.5);
      expect(field().value).toBe('0,5');
      expect(host().heard).toEqual([]);
    });

    it('shows a step after the field was left as it was', async () => {
      await press('0,8');
      await press('0,5');
      field().dispatchEvent(new Event('blur'));
      buttons()[1].click();
      await settle();
      expect(field().value).toBe('0,6');
    });

    for (const big of [false, true]) {
      for (const follows of [false, true]) {
        const who = `${big ? 'big' : 'small'}, ${follows ? 'followed' : 'not followed'}`;
        it(`steps from the number so far while the focus stays in the field (${who})`, async () => {
          host().big.set(big);
          host().follows.set(follows);
          await press('0,8');
          expect(field().value).toBe('0,8');

          buttons()[1].click();
          await settle();
          expect(host().weight()).toBe(0.9);
          expect(field().value).toBe('0,9');
        });
      }
    }

    it('changes nothing before the end where nobody follows', async () => {
      host().follows.set(false);
      await press('0,8');
      expect(host().weight()).toBe(0.5);
      await type('0,8');
      expect(host().weight()).toBe(0.8);
    });
  });

  describe('not set', () => {
    beforeEach(async () => {
      host().start.set(0.5);
      host().weight.set(null);
      await settle();
    });

    it('shows a dash and names the buttons as not set', () => {
      expect(field().value).toBe('');
      expect(field().placeholder).toBe('–');
      expect(field().getAttribute('aria-description')).toBe('nicht gesetzt');
      expect(
        buttons().map((button) => button.getAttribute('aria-label')),
      ).toEqual([
        'Timer-Start ab nicht gesetzt, verringern',
        'Timer-Start ab nicht gesetzt, erhöhen',
      ]);
      expect(buttons()[0].getAttribute('aria-disabled')).toBe('false');
    });

    it('takes the start with − as well as with +', async () => {
      buttons()[0].click();
      await settle();
      expect(host().weight()).toBe(0.5);
      host().weight.set(null);
      await settle();
      buttons()[1].click();
      await settle();
      expect(host().weight()).toBe(0.5);
      expect(host().heard).toEqual([
        'Timer-Start ab 0,5 Gramm',
        'Timer-Start ab 0,5 Gramm',
      ]);
    });

    it('is not set again with − on the smallest value where that clears it', async () => {
      host().clears.set(true);
      host().weight.set(0.2);
      await settle();

      // Set to the smallest, then not set, and − has nothing more to do.
      for (const expected of [0.1, null, null]) {
        buttons()[0].click();
        await settle();
        expect(host().weight()).toBe(expected);
      }
      expect(buttons()[0].getAttribute('aria-disabled')).toBe('true');
    });

    it('is not set again when 0 is typed or the field is cleared', async () => {
      host().weight.set(0.7);
      await settle();
      await type('0');
      expect(host().weight()).toBeNull();
      expect(field().value).toBe('');
      host().weight.set(0.7);
      await settle();
      await type(' ');
      expect(host().weight()).toBeNull();
      expect(host().heard).toEqual([
        'Timer-Start ab nicht gesetzt',
        'Timer-Start ab nicht gesetzt',
      ]);
    });

    it('stops − at the step minimum, below which only typing goes', async () => {
      host().stepMin.set(0.3);
      host().weight.set(0.3);
      await settle();
      expect(buttons()[0].getAttribute('aria-disabled')).toBe('true');
      await type('0,2');
      expect(host().weight()).toBe(0.2);
    });

    it('stops at the smallest value instead of clearing', async () => {
      host().weight.set(0.1);
      await settle();
      expect(buttons()[0].getAttribute('aria-disabled')).toBe('true');
    });
  });

  describe('with off', () => {
    beforeEach(async () => {
      host().off.set(false);
      host().weight.set(0.1);
      await settle();
    });

    it('switches off below the smallest value and says so', async () => {
      expect(buttons()[0].getAttribute('aria-disabled')).toBe('false');
      buttons()[0].click();
      await settle();
      expect(host().off()).toBeTrue();
      expect(host().weight()).toBe(0.1);
      expect(field().value).toBe('Aus');
      expect(element().querySelector('.unit')).toBeNull();
      expect(host().heard).toEqual(['Timer-Start ab: aus']);
      expect(
        buttons().map((button) => button.getAttribute('aria-label')),
      ).toEqual([
        'Timer-Start ab: aus, verringern',
        'Timer-Start ab: aus, erhöhen',
      ]);
      expect(buttons()[0].getAttribute('aria-disabled')).toBe('true');
    });

    it('switches off with the ✕ next to the value and keeps the focus on the stepper', async () => {
      const order = [...element().querySelectorAll('button, input')].map(
        (control) => control.getAttribute('aria-label'),
      );
      expect(order).toEqual([
        'Timer-Start ab 0,1 Gramm, verringern',
        'Timer-Start ab, Gramm',
        'Timer-Start ab: ausschalten',
        'Timer-Start ab 0,1 Gramm, erhöhen',
      ]);
      const switchOff = buttons()[1];
      switchOff.focus();
      switchOff.click();
      await settle();
      expect(host().off()).toBeTrue();
      expect(host().weight()).toBe(0.1);
      // The focus on + reads the new state, so nothing is announced twice.
      expect(host().heard).toEqual([]);
      expect(buttons().length).toBe(2);
      expect(document.activeElement).toBe(buttons()[1]);
    });

    it('makes the ✕ a target as large as − and +, its sign as large as theirs', () => {
      // The tokens of the app, which the test page does not load.
      const stepper = element().querySelector<HTMLElement>('app-stepper');
      stepper.style.setProperty('--bq-touch-target', '44px');
      stepper.style.setProperty('--bq-field-border-width', '1px');
      const [decrease, switchOff] = buttons();
      expect(switchOff.getBoundingClientRect().width).toBe(44);
      // It reaches over the edge of the pill.
      expect(getComputedStyle(switchOff, '::after').height).toBe('44px');
      const sign = (button: HTMLButtonElement) =>
        getComputedStyle(button.querySelector('ion-icon')).width;
      expect(sign(switchOff)).toBe(sign(decrease));
    });

    it('fits −, value, ✕ and + into the row of a 320 screen at 200 % text', () => {
      // The tokens at 200 % text and the width a card leaves at 320.
      const stepper = element().querySelector<HTMLElement>('app-stepper');
      stepper.style.setProperty('--bq-touch-target', '44px');
      stepper.style.setProperty('--bq-type-subhead', '40px');
      stepper.style.setProperty('--bq-type-micro', '24px');
      stepper.style.setProperty('--bq-space-1', '4px');
      const row = stepper.parentElement;
      row.style.display = 'block';
      row.style.width = '262px';
      const [decrease, switchOff, increase] = buttons();
      const value = field().getBoundingClientRect();

      expect(stepper.getBoundingClientRect().width).toBeLessThanOrEqual(262);
      expect(value.left).toBeGreaterThanOrEqual(
        decrease.getBoundingClientRect().right,
      );
      expect(value.right).toBeLessThanOrEqual(
        switchOff.getBoundingClientRect().left,
      );
      expect(increase.getBoundingClientRect().right).toBeLessThanOrEqual(
        stepper.getBoundingClientRect().right,
      );
      // The number stays whole.
      expect(field().scrollWidth).toBeLessThanOrEqual(field().clientWidth);
    });

    for (const text of ['0', 'Aus']) {
      it(`steps on from the kept value after ${text} was typed`, async () => {
        host().weight.set(0.5);
        await settle();
        field().value = text;
        field().dispatchEvent(new Event('input'));
        await type(text);
        expect(host().off()).toBeTrue();

        const decrease = () => (buttons()[0].click(), settle());
        const increase = () => (buttons().at(-1).click(), settle());
        await increase();
        expect(host().off()).toBeFalse();
        expect(host().weight()).toBe(0.5);
        expect(field().style.getPropertyValue('--bq-stepper-chars')).toBe('3');
        await increase();
        expect(host().weight()).toBe(0.6);
        await decrease();
        await decrease();
        expect(host().off()).toBeFalse();
        expect(host().weight()).toBe(0.4);
      });
    }

    it('steps from a number typed while it is off', async () => {
      host().off.set(true);
      await settle();
      field().value = '0,7';
      field().dispatchEvent(new Event('input'));
      await settle();
      buttons().at(-1).click();
      await settle();
      expect(host().off()).toBeFalse();
      expect(host().weight()).toBe(0.8);
    });

    it('shows no ✕ when it cannot be switched off', async () => {
      host().off.set(null);
      await settle();
      expect(buttons().length).toBe(2);
    });

    it('switches on with the stored value', async () => {
      host().off.set(true);
      host().weight.set(0.7);
      await settle();
      buttons()[1].click();
      await settle();
      expect(host().off()).toBeFalse();
      expect(host().weight()).toBe(0.7);
      expect(host().heard).toEqual(['Timer-Start ab 0,7 Gramm']);
    });

    it('switches off when 0 or the word for off is typed', async () => {
      await type('0');
      expect(host().off()).toBeTrue();
      expect(field().value).toBe('Aus');
      host().off.set(false);
      await settle();
      await type('aus');
      expect(host().off()).toBeTrue();
    });

    it('switches on with a typed value', async () => {
      host().off.set(true);
      await settle();
      await type('0,3');
      expect(host().off()).toBeFalse();
      expect(host().weight()).toBe(0.3);
    });
  });
});
