import {
  ChangeDetectionStrategy,
  Component,
  signal,
  ViewEncapsulation,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import german from '../../../../assets/i18n/de.json';
import english from '../../../../assets/i18n/en.json';
import { StepperComponent } from '../stepper.component';

/** A row of a card as in the settings, with the tokens and blocks of the app. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [StepperComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    '../../../../theme/bq-tokens.scss',
    '../../../../theme/_bq-blocks.scss',
  ],
  template: `<div [style.width.px]="width()">
    <div class="bq-stepper-row" lang="de">
      <span class="bq-stepper-label">{{ name() }}</span>
      <app-stepper
        [label]="name()"
        language="de"
        [unit]="unit()"
        [min]="min()"
        [max]="max()"
        [step]="step()"
        [longest]="longest()"
        [decimals]="decimals()"
        [value]="value()"
        [off]="off()"
        (valueChange)="value.set($event ?? value())"
      />
    </div>
  </div>`,
})
class RowComponent {
  public readonly width = signal(326);
  public readonly name = signal('Automatisch speichern nach');
  public readonly unit = signal('g');
  public readonly min = signal(1);
  public readonly max = signal(200);
  public readonly step = signal(1);
  public readonly longest = signal<number | null>(null);
  public readonly decimals = signal<number | null>(null);
  public readonly value = signal(9);
  public readonly off = signal<boolean | null>(null);
}

/** What a phone leaves the row in a card: its width and the text size. */
const SCREENS = [
  { screen: '390', width: 326, text: '' },
  { screen: '320', width: 256, text: '' },
  { screen: '390 at 130 %', width: 326, text: '130%' },
  { screen: '320 at 200 %', width: 256, text: '200%' },
] as const;

/** The steppers of the settings: bounds, step and unit. */
const SETTINGS = [
  { min: 1, max: 10, step: 1, unit: 's' },
  { min: 250, max: 1000, step: 50, unit: 'ms' },
  { min: 0.25, max: 5, step: 0.25, unit: 's' },
  { min: 0.1, max: 5, step: 0.1, unit: 'g' },
  { min: 0.05, max: 1, step: 0.01, unit: 'g/s' },
  { min: 60, max: 100, step: 0.1, unit: '°C' },
  { min: 0.1, max: 12, step: 0.1, unit: 'bar' },
] as const;

describe('a stepper in its row', () => {
  let fixture: ComponentFixture<RowComponent>;
  let host: RowComponent;

  const element = () => fixture.nativeElement as HTMLElement;
  const box = (selector: string) =>
    element().querySelector(selector).getBoundingClientRect();
  const size = () => {
    const row = box('.bq-stepper-row');
    const stepper = box('app-stepper');
    const [less, more] = [
      ...element().querySelectorAll('app-stepper button:not(.switch-off)'),
    ].map((key) => key.getBoundingClientRect().left - stepper.left);
    return [row.height, stepper.width, less, more].map(
      (one) => Math.round(one * 10) / 10,
    );
  };

  async function render(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
  }

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [RowComponent],
      providers: [provideTranslateService()],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', german);
    translate.setTranslation('en', english);
    translate.use('de');
    fixture = TestBed.createComponent(RowComponent);
    host = fixture.componentInstance;
    document.body.append(element());
    await render();
    await document.fonts.ready;
  });

  afterEach(() => {
    document.documentElement.style.fontSize = '';
    element().remove();
  });

  for (const { screen, width, text } of SCREENS) {
    it(`keeps its width and the height of its row from 9 to 10, off and on again (${screen})`, async () => {
      document.documentElement.style.fontSize = text;
      host.width.set(width);
      for (const off of [null, false]) {
        host.off.set(off);
        host.value.set(9);
        await render();
        const before = size();

        host.value.set(10);
        await render();
        expect(size()).toEqual(before);

        if (off === false) {
          host.off.set(true);
          await render();
          expect(size()).withContext('off').toEqual(before);
        }
      }
    });
  }

  it('keeps its width over 130 steps, off and on again, with the bounds of each setting', async () => {
    host.off.set(false);
    for (const setting of SETTINGS) {
      host.width.set(600);
      host.unit.set(setting.unit);
      host.min.set(setting.min);
      host.max.set(setting.max);
      host.step.set(setting.step);
      host.value.set(setting.min);
      await render();
      const before = size();
      const more = element().querySelector<HTMLElement>(
        'app-stepper button:last-of-type',
      );
      const sizes = new Set<string>();
      for (let step = 0; step < 130; step++) {
        more.click();
        fixture.detectChanges();
        sizes.add(size().join());
      }
      host.off.set(true);
      await render();
      sizes.add(size().join());
      host.off.set(false);
      await render();
      sizes.add(size().join());

      expect([...sizes])
        .withContext(setting.unit)
        .toEqual([before.join()]);
    }
  });

  for (const { screen, width, text } of SCREENS) {
    it(`keeps its width and row while a number with a decimal is typed (${screen})`, async () => {
      document.documentElement.style.fontSize = text;
      host.width.set(width);
      host.name.set('Gramm je Portion');
      host.decimals.set(1);
      host.value.set(20);
      await render();
      const before = size();
      const field = element().querySelector('input');

      for (const typed of ['1', '18', '18,', '18,5', '199,9']) {
        field.value = typed;
        field.dispatchEvent(new Event('input'));
        await render();
        expect(size()).withContext(typed).toEqual(before);
        expect(field.scrollWidth)
          .withContext(typed)
          .toBeLessThanOrEqual(field.clientWidth);
        expect(box('.number-line').width)
          .withContext(typed)
          .toBeLessThanOrEqual(box('.value').width);
      }
    });
  }

  it('has room from the start for the decimals that can be typed', async () => {
    host.width.set(600);
    host.step.set(0.1);
    await render();
    const before = size();

    host.step.set(1);
    await render();
    expect(size()).not.toEqual(before);
    host.decimals.set(1);
    await render();
    expect(size()).toEqual(before);
  });

  it('has room from the start for the largest value its end can become', async () => {
    host.min.set(0);
    host.max.set(9);
    host.longest.set(5000);
    await render();
    const before = size();

    host.max.set(5000);
    host.value.set(4999);
    await render();

    expect(size()).toEqual(before);
  });

  it('shows the whole number and its unit, also the longest', async () => {
    host.min.set(0);
    host.max.set(5000);
    host.step.set(0.5);
    host.unit.set('U/min');
    host.value.set(4999.5);
    await render();
    const field = element().querySelector('input');

    expect(field.value).toBe('4.999,5');
    expect(field.scrollWidth).toBeLessThanOrEqual(field.clientWidth);
    expect(box('.number-line').width).toBeLessThanOrEqual(box('.value').width);
  });

  it('stands beside its name, but below it on a phone where it can be switched off', async () => {
    host.name.set('Gramm');
    await render();
    const below = () =>
      box('app-stepper').top >= box('.bq-stepper-label').bottom - 1;
    expect(below()).toBeFalse();

    host.off.set(false);
    await render();
    expect(below()).toBeTrue();
    expect(box('app-stepper').width).toBe(326);

    // The right column of a wide tablet has the room.
    host.width.set(640);
    await render();
    expect(below()).toBeFalse();
  });

  it('goes below a name that leaves it no room and fills the line', async () => {
    host.name.set('Mahlgradverstellungsschrittweite');
    await render();

    expect(box('app-stepper').top).toBeGreaterThanOrEqual(
      box('.bq-stepper-label').bottom,
    );
    expect(box('app-stepper').width).toBe(326);
  });

  it('is one pill of 44 with keys as wide, the number in the digits font', async () => {
    const stepper = element().querySelector('app-stepper');
    const style = getComputedStyle(stepper);

    expect(box('app-stepper').height).toBe(44);
    expect(style.borderTopWidth).toBe('1px');
    expect(style.borderTopColor).toBe('rgb(138, 116, 100)');
    for (const key of element().querySelectorAll('button')) {
      expect(key.getBoundingClientRect().width).toBe(44);
    }
    const number = getComputedStyle(element().querySelector('input'));
    expect(number.fontFamily).toContain('BQ Digits');
    expect([number.fontSize, number.fontWeight]).toEqual(['20px', '600']);
  });

  it('leads a tap beside the number into its field', () => {
    element().querySelector<HTMLElement>('.value').click();

    expect(document.activeElement).toBe(element().querySelector('input'));
  });

  it('adds a step to a number still being typed, with the focus left in the field', async () => {
    const field = element().querySelector('input');
    field.focus();
    field.value = '42';
    field.dispatchEvent(new Event('input'));

    element()
      .querySelector<HTMLElement>('app-stepper button:last-of-type')
      .click();
    await render();

    expect(host.value()).toBe(43);
    expect(field.value).toBe('43');
  });
});
