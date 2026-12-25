import { Component, signal, ViewEncapsulation } from '@angular/core';

import {
  tapField,
  typeKeys,
} from '../../../../../components/ui/select-on-focus/__tests__/tap-field';
import { DrawnPart } from '../../../../../test-utils/drawn-part';
import { buttonName } from '../../../../../test-utils/tap';
import type { Told } from '../../told';
import { PlateValueComponent } from '../plate-value.component';
import type { PlateNumber } from '../recipe-view';
import { CLICKS } from './example-grinds';

const DOSE: PlateNumber = {
  field: 'grind_weight',
  label: 'BREW_CARD_GRIND_WEIGHT',
  text: '18',
  number: 18,
  unit: 'g',
  unitSaid: 'Gramm',
  state: 'open',
  fresh: false,
  fromScale: 'A11Y.SET_GRIND_DOSE_FROM_SCALE',
};
const NO_DOSE: PlateNumber = { ...DOSE, text: '', number: undefined };
const STOP: PlateNumber = {
  label: 'PREPARATION_MACHINE_STOP_AT_WEIGHT',
  text: '36',
  number: 36,
  unit: 'g',
  unitSaid: 'Gramm',
  state: 'open',
  fresh: false,
};

@Component({
  imports: [PlateValueComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    '../../../../../theme/bq-tokens.scss',
    '../../../../../theme/_bq-blocks.scss',
    '../../../../../test-utils/drawn-part.scss',
  ],
  styles: '.page { padding: 16px; }',
  template: `<div
    class="page bq-on-head"
    [style.width.px]="width()"
    [dir]="dir()"
  >
    <app-plate-value
      [view]="view()"
      [size]="size()"
      [boxed]="boxed()"
      [describedBy]="describedBy()"
      rolls
      (told)="told.push($event)"
    />
  </div>`,
})
class HostComponent {
  public readonly width = signal(120);
  public readonly dir = signal<'ltr' | 'rtl'>('ltr');
  public readonly view = signal(DOSE);
  public readonly size = signal<'recipe' | 'large'>('recipe');
  public readonly boxed = signal(false);
  public readonly describedBy = signal('');
  public readonly told: Told[] = [];
}

describe('PlateValueComponent', () => {
  let page: DrawnPart<HostComponent>;

  beforeEach(async () => {
    page = new DrawnPart();
    await page.open(HostComponent);
  });
  afterEach(() => page.close());

  const field = () => page.find<HTMLInputElement>('input');
  const button = () => page.find<HTMLButtonElement>('button');
  const styleOf = (selector: string, pseudo?: string) =>
    getComputedStyle(page.find(selector), pseudo);

  async function show(view: PlateNumber): Promise<void> {
    page.host.view.set(view);
    await page.drawn();
  }

  /** Types in place of what stands there, key by key. */
  async function type(text: string): Promise<void> {
    tapField(field(), 0);
    for (const key of text) {
      typeKeys(key);
      await page.drawn();
    }
  }

  describe('a number', () => {
    it('stands there in the digits of values, its unit right behind it, its name below', () => {
      expect(field().value).toBe('18');
      expect(styleOf('input').fontFamily).toContain('BQ Digits');
      expect(styleOf('input').fontSize).toBe('28px');

      const [number, unit, name] = ['input', 'small', '.name'].map((part) =>
        page.place(part),
      );
      expect(page.find('small').textContent.trim()).toBe('g');
      expect(page.find('.name').textContent.trim()).toBe('Dosis');
      expect(unit.from - number.to).toBeGreaterThan(0);
      expect(unit.from - number.to).toBeLessThan(8);
      expect(name.from).toBe(number.from);
      expect(name.top).toBeGreaterThan(number.top + 25);
    });

    it('is as wide as it is typed', async () => {
      const width = () => field().getBoundingClientRect().width;
      const caret = 2;
      const two = width() - caret;

      await type('1800');

      expect(width() - caret).toBeCloseTo(2 * two, 0);
      expect(page.place('small').from - page.place('input').to).toBeLessThan(8);
    });

    it('has the quiet line of all that can be typed on the plate, which grows with the focus', async () => {
      const line = () => styleOf('.typed', '::before');
      expect(line().height).toBe('1px');
      expect(line().backgroundColor).toBe('rgb(165, 141, 121)');
      expect(parseFloat(line().width)).toBeCloseTo(
        field().getBoundingClientRect().width - 2,
        0,
      );

      field().focus();
      await page.drawn();

      expect(line().height).toBe('2px');
      expect(line().backgroundColor).toBe('rgb(255, 255, 255)');
    });

    it('says its name and its unit, whatever finds room', async () => {
      expect(field().ariaLabel).toBe('Dosis, Gramm');
      expect(field().inputMode).toBe('decimal');

      await show({ ...DOSE, unit: undefined, unitSaid: undefined });
      expect(field().ariaLabel).toBe('Dosis');
    });

    it('is selected by a tap on it, on its name and around them, on 44 by 44', () => {
      const selected = () => {
        const { selectionStart, selectionEnd, value } = field();
        const isAll = selectionStart === 0 && selectionEnd === value.length;
        const lands = document.activeElement === field() && isAll;
        field().blur();
        return lands;
      };
      tapField(field(), 1);
      expect(selected()).withContext('the number').toBeTrue();

      const { from, top } = page.place('.number');
      for (const [x, y] of [
        [from - 5, top - 3],
        [from + 37, top - 3],
        [from - 5, top + 40],
      ]) {
        page.at(x, y).dispatchEvent(new MouseEvent('click', { bubbles: true }));
        expect(selected()).withContext(`${x}, ${y}`).toBeTrue();
      }
    });

    it('is only to read where nobody can type it', async () => {
      await show({ ...DOSE, state: 'readonly' });

      expect(page.all('input, button')).toEqual([]);
      expect(page.find('.page').innerText.replace(/\s+/g, ' ')).toContain('18');
      expect(page.find('.visually-hidden').textContent.trim()).toBe(
        'Dosis: 18 Gramm',
      );
      expect(page.all('.typed')).toEqual([]);

      // Without a box, which would ask for it.
      await show({ ...NO_DOSE, state: 'readonly' });
      expect(page.all('.box')).toEqual([]);
      expect(page.find('.number').textContent.trim()).toBe('–');
      expect(page.find('.visually-hidden').textContent.trim()).toBe(
        'Dosis: leer',
      );
    });

    it('underlines what is new since the last choice, also in words', async () => {
      await show({ ...DOSE, fresh: true });
      const line = styleOf('.number', '::before');

      expect(line.height).toBe('2px');
      expect(line.backgroundColor).toBe('rgb(217, 180, 138)');
      // Up to the end of its unit.
      expect(parseFloat(line.width)).toBeGreaterThan(
        field().getBoundingClientRect().width + 8,
      );
      const described = field().getAttribute('aria-describedby');
      expect(document.getElementById(described).textContent.trim()).toBe(
        'neu nach dem Wechsel',
      );
    });
  });

  describe('named by its unit', () => {
    beforeEach(() => show(CLICKS.size));

    it('has that below it alone, and says its name all the same', () => {
      expect(page.find('.name').innerText.trim()).toBe('Klicks');
      expect(page.all('small')).toEqual([]);
      expect(field().ariaLabel).toBe('Mahlgrad, Klicks');
    });

    it('has its own name on the box that asks for it, and the unit behind what is typed', async () => {
      await show({ ...CLICKS.size, text: '', isNamedByUnit: false });
      expect(page.find('.name').innerText.trim()).toBe('Mahlgrad');

      await type('24');
      expect(page.find('small').textContent.trim()).toBe('Klicks');
    });
  });

  it('is described by a text that stands elsewhere, besides that it is new', async () => {
    const describedBy = () => field().getAttribute('aria-describedby');
    expect(describedBy()).toBeNull();

    page.host.describedBy.set('for-whom');
    await page.drawn();
    expect(describedBy()).toBe('for-whom');

    await show({ ...DOSE, fresh: true });
    expect(describedBy().split(' ').length).toBe(2);
    expect(describedBy()).toContain('for-whom');
  });

  describe('in words', () => {
    const TYPED = 'zwischen 3 und 4, eher Richtung 3';

    beforeEach(async () => {
      page.host.size.set('large');
      page.host.width.set(200);
      await show(CLICKS.size);
    });

    it('look like words, and find room where the number has some', async () => {
      const { top, bottom } = page.place('.typed');
      await type(TYPED);

      expect(styleOf('input').fontSize).toBe('17px');
      expect(styleOf('input').fontFamily).not.toContain('BQ Digits');
      expect(page.place('.typed').to).toBeLessThanOrEqual(16 + 200);
      // The line does not move for them.
      expect(page.place('.typed').top).toBeCloseTo(top, 0);
      expect(page.place('.typed').bottom).toBeCloseTo(bottom, 0);
    });

    it('are digits again with a number, and in no field that is one alone', async () => {
      await type('etwa 2');
      field().blur();
      await type('22');
      expect(styleOf('input').fontSize).toBe('48px');

      await show({ ...DOSE, inWords: false });
      await type('achtzehn');
      expect(styleOf('input').fontFamily).toContain('BQ Digits');
    });
  });

  describe('typed', () => {
    it('is told as the field is left, never one key of it', async () => {
      await show(STOP);
      await type('44');
      expect(field().value).toBe('44');
      expect(page.host.told).toEqual([]);

      field().blur();
      expect(page.host.told).toEqual([{ do: 'target', text: '44' }]);
    });

    it('is told with its field, and once', async () => {
      await type('17,5');
      field().blur();
      field().focus();
      field().blur();

      expect(page.host.told).toEqual([
        { do: 'enter', field: 'grind_weight', text: '17,5' },
      ]);
    });

    it('is nothing to tell where it is the same again', async () => {
      await type('18');
      field().blur();
      expect(page.host.told).toEqual([]);
    });

    it('is told by the key of the keyboard that ends it', async () => {
      await type('19');
      field().dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
      );
      expect(document.activeElement).not.toBe(field());
      expect(page.host.told.length).toBe(1);
    });

    it('gives way to how the brew writes it, also where that did not change', async () => {
      await type('18,00');
      field().blur();
      await page.drawn();
      expect(field().value).toBe('18');

      // Left at once, before anything was drawn.
      tapField(field(), 0);
      typeKeys('abc');
      field().blur();
      await page.drawn();
      expect(field().value).toBe('18');
    });

    it('can be nothing', async () => {
      tapField(field(), 0);
      document.execCommand('delete');
      await page.drawn();
      // It stays where it is under the finger.
      expect(page.all('.box')).toEqual([]);
      expect(field().placeholder).toBe('–');

      field().blur();
      expect(page.host.told).toEqual([
        { do: 'enter', field: 'grind_weight', text: '' },
      ]);
    });

    it('stays while something else about the brew changes', async () => {
      await type('17');
      await show({ ...DOSE, fromScale: undefined });
      expect(field().value).toBe('17');
      expect(document.activeElement).toBe(field());
    });
  });

  describe('missing', () => {
    beforeEach(() => show(NO_DOSE));

    it('is a box in its place, 56 high, its name on top and a dash at the lower edge', () => {
      const [box, name, number] = ['.box', '.name label', 'input'].map((part) =>
        page.place(part),
      );
      expect(box.bottom - box.top).toBe(56);
      expect(box.to - box.from).toBe(120);
      expect(styleOf('.box .value').borderTopWidth).toBe('1px');
      expect(styleOf('.box .value').borderTopColor).toBe('rgb(165, 141, 121)');
      expect(name.top).toBeLessThan(number.top);
      expect(box.bottom - number.bottom).toBeCloseTo(5, 0);
      expect(field().placeholder).toBe('–');
      expect(page.all('small')).toEqual([]);
      expect(field().ariaLabel).toBe('Dosis, Gramm');
    });

    it('takes a tap anywhere in it, and shows the focus around all of it', async () => {
      const box = page.place('.box');
      for (const [x, y] of [
        [box.from + 3, box.top + 3],
        [box.from + 60, box.bottom - 3],
      ]) {
        page.at(x, y).dispatchEvent(new MouseEvent('click', { bubbles: true }));
        expect(document.activeElement).withContext(`${x}, ${y}`).toBe(field());
        field().blur();
      }

      field().focus();
      await page.drawn();
      expect(styleOf('.box .value').outlineWidth).toBe('3px');
      expect(styleOf('.typed', '::before').content).toBe('none');
    });

    it('stays a box while it is typed, and becomes the number in the same field', async () => {
      const same = field();
      await type('18');
      expect(page.all('.box').length).toBe(1);
      expect(page.find('small').textContent.trim()).toBe('g');

      field().blur();
      expect(page.host.told).toEqual([
        { do: 'enter', field: 'grind_weight', text: '18' },
      ]);
      await show(DOSE);
      expect(page.all('.box')).toEqual([]);
      expect(field()).toBe(same);
      expect(field().value).toBe('18');
    });

    it('is a box with its number in it for as long as its place asks for one', async () => {
      page.host.boxed.set(true);
      await show(DOSE);

      expect(page.all('.box').length).toBe(1);
      expect(field().value).toBe('18');
      expect(styleOf('input').fontSize).toBe('20px');
    });
  });

  describe('from the scale', () => {
    it('is asked for with the sign beside its name, on 44 by 44', () => {
      expect(buttonName(button())).toBe('Dosis von der Waage übernehmen');
      const [sign, name] = [button(), page.find('.name label')].map((part) =>
        page.place(part),
      );
      expect(sign.from).toBeGreaterThan(name.to);
      expect(sign.bottom).toBeLessThanOrEqual(page.place('.name').bottom);

      // Down and towards the end, so that number and name keep their own.
      for (const [x, y] of [
        [sign.from + 1, sign.top - 4],
        [sign.from + 42, sign.top + 5],
        [sign.from + 1, sign.top + 36],
      ]) {
        expect(page.at(x, y)).withContext(`${x}, ${y}`).toBe(button());
      }

      button().click();
      expect(page.host.told).toEqual([
        { do: 'take', field: 'grind_weight', from: 'scale' },
      ]);
    });

    it('is asked for in the box as well, at its end', async () => {
      await show(NO_DOSE);
      const [sign, box] = [button(), '.box'].map((part) => page.place(part));
      expect(box.to - sign.to).toBeLessThanOrEqual(10);
      expect(box.bottom - sign.bottom).toBeLessThanOrEqual(10);

      button().click();
      expect(page.host.told.length).toBe(1);
      expect(document.activeElement).not.toBe(field());
    });

    it('flashes as it comes, not with the tap that asks for it', async () => {
      const number = page.find('.number');
      const flashes = () => number.getAnimations();
      button().click();
      await page.drawn();
      expect(flashes().length).toBe(0);

      const taken = { ...DOSE, text: '17,6', number: 17.6, taken: 1 };
      await show(taken);
      expect(flashes().length).toBe(1);

      // The same weight once more.
      const isOver = new Promise((resolve) =>
        number.addEventListener('animationend', resolve, { once: true }),
      );
      flashes()[0].finish();
      await isOver;
      await page.drawn();
      await show({ ...taken, taken: 2 });
      expect(flashes().length).toBe(1);
    });

    it('shows beside its sign what the scale does while nothing lies there, and moves nothing', async () => {
      for (const [view, dir] of [
        [DOSE, 'ltr'],
        [DOSE, 'rtl'],
        [NO_DOSE, 'ltr'],
      ] as const) {
        page.host.dir.set(dir);
        await show(view);
        const [number, sign] = [field(), button()].map((part) =>
          page.place(part),
        );
        button().click();
        await show({ ...view, scaleShows: '0\u00a0g' });

        const reading = page.place('.reading');
        expect(page.find('.reading').textContent).toBe('0\u00a0g');
        expect(page.find('.reading').ariaHidden).toBe('true');
        expect(reading.to).toBeLessThan(sign.from);
        expect(page.place(field())).toEqual(number);
        expect(page.place(button())).toEqual(sign);
        // The name steps back for it, but not on top of a box.
        expect(styleOf('.name label').visibility).toBe(
          view === DOSE ? 'hidden' : 'visible',
        );
        expect(page.all('.taken')).toEqual([]);
      }
    });

    it('has no sign where no scale hands it over', async () => {
      await show({ ...DOSE, fromScale: undefined });
      expect(page.all('button')).toEqual([]);
    });
  });

  describe('set from elsewhere', () => {
    const rolls = () =>
      page.all('app-digit-roll .now').map((d) => d.textContent);

    it('rolls the digits that change, in the direction of the step', async () => {
      await show(STOP);
      expect(rolls()).toEqual([]);

      await show({ ...STOP, text: '37', number: 37 });
      expect(rolls()).toEqual(['3', '7']);
      expect(styleOf('app-digit-roll').getPropertyValue('--by')).toBe('1');
      expect(styleOf('input').color).toBe('rgba(0, 0, 0, 0)');

      await show({ ...STOP, text: '36,5', number: 36.5 });
      expect(styleOf('app-digit-roll').getPropertyValue('--by')).toBe('-1');
    });

    it('does not where it was typed here, was missing, or came with another choice', async () => {
      await show(STOP);
      await type('44');
      field().blur();
      await show({ ...STOP, text: '44', number: 44 });
      expect(rolls()).withContext('typed').toEqual([]);

      await show({ ...STOP, text: '250', number: 250, fresh: true });
      expect(rolls()).withContext('chosen').toEqual([]);

      await show({ ...STOP, text: '', number: undefined });
      await show(STOP);
      expect(rolls()).withContext('missing').toEqual([]);
    });
  });

  describe('large', () => {
    it('is as high as its digits, and its line keeps clear of a comma', async () => {
      page.host.size.set('large');
      await show({ ...DOSE, text: '36,4', number: 36.4 });

      expect(styleOf('input').fontSize).toBe('48px');
      const { top, bottom } = page.place('.typed');
      expect(bottom - top).toBeCloseTo(0.86 * 48, 0);
    });

    it('rolls its digits right where they stand', async () => {
      page.host.size.set('large');
      await show(STOP);
      await show({ ...STOP, text: '37', number: 37 });

      const [number, digit] = ['input', 'app-digit-roll .now'].map((part) =>
        page.place(part),
      );
      expect([digit.top, digit.bottom]).toEqual([number.top, number.bottom]);
    });
  });

  it('turns round from right to left, its number is read as ever', async () => {
    page.host.dir.set('rtl');
    await page.drawn();

    expect(page.place('small').from).toBe(16);
    expect(page.place('small').from).toBeLessThan(page.place('input').from);
    expect(page.place(button()).from).toBeGreaterThan(
      page.place('.name label').to,
    );
  });

  it('keeps its parts apart at the largest text', async () => {
    await page.resize(320, 200);
    expect(styleOf('input').fontSize).toBe('56px');
    expect(page.place('.name').top).toBeGreaterThan(
      page.place('input').top + 50,
    );

    await show(NO_DOSE);
    const [name, number, box] = ['.name label', 'input', '.box'].map((part) =>
      page.place(part),
    );
    expect(name.bottom).toBeLessThanOrEqual(number.top + 1);
    expect(number.bottom).toBeLessThan(box.bottom);
  });
});
