import {
  afterEveryRender,
  Component,
  signal,
  viewChild,
  ViewEncapsulation,
} from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import de from '../../../../../assets/i18n/de.json';
import en from '../../../../../assets/i18n/en.json';
import type { BrewReading } from '../../../../../brew-session/brew-session';
import { sentenceOf } from '../../../../../interfaces/i18n/sentence';
import { accessibleName } from '../../../../../test-utils/accessible-name';
import { setScreen, useScreen } from '../../../../../test-utils/screen-size';
import {
  stepFrames,
  type SteppedFrames,
} from '../../../../../test-utils/stepped-frames';
import { fileTranslator } from '../../../../../test-utils/translator';
import { figureWidth } from '../figure-width';
import type { ReadingFacts, ReadingPlace } from '../reading-place';
import { ReadingsComponent } from '../readings.component';

const GREEN = 'rgb(3, 134, 99)';

/** As the plate of a brew has it, in a place as wide as `longest`. */
function placeOf(
  value: ReadingPlace['value'],
  longest: string,
  [name, unit = '', unitSaid = '', after = '']: readonly string[],
): ReadingPlace {
  return {
    value,
    unit,
    width: figureWidth({ text: longest }),
    name,
    said: { before: name, unit: unitSaid, after },
    isAway: false,
    isQuiet: false,
  };
}
const FLOW = placeOf('flow', '9,9', [
  'Fluss',
  'g/s',
  'Gramm pro Sekunde',
  'von Bookoo Themis',
]);
const PRESSURE: ReadingPlace = {
  ...placeOf('pressure', '10,0', ['Druck', 'bar', 'Bar', 'von Popsicle']),
  color: GREEN,
};
const TEMPERATURE = placeOf('temperature', '93,0', [
  'Temperatur',
  '°C',
  'Grad Celsius',
]);
const RATIO = placeOf('ratio', '1\u00a0:\u00a016,7', ['Verhältnis']);
const FOUR = [FLOW, PRESSURE, TEMPERATURE, RATIO];

const SHOT: BrewReading = {
  seconds: 24,
  weight: 31.7,
  counted: 31.7,
  flow: 1.66,
  pressure: 7.02,
  temperature: 92.8,
};

/** On a page with the tokens and shared classes of the app. */
@Component({
  imports: [ReadingsComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    '../../../../../theme/bq-tokens.scss',
    '../../../../../theme/_bq-blocks.scss',
  ],
  // Of the styles that tests do not load: the class of the app, its font and the reset of
  // Ionic.
  styles: `
    .page {
      font-family: Inter;
    }
    .visually-hidden {
      position: absolute;
    }
    * {
      box-sizing: border-box;
    }
  `,
  template: `<div class="page" [dir]="dir()" [style.width.px]="width()">
    <app-readings
      [places]="places()"
      [facts]="facts()"
      [large]="large()"
      (tapped)="tapped.push($event.value)"
    />
  </div>`,
})
class HostComponent {
  public readonly dir = signal<'ltr' | 'rtl'>('ltr');
  public readonly width = signal(358);
  public readonly places = signal<readonly ReadingPlace[]>(FOUR);
  public readonly facts = signal<ReadingFacts>({ dose: 18 });
  public readonly large = signal(true);
  public readonly tapped: string[] = [];
  public readonly readings = viewChild.required(ReadingsComponent);
}

describe('ReadingsComponent', () => {
  useScreen(390, 844);

  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;
  let frames: SteppedFrames;

  const page = () => fixture.nativeElement as HTMLElement;
  const items = () => [...page().querySelectorAll('li')];
  /** The number of a value with its unit, as it is seen. */
  const figure = (value: string) => {
    const place = page().querySelector(`li.${value} .figure`);
    const said = place.querySelector('.visually-hidden')?.textContent ?? '';
    return place.textContent.replace(said, '').replaceAll('\u00a0', ' ').trim();
  };
  const left = (selector: string) =>
    page().querySelector(selector).getBoundingClientRect().left;
  /** Of the number itself and not of its place, as plain numbers in tenths. */
  const edgesOf = (...selectors: string[]) =>
    selectors.map((selector) => {
      const range = document.createRange();
      range.selectNodeContents(page().querySelector(selector));
      const { left: from, right: to } = range.getBoundingClientRect();
      return [from, to].map((edge) => Math.round(edge * 10) / 10);
    });

  async function settle(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
  }

  function measure(changes: Partial<BrewReading> = {}): void {
    host.readings().write({ ...SHOT, ...changes });
    frames.next();
  }

  /** The texts that `change` changes in the page, each as often as it is changed. */
  function written(change: () => void): string[] {
    const watch = new MutationObserver(() => undefined);
    watch.observe(page(), {
      childList: true,
      characterData: true,
      subtree: true,
    });
    change();
    const changes = watch.takeRecords();
    watch.disconnect();
    return changes.map(({ target }) => target.textContent);
  }

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [provideTranslateService({ lang: 'de' })],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', de);
    translate.setTranslation('en', en);
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    document.body.append(page());
    await document.fonts.load('600 1rem "BQ Digits"');
    await settle();
    frames = stepFrames();
  });

  afterEach(() => {
    document.documentElement.style.fontSize = '';
    page().remove();
  });

  describe('what a reading writes', () => {
    it('stands at the place of its value, a dash where there is none', () => {
      expect(figure('flow')).toBe('– g/s');
      measure();
      expect(figure('flow')).toBe('1,7 g/s');
      expect(figure('pressure')).toBe('7,0 bar');
      expect(figure('temperature')).toBe('92,8 °C');
      expect(figure('ratio')).toBe('1 : 1,8');
    });

    it('goes into the page with the next frame, the newest of all that came by then', () => {
      measure();
      const texts = written(() => {
        for (const pressure of [7.2, 7.4, 7.6]) {
          host.readings().write({ ...SHOT, pressure });
        }
        expect(figure('pressure')).toBe('7,0 bar');
        frames.next();
      });
      expect(texts).toEqual(['7,6']);
    });

    it('is only what is another text than before', () => {
      measure();
      expect(written(() => measure({ flow: 1.68, pressure: 7.04 })))
        .withContext('the same as it is shown')
        .toEqual([]);
      expect(written(() => measure({ flow: 1.8 }))).toEqual(['1,8']);
    });

    it('causes no render pass', async () => {
      let passes = 0;
      TestBed.runInInjectionContext(() => afterEveryRender(() => passes++));
      await settle();
      passes = 0;
      for (let tenth = 0; tenth < 300; tenth++) {
        measure({ pressure: tenth / 30, flow: tenth / 100 });
        await Promise.resolve();
      }
      await fixture.whenStable();
      expect(figure('pressure')).toBe('10,0 bar');
      expect(passes).toBe(0);
    });

    it('stands there at once when the places are other ones', async () => {
      measure();
      host.places.set([PRESSURE]);
      await settle();
      expect(figure('pressure')).toBe('7,0 bar');
      host.places.set(FOUR);
      await settle();
      expect(figure('flow')).toBe('1,7 g/s');
    });

    it('follows the dose and the language without another reading', async () => {
      measure();
      host.facts.set({ dose: 16 });
      await settle();
      expect(figure('ratio')).toBe('1 : 2,0');
      TestBed.inject(TranslateService).use('en');
      await settle();
      expect(figure('ratio')).toBe('1 : 2.0');
      expect(figure('temperature')).toBe('92.8 °C');
    });

    it('never is an old number where nobody sends the value now', async () => {
      host.places.set([FLOW, { ...PRESSURE, isAway: true }]);
      await settle();
      measure();
      expect(figure('pressure')).toBe('– bar');
    });
  });

  describe('to a screen reader', () => {
    const said = () => items().map(accessibleName);

    it('are name, number, unit and device, read afresh each time', () => {
      measure();
      expect(said()).toEqual([
        'Fluss 1,7 Gramm pro Sekunde, von Bookoo Themis',
        'Druck 7,0 Bar, von Popsicle',
        'Temperatur 92,8 Grad Celsius',
        'Verhältnis 1 zu 1,8',
      ]);
      measure({ pressure: 6.5 });
      expect(said()[1]).toBe('Druck 6,5 Bar, von Popsicle');
    });

    it('say that there is no value in the place of number and unit, and the number once it is there', async () => {
      host.places.set([{ ...PRESSURE, isAway: true }, TEMPERATURE, RATIO]);
      await settle();
      const nothing = { pressure: 0.2, temperature: undefined, weight: 0 };
      measure({ ...nothing, counted: undefined });
      expect(said()).toEqual([
        'Druck kein Wert, von Popsicle',
        'Temperatur kein Wert',
        'Verhältnis kein Wert',
      ]);
      measure();
      expect(said().slice(1)).toEqual([
        'Temperatur 92,8 Grad Celsius',
        'Verhältnis 1 zu 1,8',
      ]);
    });

    it('are read out by nobody as they change', () => {
      measure();
      expect(
        page().querySelectorAll('[aria-live], [role=status], [role=timer]')
          .length,
      ).toBe(0);
    });
  });

  describe('as they are seen', () => {
    it('move nothing as they grow, not even the digits that stand there already', async () => {
      host.places.set([PRESSURE, RATIO]);
      await settle();
      const around = () =>
        edgesOf('li.pressure small', 'li.pressure .named', 'li.ratio');
      const end = () => edgesOf('li.pressure .digits > span')[0][1];
      measure({ pressure: 0 });
      const [before, edge] = [around(), end()];
      for (const pressure of [9.9, 10.1, 9.8, 123.4]) {
        measure({ pressure });
        expect(around()).withContext(`${pressure} bar`).toEqual(before);
        expect(end()).withContext(`${pressure} bar`).toBeCloseTo(edge, 0);
      }
    });

    it('are drawn smaller where they are too long for their place, and as before again', () => {
      const size = () =>
        parseFloat(
          getComputedStyle(page().querySelector('li.flow .digits > span'))
            .fontSize,
        );
      const [[from]] = edgesOf('li.flow .figure');
      measure({ flow: 9.9 });
      const usual = size();
      measure({ flow: 23.7 });
      expect(size()).toBeLessThan(0.8 * usual);
      expect(edgesOf('li.flow .digits > span')[0][0]).toBeCloseTo(from, 0);
      measure({ flow: 1.7 });
      expect(size()).toBe(usual);
    });

    it('begin where their name does if nothing stands behind them', async () => {
      host.places.set([RATIO, PRESSURE]);
      await settle();
      measure();
      const [[number], [name]] = edgesOf(
        'li.ratio .digits > span',
        'li.ratio .named',
      );
      expect(number).toBeCloseTo(name, 0);
      host.dir.set('rtl');
      await settle();
      const [[, mirrored], [, word]] = edgesOf(
        'li.ratio .digits > span',
        'li.ratio .named',
      );
      expect(mirrored).toBeCloseTo(word, 0);
    });

    it('have the colour of their line before the name, where they have one', async () => {
      const dash = page().querySelector('li.pressure i');
      expect(getComputedStyle(dash).backgroundColor).toBe(GREEN);
      expect(page().querySelector('li.flow i')).toBeNull();
      host.places.set([{ ...PRESSURE, isQuiet: true }]);
      await settle();
      const quiet = getComputedStyle(page().querySelector('.figure')).color;
      const name = getComputedStyle(page().querySelector('.named')).color;
      expect(quiet).toBe(name);
    });

    it('stand in one row, in two on a narrow phone and with large text', async () => {
      const rows = () =>
        new Set(items().map((item) => item.getBoundingClientRect().top)).size;
      measure();
      expect(rows()).toBe(1);
      host.width.set(296);
      await settle();
      expect(rows()).withContext('320 px').toBe(2);
      host.width.set(358);
      document.documentElement.style.fontSize = '32px';
      await settle();
      expect(rows()).withContext('200 %').toBe(2);
      host.places.set([FLOW, RATIO]);
      await settle();
      expect(rows()).withContext('two of them').toBe(1);
    });

    it('keep to one row on a phone that lies on its side, as there is no height for two', async () => {
      host.width.set(304);
      await settle();
      const height = () =>
        page().querySelector('ul').getBoundingClientRect().height;
      expect(height()).toBeGreaterThan(90);
      setScreen(667, 375);
      expect(height()).toBeLessThan(60);
    });

    it('keep a long name whole, and so inside their column', async () => {
      host.places.set([
        FLOW,
        PRESSURE,
        { ...TEMPERATURE, name: 'Coffee flow, dark' },
        RATIO,
      ]);
      await settle();
      const [, , column, next] = items();
      const name = column.querySelector('app-line-name');
      expect(name.getBoundingClientRect().height).toBeLessThan(25);
      expect(name.getBoundingClientRect().right).toBeLessThan(
        next.getBoundingClientRect().left,
      );
      expect(next.getBoundingClientRect().right).toBeLessThanOrEqual(358 + 8);
    });

    it('draw the number of a name smaller before it takes another line', async () => {
      const towards = (number: string) =>
        sentenceOf(fileTranslator(de), 'LIVE.OF_TARGET', {
          target: { number, unit: '' },
        });
      const size = async (number: string) => {
        host.places.set([
          FLOW,
          PRESSURE,
          TEMPERATURE,
          { ...RATIO, name: towards(number) },
        ]);
        await settle();
        const named = page().querySelector('li.ratio .named');
        expect(named.getBoundingClientRect().height)
          .withContext(number)
          .toBeLessThan(26);
        return parseFloat(
          getComputedStyle(named.querySelector('.bq-figure')).fontSize,
        );
      };
      expect(await size('1\u00a0:\u00a02')).toBeCloseTo(20, 0);
      const small = await size('1\u00a0:\u00a016,7');
      expect(small).toBeLessThan(20);
      expect(small).toBeGreaterThan(16);
    });

    it('have the name below the number, also where there is but one', async () => {
      host.places.set([TEMPERATURE]);
      await settle();
      measure();
      const [digits] = page().querySelectorAll('.digits');
      const [name] = page().querySelectorAll('app-line-name');
      expect(name.getBoundingClientRect().top).toBeGreaterThanOrEqual(
        digits.getBoundingClientRect().bottom - 1,
      );
      expect(getComputedStyle(name).fontWeight).toBe('400');
    });

    it('begin at the right in a language that does, their digits as ever', async () => {
      host.dir.set('rtl');
      await settle();
      measure();
      const [flow, pressure] = items().map((item) =>
        item.getBoundingClientRect(),
      );
      expect(flow.left).toBeGreaterThanOrEqual(pressure.right);
      expect(left('li.flow small')).toBeGreaterThan(left('li.flow .digits'));
      const unit = page().querySelector('li.flow small');
      expect(unit.getBoundingClientRect().right)
        .withContext('at the edge where the line begins')
        .toBeCloseTo(flow.right, 0);
    });
  });

  describe('on a card', () => {
    const [weight, pressure, temperature] = [
      placeOf('weight', '250,0', ['Gewicht', 'g', 'Gramm', 'Bookoo Themis']),
      PRESSURE,
      TEMPERATURE,
    ].map((place): ReadingPlace => ({ ...place, tap: 'devices' }));
    const second: ReadingPlace = { ...weight, value: 'secondWeight' };
    const height = () => page().querySelector('ul').offsetHeight;
    const tops = () => items().map((item) => item.offsetTop);

    async function show(...places: ReadingPlace[]): Promise<void> {
      host.places.set(places);
      await settle();
      measure();
    }

    beforeEach(() => host.large.set(false));

    it('stand side by side in keys of 58, the arrow behind the last', async () => {
      await show(weight, pressure, temperature);
      expect(new Set(tops()).size).toBe(1);
      expect(height()).toBe(58);
      const boxes = () =>
        ['li:last-child button', 'ion-icon', 'li:last-child app-sentence'].map(
          (part) => page().querySelector(part).getBoundingClientRect(),
        );
      const [key, arrow, name] = boxes();
      expect(arrow.top - key.top).toBeCloseTo(key.bottom - arrow.bottom, 0);
      expect(key.right - arrow.right).toBeCloseTo(10, 0);
      expect(name.right).toBeLessThan(arrow.left);
      host.dir.set('rtl');
      await settle();
      const [mirrored, back, word] = boxes();
      expect(back.left - mirrored.left).toBeCloseTo(10, 0);
      expect(word.left).toBeGreaterThan(back.right);
    });

    it('have the name of the device beside the number where there is but one', async () => {
      await show({ ...weight, name: 'Bookoo Themis', state: 'verbunden' });
      expect(height()).toBe(58);
      const [name] = page().querySelectorAll('app-line-name');
      expect(getComputedStyle(name).fontWeight).toBe('600');
      expect(name.getBoundingClientRect().left).toBeGreaterThan(
        left('small') + 14,
      );
      expect(page().querySelector('.state').textContent).toBe('verbunden');
      const [number] = page().querySelectorAll('.digits > span');
      const [key] = page().querySelectorAll('button');
      const { top, bottom } = key.getBoundingClientRect();
      expect(
        Math.abs(
          number.getBoundingClientRect().top - name.getBoundingClientRect().top,
        ),
      )
        .withContext('both begin at the same height')
        .toBeLessThan(3);
      const state = page().querySelector('.state').getBoundingClientRect();
      expect(name.getBoundingClientRect().top - top)
        .withContext('in the middle of the row')
        .toBeCloseTo(bottom - state.bottom, 0);
    });

    it('move neither their unit nor the name beside them, whatever lies on the scale', async () => {
      const name = 'Bookoo Themis';
      const around = () => edgesOf('li.weight small', 'li.weight .named');
      for (const [size, ...others] of [
        ['16px'],
        ['24px', pressure, temperature],
      ] as const) {
        document.documentElement.style.fontSize = size;
        await show({ ...weight, name }, ...others);
        measure({ weight: 0 });
        const before = around();
        for (const grams of [9.9, 10, 99.9, 100, 462, -118.6, 0]) {
          measure({ weight: grams });
          expect(around()).withContext(`${size}, ${grams} g`).toEqual(before);
        }
      }
    });

    it('stand two by two where four are too many for a row', async () => {
      await show(weight, second, pressure, temperature);
      expect(new Set(tops()).size).toBe(1);
      host.width.set(296);
      await settle();
      const [first, beside, below] = items();
      expect(beside.offsetTop).toBe(first.offsetTop);
      expect(below.offsetTop).toBeGreaterThan(first.offsetTop);
      expect(below.offsetLeft).toBe(first.offsetLeft);
    });

    it('have a row each at large text, the name behind the number, then below it', async () => {
      const name = () =>
        items()[1].querySelector('app-line-name').getBoundingClientRect();
      const digits = () =>
        items()[1].querySelector('.digits').getBoundingClientRect();
      await show(weight, pressure, temperature);
      document.documentElement.style.fontSize = '24px';
      await settle();
      expect(new Set(tops()).size).toBe(3);
      expect(name().left).toBeGreaterThan(digits().right);
      expect(name().bottom - digits().bottom).toBeLessThan(6);
      document.documentElement.style.fontSize = '32px';
      await settle();
      expect(name().top).toBeGreaterThanOrEqual(digits().bottom - 1);
      expect(name().left).toBeCloseTo(digits().left, 0);
      await show({ ...weight, state: 'verbunden' });
      const [alone] = items();
      expect(alone.querySelector('.named').getBoundingClientRect().top)
        .withContext('also where there is but one')
        .toBeGreaterThanOrEqual(
          alone.querySelector('.digits').getBoundingClientRect().bottom - 1,
        );
    });
  });

  describe('that can be tapped', () => {
    it('are keys, and tell which one it was', async () => {
      expect(page().querySelector('button')).toBeNull();
      host.places.set([
        { ...FLOW, tap: 'devices' },
        { ...PRESSURE, tap: 'devices' },
      ]);
      await settle();
      const keys = [...page().querySelectorAll('button')];
      expect(keys.map((key) => key.getAttribute('aria-haspopup'))).toEqual([
        'dialog',
        'dialog',
      ]);
      keys[1].click();
      expect(host.tapped).toEqual(['pressure']);
      expect(page().querySelectorAll('ion-icon').length)
        .withContext('one arrow for all')
        .toBe(1);
    });

    it('have a line under the number that a tap sets to zero', async () => {
      host.places.set([FLOW, { ...PRESSURE, tap: 'zeroPressure' }]);
      await settle();
      const [key] = page().querySelectorAll('button');
      expect(key.getAttribute('aria-haspopup')).toBeNull();
      expect(page().querySelectorAll('ion-icon').length).toBe(0);
      const { fontSize, textDecorationLine, textUnderlineOffset } =
        getComputedStyle(key.querySelector('.digits > span'));
      expect(textDecorationLine).toBe('underline');
      expect(parseFloat(textUnderlineOffset))
        .withContext('below the tail of a comma')
        .toBeGreaterThan(0.1 * parseFloat(fontSize));
      key.click();
      expect(host.tapped).toEqual(['pressure']);
    });
  });
});
