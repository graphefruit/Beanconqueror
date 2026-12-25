import { Component, signal, viewChild, ViewEncapsulation } from '@angular/core';

import {
  tapField,
  typeKeys,
} from '../../../../../components/ui/select-on-focus/__tests__/tap-field';
import { DrawnPart } from '../../../../../test-utils/drawn-part';
import { buttonName } from '../../../../../test-utils/tap';
import type { Told } from '../../told';
import { RecipeRowComponent } from '../recipe-row.component';
import type { RecipeView } from '../recipe-view';
import {
  DOSE,
  ESPRESSO,
  FILTER,
  FIRST,
  GRIND,
  missing,
  STOP,
  TEMPERATURE,
  WATER,
} from './example-recipes';

/** What a phone of 390 leaves between its edges. */
const PHONE = 358;

@Component({
  imports: [RecipeRowComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    '../../../../../theme/bq-tokens.scss',
    '../../../../../theme/_bq-blocks.scss',
    '../../../../../test-utils/drawn-part.scss',
  ],
  template: `<div
    class="page bq-on-head"
    [style.width.px]="width()"
    [dir]="dir()"
  >
    <app-recipe-row
      [recipe]="recipe()"
      [size]="size()"
      (told)="told.push($event)"
    />
  </div>`,
})
class HostComponent {
  public readonly row = viewChild.required(RecipeRowComponent);
  public readonly width = signal(PHONE);
  public readonly dir = signal<'ltr' | 'rtl'>('ltr');
  public readonly recipe = signal(ESPRESSO);
  public readonly size = signal<'recipe' | 'large'>('recipe');
  public readonly told: Told[] = [];
}

describe('RecipeRowComponent', () => {
  let page: DrawnPart<HostComponent>;

  beforeEach(async () => {
    page = new DrawnPart();
    await page.open(HostComponent);
  });
  afterEach(() => page.close());

  async function show(recipe: RecipeView): Promise<void> {
    page.host.recipe.set(recipe);
    await page.drawn();
  }

  const fields = () => page.all<HTMLInputElement>('input');
  const fieldOf = (name: string) =>
    fields().find(({ ariaLabel }) => ariaLabel.split(',')[0] === name);
  const boxes = () => page.all('app-plate-value.box');
  /** What stands there, in the order in which it is read. */
  const read = () =>
    page
      .all('input, button, .ratio')
      .map((part) =>
        part instanceof HTMLInputElement
          ? `${part.ariaLabel} ${part.value || '–'}`
          : part instanceof HTMLButtonElement
            ? buttonName(part)
            : part.querySelector('.visually-hidden').textContent.trim(),
      );
  /** The names as they can be seen. */
  const names = () =>
    page
      .all('.name label')
      .map(({ innerText }) => innerText.replace(/\s+/g, ' ').trim());
  /** A field reaches 2 beyond its number, for the caret. */
  const fits = () =>
    page
      .all('app-recipe-row *:not(.visually-hidden, input)')
      .map((part) => page.place(part))
      .filter(({ from, to }) => to > from)
      .every(({ from, to }) => from >= -0.5 && to <= page.host.width() + 0.5);

  describe('of an espresso', () => {
    it('leads from the dose to the weight that ends it, the temperature behind a line', () => {
      expect(read()).toEqual([
        'Dosis, Gramm 18',
        'Dosis von der Waage übernehmen',
        'Brühverhältnis 1 zu 2',
        'Stopp bei Gewicht, Gramm 36',
        'Brühtemperatur, Grad Celsius 93',
      ]);
      const [dose, bar, stop, temperature] = [
        fieldOf('Dosis'),
        page.find('app-rest-bar'),
        fieldOf('Stopp bei Gewicht'),
        fieldOf('Brühtemperatur'),
      ].map((part) => page.place(part));
      expect(dose.from).toBe(0);
      expect(bar.from).toBeGreaterThan(dose.to + 10);
      expect(stop.from).toBeGreaterThan(bar.to + 5);
      expect(temperature.from).toBeGreaterThan(stop.to + 30);
      expect(dose.top).toBe(stop.top);
      expect(dose.top).toBe(temperature.top);
      expect(fits()).toBeTrue();
    });

    it('has its ratio over the middle of a bar that is empty before the start', () => {
      const [ratio, bar] = ['.ratio', 'app-rest-bar'].map((part) =>
        page.place(part),
      );
      expect(page.find('.ratio [aria-hidden]').textContent).toBe(
        '1\u00a0:\u00a02',
      );
      expect((ratio.from + ratio.to) / 2).toBeCloseTo(
        (bar.from + bar.to) / 2,
        0,
      );
      expect(bar.top).toBeGreaterThanOrEqual(ratio.bottom);
      expect(bar.bottom - bar.top).toBe(8);
      expect(
        page.find('app-rest-bar').style.getPropertyValue('--bq-rest'),
      ).toBe('');
    });

    it('ends with the name of the target under the bar, all names on one line', () => {
      const [dose, stop, temperature] = page
        .all('.name')
        .map((name) => page.place(name));
      expect(names()).toEqual(['Dosis', 'Stopp bei Gewicht', 'Brühtemperatur']);
      expect(stop.to).toBeCloseTo(page.place('.target .number').to, 0);
      expect(stop.from).toBeLessThan(page.place('app-rest-bar').to);
      expect(stop.from).toBeGreaterThan(dose.to + 7);
      expect(dose.top).toBe(stop.top);
      expect(dose.top).toBe(temperature.top);
      expect(temperature.to).toBe(PHONE);
    });

    it('goes into the target from the bar as well', () => {
      page
        .find('.way')
        .dispatchEvent(new MouseEvent('click', { bubbles: true }));
      expect(document.activeElement).toBe(fieldOf('Stopp bei Gewicht'));
    });

    it('tells what was entered where, a target only as a whole', async () => {
      const enter = async (name: string, text: string) => {
        tapField(fieldOf(name), 0);
        for (const key of text) {
          typeKeys(key);
          await page.drawn();
        }
        expect(page.host.told).withContext('while it is typed').toEqual([]);
        fieldOf(name).blur();
        return page.host.told.splice(0);
      };
      expect(await enter('Stopp bei Gewicht', '44')).toEqual([
        { do: 'target', text: '44' },
      ]);
      expect(await enter('Dosis', '17,5')).toEqual([
        { do: 'enter', field: 'grind_weight', text: '17,5' },
      ]);
      expect(await enter('Brühtemperatur', '92')).toEqual([
        { do: 'enter', field: 'brew_temperature', text: '92' },
      ]);
      page.find<HTMLButtonElement>('button').click();
      expect(page.host.told).toEqual([
        { do: 'take', field: 'grind_weight', from: 'scale' },
      ]);
    });

    it('fills its bar with what a scale tells, without drawing anything anew', () => {
      const rest = () =>
        page.find('app-rest-bar').style.getPropertyValue('--bq-rest');
      page.host.row().fill(0.4236);
      expect(rest()).toBe('0.424');
      page.host.row().fill(1);
      expect(rest()).toBe('1');
    });

    it('has the whole width without a temperature', async () => {
      await show({ ...ESPRESSO, beside: undefined });
      expect(page.place('.target .number').to).toBe(PHONE);
      expect(page.all('.beside')).toEqual([]);
    });

    it('parts the row in halves where nothing leads anywhere', async () => {
      await show({
        dose: DOSE,
        beside: TEMPERATURE,
        way: 'arrow',
      });
      expect(page.all('.way, .target')).toEqual([]);
      expect(page.place('.beside').from).toBeCloseTo((PHONE + 8) / 2, 0);

      await show({
        dose: missing(DOSE),
        beside: missing(TEMPERATURE),
        way: 'arrow',
      });
      expect(boxes().map((box) => page.place(box))).toEqual([
        jasmine.objectContaining({ from: 0, to: (PHONE - 8) / 2 }),
        jasmine.objectContaining({ from: (PHONE + 8) / 2, to: PHONE }),
      ]);
    });
  });

  describe('of a filter', () => {
    beforeEach(() => show(FILTER));

    it('leads to its water, which the scale can hand over, too', () => {
      expect(read()).toEqual([
        'Dosis, Gramm 15',
        'Dosis von der Waage übernehmen',
        'Brühverhältnis 1 zu 16,7',
        'Wassermenge, Gramm 250',
        'Wassermenge von der Waage übernehmen',
        'Brühtemperatur, Grad Celsius 94',
      ]);
      expect(fits()).toBeTrue();
    });

    it('has an arrow in the place of the bar where no scale would fill it', async () => {
      const bar = page.place('app-rest-bar');
      await show({ ...FILTER, way: 'arrow' });

      expect(page.all('app-rest-bar')).toEqual([]);
      const arrow = page.place('.arrow');
      expect(arrow.from).toBe(bar.from);
      expect(arrow.to).toBe(bar.to);
      expect(arrow.top).toBe(bar.top);
      expect(page.find('.arrow').ariaHidden).toBe('true');
    });
  });

  describe('with a number missing', () => {
    const at = (box: Element) => {
      const { from, to } = page.place(box);
      return [Math.round(from), Math.round(to)];
    };

    it('has a box in its place, and the others stay in theirs', async () => {
      const stop = page.place(fieldOf('Stopp bei Gewicht'));
      await show({
        dose: missing(DOSE),
        target: STOP,
        beside: missing(TEMPERATURE),
        way: 'bar',
      });

      expect(boxes().map(at)).toEqual([
        [0, 105],
        [PHONE - 121, PHONE],
      ]);
      expect(boxes().every((box) => box.getBoundingClientRect().height === 56))
        .withContext('each 56 high')
        .toBeTrue();
      const now = page.place(fieldOf('Stopp bei Gewicht'));
      expect(Math.abs(now.to - stop.to)).toBeLessThan(10);
      expect(page.place('app-rest-bar').from).toBeCloseTo(113, 0);
      // It stands on the lower edge of the boxes.
      expect(page.place('.target .name').bottom).toBeCloseTo(
        page.place(boxes()[0]).bottom,
        0,
      );
      expect(fits()).toBeTrue();
    });

    it('is three boxes where all are missing, the target in the middle', async () => {
      await show({
        dose: missing(DOSE),
        target: missing(WATER),
        beside: missing(TEMPERATURE),
        way: 'bar',
      });
      expect(page.all('.way')).toEqual([]);
      expect(boxes().map(at)).toEqual([
        [0, 105],
        [113, PHONE - 129],
        [PHONE - 121, PHONE],
      ]);
    });

    it('has one for the target alone beside the dose', async () => {
      await show({ ...ESPRESSO, target: missing(STOP) });
      expect(boxes().length).toBe(1);
      expect(page.place(boxes()[0]).from).toBeGreaterThan(
        page.place('.dose .name').to + 7,
      );
      expect(fieldOf('Stopp bei Gewicht').ariaLabel).toBe(
        'Stopp bei Gewicht, Gramm',
      );
    });

    it('keeps its boxes in line where a name takes two of them', async () => {
      await page.speak('en');
      await show({
        dose: missing(DOSE),
        target: missing(WATER),
        beside: missing(TEMPERATURE),
        way: 'bar',
      });
      const [dose, target, beside] = boxes().map((box) => page.place(box));
      const words = page.place('.target .name label .whole');

      expect(words.bottom - words.top).toBeGreaterThan(30);
      expect(words.from - target.from).toBeCloseTo(11, 0);
      expect([dose.top, dose.bottom]).toEqual([target.top, target.bottom]);
      expect([beside.top, beside.bottom]).toEqual([target.top, target.bottom]);
    });
  });

  describe('of the first brew of all', () => {
    beforeEach(() => show(FIRST));

    it('asks for grind size, dose and target with three boxes beside each other', () => {
      expect(read()).toEqual([
        'Mahlgrad –',
        'Dosis, Gramm –',
        'Wassermenge, Gramm –',
      ]);
      const places = boxes().map((box) => page.place(box));
      expect(places.length).toBe(3);
      expect(new Set(places.map(({ top }) => top)).size).toBe(1);
      expect(places[0].from).toBe(0);
      expect(places[1].from - places[0].to).toBeCloseTo(8, 0);
      expect(places[2].from - places[1].to).toBeCloseTo(8, 0);
      expect(places[2].to).toBe(PHONE);
      // A longer name has a wider box.
      expect(places.map(({ from, to }) => Math.round(to - from))).toEqual([
        115, 92, 135,
      ]);
      expect(fieldOf('Mahlgrad').getAttribute('inputmode')).toBeNull();
    });

    it('keeps them until each has its number, so nothing moves under the finger', async () => {
      const before = boxes().map((box) => page.place(box));
      await show({ ...FIRST, grind: GRIND, dose: DOSE });

      expect(boxes().map((box) => page.place(box))).toEqual(before);
      expect(fields().map(({ value }) => value)).toEqual(['22', '18', '']);
    });

    it('becomes the usual row around dose and target, which stay the same fields', async () => {
      const [, dose, water] = fields();
      dose.focus();
      await show({ ...FILTER, grind: undefined });

      expect(boxes()).toEqual([]);
      expect(fields().slice(0, 2)).toEqual([dose, water]);
      expect(document.activeElement).toBe(dose);
      expect(page.all('.way').length).toBe(1);
    });

    it('is one group with a name, like every recipe', async () => {
      const group = () => {
        const [first, ...others] = page.all('[role="group"]');
        return [first?.ariaLabel, others.length, first?.contains(fields()[0])];
      };
      expect(group()).toEqual(['Rezept', 0, true]);
      await show(ESPRESSO);
      expect(group()).toEqual(['Rezept', 0, true]);
    });

    it('is two where nothing leads anywhere', async () => {
      await show({ ...FIRST, target: undefined });
      const [grind, dose] = boxes().map((box) => page.place(box));
      expect(boxes().length).toBe(2);
      expect(grind.to - grind.from).toBeCloseTo(dose.to - dose.from, 0);
    });
  });

  describe('after the shot', () => {
    it('grows with what has come of it', async () => {
      page.host.size.set('large');
      await show({
        dose: { ...DOSE, fromScale: undefined },
        target: {
          ...STOP,
          field: 'brew_beverage_quantity',
          label: 'BREW_DATA_BREW_BEVERAGE_QUANTITY',
          short: undefined,
          text: '36,4',
          number: 36.4,
        },
        beside: {
          ...TEMPERATURE,
          field: 'brew_time',
          label: 'BREW_DATA_TIME',
          short: undefined,
          unit: undefined,
          unitSaid: undefined,
          text: '0:28',
          number: undefined,
        },
        ratio: { shown: '1\u00a0:\u00a02,02', spoken: '1 zu 2,02' },
        way: 'bar',
        share: 1,
      });
      const sizeOf = (field: HTMLElement) =>
        Math.round(parseFloat(getComputedStyle(field).fontSize));
      expect(fields().map(sizeOf)).toEqual([28, 60, 46]);
      expect(
        page.find('app-rest-bar').style.getPropertyValue('--bq-rest'),
      ).toBe('1');
      expect(fits()).toBeTrue();
    });
  });

  describe('on any screen', () => {
    const SIZES = [
      [296, 100],
      [320, 100],
      [328, 100],
      [343, 100],
      [358, 106],
      [366, 130],
      [296, 115],
      [552, 100],
    ] as const;

    it('stands side by side as long as it has room, and nothing is cut in either language', async () => {
      for (const recipe of [
        ESPRESSO,
        FILTER,
        { ...ESPRESSO, dose: missing(DOSE) },
        { ...FILTER, target: missing(WATER), beside: missing(TEMPERATURE) },
        FIRST,
      ]) {
        await show(recipe);
        for (const [width, textSize] of SIZES) {
          await page.resize(width, textSize);
          await page.speak('en');
          expect(fits())
            .withContext(`${read()[0]} at ${width}, ${textSize} %`)
            .toBeTrue();
          await page.speak('de');
          const context = `${read()[0]} at ${width}, ${textSize} %`;
          expect(fits()).withContext(context).toBeTrue();
          if (recipe === ESPRESSO || recipe === FILTER) {
            const [dose, target, beside] = fields().map((field) =>
              page.place(field),
            );
            expect(target.top).withContext(context).toBeCloseTo(dose.top, 0);
            expect(beside.top).withContext(context).toBeCloseTo(dose.top, 0);
          }
        }
      }
    });

    it('holds long numbers as well, in smaller digits where they need it', async () => {
      const digits = () =>
        parseFloat(getComputedStyle(fieldOf(names()[0])).fontSize);
      await page.resize(296);
      const usual = digits();
      for (const [dose, water] of [
        ['17,6', '251,3'],
        ['18,55', '250,5'],
        ['60,5', '1000,5'],
        ['18,55', '1000,5'],
      ]) {
        await show({
          ...FILTER,
          dose: { ...DOSE, text: dose },
          target: { ...WATER, text: water },
        });
        for (const [width, textSize] of [
          [296, 100],
          [296, 106],
          [296, 119],
          [328, 100],
          [366, 130],
          [366, 147],
        ] as const) {
          await page.resize(width, textSize);
          for (const language of ['en', 'de'] as const) {
            await page.speak(language);
            const context = `${dose} to ${water} at ${width}, ${textSize} %, ${language}`;
            expect(fits()).withContext(context).toBeTrue();
            const [from, ratio, to] = [
              '.dose .number',
              '.ratio [aria-hidden]',
              '.target .number',
            ].map((part) => page.place(part));
            expect(ratio.from).withContext(context).toBeGreaterThan(from.to);
            expect(ratio.to).withContext(context).toBeLessThan(to.from);
          }
        }
        await page.resize(296);
        expect(digits()).toBeLessThanOrEqual(usual);
      }
      expect(digits()).toBeLessThan(usual);
    });

    it('takes the short names where the whole ones have no room, and still says the whole', async () => {
      await page.resize(343);
      expect(names()).toEqual(['Dosis', 'Stopp bei Gewicht', 'Temperatur']);
      expect(fields().at(-1).ariaLabel).toBe('Brühtemperatur, Grad Celsius');

      await page.resize(296, 112);
      expect(names()).toEqual(['Dosis', 'Stopp', 'Temperatur']);
    });

    it('stands one below the other at large text', async () => {
      for (const [width, textSize] of [
        [366, 150],
        [366, 200],
        [296, 130],
        [296, 200],
      ] as const) {
        for (const recipe of [ESPRESSO, FILTER]) {
          await show(recipe);
          await page.resize(width, textSize);
          const context = `${read()[0]} at ${width}, ${textSize} %`;
          const [dose, target, beside] = fields().map((field) =>
            page.place(field),
          );
          const bar = page.place('app-rest-bar');
          expect(dose.top).withContext(context).toBeCloseTo(target.top, 0);
          expect(bar.top).withContext(context).toBeGreaterThan(target.bottom);
          expect(bar.from).withContext(context).toBe(0);
          expect(bar.to).withContext(context).toBe(width);
          expect(beside.top).withContext(context).toBeGreaterThan(bar.bottom);
          expect(fits()).withContext(context).toBeTrue();
          // The digits have the line to themselves, and grow with the text.
          for (const field of fields()) {
            expect(parseFloat(getComputedStyle(field).fontSize))
              .withContext(context)
              .toBeCloseTo(0.26 * textSize, 0);
          }
        }
        await show({
          ...FILTER,
          dose: { ...DOSE, text: '18,55' },
          target: { ...WATER, text: '1000,5' },
        });
        expect(fits()).withContext(`${width}, ${textSize} %`).toBeTrue();
        expect(page.place('.target .number').from).toBeGreaterThan(
          page.place('.dose .number').to,
        );
        await show({
          dose: missing(DOSE),
          target: missing(WATER),
          beside: missing(TEMPERATURE),
          way: 'bar',
        });
        for (const box of boxes()) {
          expect(at(box)).toEqual([0, width]);
        }
      }
    });

    const at = (box: Element) => {
      const { from, to } = page.place(box);
      return [Math.round(from), Math.round(to)];
    };

    it('is turned round from right to left, its numbers are not', async () => {
      page.host.dir.set('rtl');
      await show(FILTER);
      const [dose, water, temperature] = fields().map((field) =>
        page.place(field),
      );
      expect(dose.from).toBeLessThan(water.from);
      expect(water.from).toBeLessThan(temperature.from);
      expect(fits()).toBeTrue();
      const ratio = getComputedStyle(page.find('.ratio'));
      expect(ratio.direction).toBe('ltr');
    });
  });
});
