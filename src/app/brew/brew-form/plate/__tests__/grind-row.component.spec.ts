import { Component, signal, ViewEncapsulation } from '@angular/core';

import {
  tapField,
  typeKeys,
} from '../../../../../components/ui/select-on-focus/__tests__/tap-field';
import { accessibleName } from '../../../../../test-utils/accessible-name';
import { DrawnPart } from '../../../../../test-utils/drawn-part';
import type { Told } from '../../told';
import { GrindRowComponent } from '../grind-row.component';
import type { GrindView } from '../grind-view';
import {
  CLICKS,
  FOREIGN,
  MICRONS,
  NONE,
  NUMBER,
  TURNS,
} from './example-grinds';
import { COMANDANTE } from './example-strip';

/** What a phone of 390 leaves between its edges. */
const PHONE = 358;

/** So far a large digit is set out over the edge, for the air before it, in shares of its size. */
const SET_OUT = 0.03;

const KINDS = { NUMBER, CLICKS, TURNS, MICRONS, NONE, FOREIGN } as const;
/** The first brew with this bean. */
const OF_OTHER: GrindView = { ...NUMBER, last: [], isOfOtherBean: true };
/** A grinder without a scale whose user writes the unit himself. */
const OWN_UNIT: GrindView = {
  ...CLICKS,
  size: { ...CLICKS.size, text: '20', number: 20 },
  ownUnit: ' Klicks',
};

/** On a grinder whose burrs only just find no room beside "14.5". */
function onBurrs(text: string, ...last: string[]): GrindView {
  return {
    ...NUMBER,
    size: { ...NUMBER.size, text, number: Number(text.replace(',', '.')) },
    widest: '14,5',
    mill: { ...NUMBER.mill, detail: 'SSP Red' },
    last: last.map((one) => ({ text: one, said: one, stored: one })),
  };
}

@Component({
  imports: [GrindRowComponent],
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
    <app-grind-row
      [grind]="grind()"
      [locked]="locked()"
      (told)="told.push($event)"
    />
  </div>`,
})
class HostComponent {
  public readonly width = signal(PHONE);
  public readonly dir = signal<'ltr' | 'rtl'>('ltr');
  public readonly grind = signal<GrindView>(NUMBER);
  public readonly locked = signal(false);
  public readonly told: Told[] = [];
}

describe('GrindRowComponent', () => {
  let page: DrawnPart<HostComponent>;

  beforeEach(async () => {
    page = new DrawnPart();
    await page.open(HostComponent);
  });
  afterEach(() => page.close());

  const field = () => page.find<HTMLInputElement>('input');
  const isSeen = (part: Element) => part.getClientRects().length > 0;
  const keys = () => page.all<HTMLButtonElement>('button').filter(isSeen);
  const nameOf = (key: Element) => key.ariaLabel ?? accessibleName(key);
  const key = (name: string) =>
    keys().find((one) => nameOf(one).startsWith(name));
  const height = () => {
    const { top, bottom } = page.place('app-grind-row');
    return bottom - top;
  };
  const middle = (part: Element | string) => {
    const { top, bottom } = page.place(part);
    return (top + bottom) / 2;
  };

  /** What has got another width is measured again as the next frame is laid out. */
  async function laidOut(): Promise<void> {
    for (let frame = 0; frame < 2; frame++) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }
  }

  async function show(grind: GrindView): Promise<void> {
    const isBelow = () => page.all('.below').length > 0;
    const wasBelow = isBelow();
    page.host.grind.set(grind);
    await page.drawn();
    // The earlier ones get another width as the grinder changes its line.
    if (isBelow() !== wasBelow) {
      await laidOut();
    }
  }

  async function resize(width: number, textSize = 100): Promise<void> {
    await page.resize(width, textSize);
    await laidOut();
  }

  it('is read as number, earlier ones, grinder, finer and coarser', () => {
    const parts = page
      .all('input, button')
      .map((part) =>
        part instanceof HTMLInputElement
          ? `${part.ariaLabel} ${part.value}`
          : nameOf(part),
      );
    expect(parts).toEqual([
      'Mahlgrad 14,5',
      'zuletzt , Mahlgrade mit dieser Bohne ansehen',
      'Mahlgrad 14 übernehmen',
      'Mahlgrad 16 übernehmen',
      'Mühle: Niche Zero',
      'Feiner, auf 14',
      'Gröber, auf 15',
    ]);
    const group = page.find('[role="group"]');
    expect(group.ariaLabel).toBe('Mahlgrad');
  });

  it('leads with a number of 48, its name and that of the grinder on one line below', () => {
    expect(getComputedStyle(field()).fontSize).toBe('48px');
    const [name, grinder, word] = [
      '.name label',
      'app-chosen-name',
      '.word:not(button)',
    ].map((part) => page.place(part));

    expect(page.place('.typed').from).toBeCloseTo(-SET_OUT * 48, 0);
    expect(Math.abs(name.bottom - word.bottom)).toBeLessThan(2);
    expect(Math.abs(name.bottom - grinder.bottom)).toBeLessThan(3);
    expect(name.top).toBeGreaterThanOrEqual(page.place('.typed').bottom);
    expect(grinder.from - page.place('.typed').to).toBeCloseTo(
      12 + SET_OUT * 48,
      0,
    );
    expect(page.place('app-step-buttons').to).toBe(PHONE);
  });

  it('is as high for each kind of grind size, also for none, so that nothing below it moves', async () => {
    const heights: number[] = [];
    for (const [kind, grind] of Object.entries(KINDS)) {
      await show(grind);
      heights.push(height());
      expect(Math.abs(height() - heights[0]))
        .withContext(kind)
        .toBeLessThan(0.5);
    }
    expect(heights[0]).toBeCloseTo(65.5, 0);
  });

  it('has digits of one size with every step, smaller ones where any of them makes it long', async () => {
    const sizeOf = async (text: string, widest: string) => {
      await show({ ...NUMBER, widest, size: { ...NUMBER.size, text } });
      return getComputedStyle(field()).fontSize;
    };
    const long = await sizeOf('112,5', '112,5');

    expect(await sizeOf('112', '112,5')).toBe(long);
    expect(await sizeOf('14', '14,5')).toBe('48px');
    expect(long).not.toBe('48px');
  });

  it('has the unit in the place of the name, each kind in its own way', async () => {
    const shown: string[][] = [];
    for (const kind of ['NUMBER', 'CLICKS', 'TURNS', 'MICRONS'] as const) {
      await show(KINDS[kind]);
      shown.push([
        field().value,
        page.find('.name').innerText.trim(),
        field().ariaLabel,
      ]);
    }
    expect(shown).toEqual([
      ['14,5', 'Mahlgrad', 'Mahlgrad'],
      ['24', 'Klicks', 'Mahlgrad, Klicks'],
      ['2.4.7', 'Mahlgrad', 'Mahlgrad'],
      ['640', 'µm', 'Mahlgrad, µm'],
    ]);
  });

  describe('its grinder', () => {
    const grinder = () => page.place('app-chosen-name');
    const number = () => page.place('.typed');

    it('stands below the number with its burrs where it finds no room beside it', async () => {
      expect(grinder().from).toBeGreaterThan(number().to);
      expect(grinder().top).toBeLessThan(number().bottom + 5);

      await show(CLICKS);
      expect(accessibleName(key('Mühle'))).toBe(
        'Mühle: Comandante C40 , Red Clix',
      );
      expect(grinder().from).toBe(0);
      expect(grinder().top).toBeGreaterThanOrEqual(number().bottom);
      // On one line, and the unit has moved behind the number.
      expect(grinder().bottom - grinder().top).toBeLessThan(22);
      const unit = page.place('.name label');
      expect(unit.from - number().to).toBeCloseTo(4 + SET_OUT * 48, 0);
      expect(unit.bottom).toBeLessThan(grinder().top + 2);
    });

    it('stays where it is with every step, as do the earlier ones beside the number', async () => {
      for (const [language, width] of [
        ['en', PHONE],
        ['de', PHONE],
        ['de', 328],
      ] as const) {
        await page.speak(language);
        await resize(width);
        const places: number[][] = [];
        for (const text of ['14,5', '14', '13,5']) {
          await show(onBurrs(text, '15', '16'));
          const { from, top } = grinder();
          places.push([from, top, page.place('.word .text').from]);
        }
        const context = `${language}, ${width}`;
        expect(places[1]).withContext(context).toEqual(places[0]);
        expect(places[2]).withContext(context).toEqual(places[0]);
      }
    });

    it('comes back beside it with a shorter name or on a wider screen', async () => {
      await show(CLICKS);
      expect(grinder().from).toBe(0);

      await resize(552);
      expect(grinder().from).toBeGreaterThan(number().to);

      await resize(PHONE);
      expect(grinder().from).toBe(0);

      await show({ ...CLICKS, mill: { ...COMANDANTE, detail: undefined } });
      expect(grinder().from).toBeGreaterThan(number().to);
    });

    it('opens its chooser, but not in the shot, and says why', async () => {
      key('Mühle').click();
      expect(page.host.told).toEqual([{ do: 'open', sheet: 'mill' }]);
      expect(key('Mühle').getAttribute('aria-haspopup')).toBe('dialog');
      expect(key('Mühle').getAttribute('aria-describedby')).toBeNull();

      page.host.locked.set(true);
      await page.drawn();
      const locked = key('Mühle');
      locked.click();
      expect(page.host.told.length).toBe(1);
      expect(locked.ariaDisabled).toBe('true');
      expect(locked.getAttribute('aria-haspopup')).toBeNull();
      const why = document.getElementById(
        locked.getAttribute('aria-describedby'),
      );
      expect(why.textContent.trim()).toBe('während der Brühung gesperrt');
    });

    it('is underlined where the last choice has brought it along', async () => {
      await show({ ...NUMBER, mill: { ...NUMBER.mill, fresh: true } });
      const line = getComputedStyle(page.find('app-chosen-name'), '::after');
      expect(line.height).toBe('2px');
      const note = document.getElementById(
        key('Mühle').getAttribute('aria-describedby'),
      );
      expect(note.textContent.trim()).toBe('neu nach dem Wechsel');
    });

    it('is missing where the brew has no field for one', async () => {
      await show({ ...NUMBER, mill: undefined });
      expect(key('Mühle')).toBeUndefined();
      expect(height()).toBeCloseTo(65.5, 0);
    });
  });

  describe('without a number', () => {
    it('asks for it with a box, beside it three that were used last, and no steps', async () => {
      await show(NONE);
      const box = page.place('.box');
      expect([box.from, box.to]).toEqual([0, 105]);
      expect(box.bottom - box.top).toBe(56);
      expect(keys().map(nameOf).slice(1, 4)).toEqual([
        'Mahlgrad 14,5 übernehmen',
        'Mahlgrad 14 übernehmen',
        'Mahlgrad 16 übernehmen',
      ]);
      expect(page.all('app-step-buttons')).toEqual([]);
    });

    it('has its grinder in the middle of the box where nobody has used it before', async () => {
      await show({ ...NONE, last: [] });
      expect(page.all('app-earlier-grinds')).toEqual([]);
      expect(middle('app-chosen-name')).toBeCloseTo(middle('.box'), 0);
    });

    it('keeps the field, and what is typed there, as it becomes the number', async () => {
      await show(NONE);
      const same = field();
      tapField(field(), 0);
      typeKeys('15');
      await page.drawn();
      expect(page.all('.box').length).toBe(1);
      field().blur();
      expect(page.host.told).toEqual([
        { do: 'enter', field: 'grind_size', text: '15' },
      ]);

      await show({
        ...NUMBER,
        size: { ...NUMBER.size, text: '15', number: 15 },
      });
      expect(field()).toBe(same);
      expect(page.all('.box')).toEqual([]);
      expect(getComputedStyle(field()).fontSize).toBe('48px');
    });
  });

  describe('of another grinder', () => {
    it('is amber and says for which it was, in the place of the earlier ones', async () => {
      await show(FOREIGN);
      const amber = 'rgb(242, 184, 102)';
      expect(getComputedStyle(field()).color).toBe(amber);
      const hint = page.find('.hint');
      expect(hint.innerText.trim()).toBe('von dir · für Niche Zero');
      expect(getComputedStyle(hint).color).toBe(amber);
      // Colour alone says nothing.
      expect(hint.querySelector('ion-icon').name).toBe('warning-outline');
      expect(field().getAttribute('aria-describedby')).toBe(hint.id);
      expect(page.all('app-earlier-grinds')).toEqual([]);
    });
  });

  it('says that it comes from another bean, where nobody has ground this one yet', async () => {
    await show(OF_OTHER);
    expect(page.find('app-earlier-grinds').innerText).toContain(
      'von anderer Bohne',
    );
  });

  it('tells what was typed, taken and stepped', () => {
    tapField(field(), 0);
    typeKeys('22');
    field().blur();
    key('Mahlgrad 14').click();
    key('Feiner').click();
    key('Gröber').click();
    key('zuletzt').click();
    expect(page.host.told).toEqual([
      { do: 'enter', field: 'grind_size', text: '22' },
      { do: 'take', field: 'grind_size', from: 'last', text: '14' },
      { do: 'step', by: -1 },
      { do: 'step', by: 1 },
      { do: 'open', sheet: 'grindHistory' },
    ]);
  });

  it('keeps the unit that somebody has written with a number that is typed over it', async () => {
    await show(OWN_UNIT);
    for (const [typed, told] of [
      ['22', '22 Klicks'],
      ['etwas unter 20', 'etwas unter 20'],
    ]) {
      tapField(field(), 0);
      typeKeys(typed);
      field().blur();
      expect(page.host.told.pop()).toEqual({
        do: 'enter',
        field: 'grind_size',
        text: told,
      });
    }
  });

  it('rolls its digits with a step, and with one of the earlier ones', async () => {
    const step = () =>
      getComputedStyle(page.find('app-digit-roll')).getPropertyValue('--by');
    await show({ ...NUMBER, size: { ...NUMBER.size, text: '15', number: 15 } });
    expect(page.all('app-digit-roll.rolling').length).toBe(1);
    expect(step()).toBe('1');
  });

  describe('keeps the focus in the row', () => {
    it('on the key that was tapped, which then stands for another number', async () => {
      const second = key('Mahlgrad 16');
      second.focus();
      await show({
        ...NUMBER,
        size: { ...NUMBER.size, text: '16', number: 16 },
        last: [NONE.last[0], NONE.last[1]],
      });
      expect(document.activeElement).toBe(second);
      expect(nameOf(second)).toBe('Mahlgrad 14 übernehmen');
    });

    it('on a step, and never on the number, where that key goes', async () => {
      await show(NONE);
      key('Mahlgrad 16').focus();
      await show({ ...NUMBER, last: [] });
      expect(nameOf(document.activeElement)).toBe('Feiner, auf 14');
    });

    it('on the grinder where there is no step', async () => {
      await show(NONE);
      key('Mahlgrad 16').focus();
      await show({ ...NONE, size: TURNS.size, last: [] });
      expect(nameOf(document.activeElement)).toBe('Mühle: Niche Zero');
    });

    it('and takes none that was somewhere else', async () => {
      await show(NONE);
      await show(NUMBER);
      expect(document.activeElement).toBe(document.body);
    });
  });

  describe('on any phone', () => {
    /** Texts and circles, none of which may lie on another one. */
    const drawn = () =>
      page
        .all('.typed, .name label, .text, .hint, app-chosen-name, .ring')
        .filter(isSeen)
        .map((part) => ({
          part: part.className || part.localName,
          ...page.place(part),
        }))
        .filter(({ from, to }) => to > from);

    /** Lines of text are higher than their letters, so these may touch. */
    const overlaps = () => {
      const parts = drawn();
      return parts.flatMap((one, at) =>
        parts
          .slice(at + 1)
          .filter(
            (other) =>
              Math.min(one.to, other.to) - Math.max(one.from, other.from) >
                0.5 &&
              Math.min(one.bottom, other.bottom) -
                Math.max(one.top, other.top) >
                4,
          )
          .map((other) => `${one.part} on ${other.part}`),
      );
    };

    const longest: GrindView = {
      ...CLICKS,
      size: { ...CLICKS.size, text: '112,5', number: 112.5 },
      mill: { ...COMANDANTE, name: 'Mahlkönig EK43 S', detail: 'Turkish' },
    };
    /** With burrs that find no room beside the number, whose name does then. */
    const besideNumber: Record<string, GrindView> = {
      ofOther: { ...OF_OTHER, mill: longest.mill },
      ofNone: { ...NONE, mill: longest.mill },
      foreign: { ...FOREIGN, mill: longest.mill },
    };
    const SIZES = [
      [PHONE, 100],
      [PHONE, 106],
      [343, 100],
      [328, 100],
      [296, 100],
      [296, 106],
      [366, 130],
      [366, 150],
      [366, 200],
      [296, 130],
      [296, 200],
    ] as const;

    for (const [width, textSize] of SIZES) {
      it(`has room for each kind on ${width} with a text of ${textSize} %`, async () => {
        await resize(width, textSize);
        for (const language of ['de', 'en'] as const) {
          await page.speak(language);
          for (const [kind, grind] of Object.entries({
            ...KINDS,
            OF_OTHER,
            longest,
            ...besideNumber,
          })) {
            await show(grind);
            const context = `${kind}, ${language}`;
            const parts = drawn();
            const digits = parseFloat(getComputedStyle(field()).fontSize);
            for (const { part, from, to } of parts) {
              expect(from)
                .withContext(`${context}: ${part}`)
                .toBeGreaterThanOrEqual(-SET_OUT * digits - 0.1);
              expect(to)
                .withContext(`${context}: ${part}`)
                .toBeLessThanOrEqual(width + 0.5);
            }
            expect(overlaps()).withContext(context).toEqual([]);
          }
        }
      });
    }

    it('has two of the earlier ones on a phone of 360 as well', async () => {
      await resize(328);
      for (const grind of [NUMBER, CLICKS, MICRONS]) {
        await show(grind);
        const seen = page.all('.earlier').filter(isSeen).map(nameOf);
        expect(seen.length).withContext(grind.size.text).toBe(2);
      }
    });

    it('has two of them also with burrs on a line below, where the name of the number gives way', async () => {
      const seen = () => page.all('.earlier').filter(isSeen).map(nameOf);
      for (const [language, width] of [
        ['en', PHONE],
        ['de', 328],
        ['de', 296],
      ] as const) {
        await page.speak(language);
        await resize(width);
        for (const [text, ...last] of [
          ['14,5', '14', '16'],
          ['14', '14,5', '16'],
        ]) {
          await show(onBurrs(text, ...last));
          const context = `${language}, ${width}: ${text}`;
          expect(page.all('.below').length).withContext(context).toBe(1);
          // Beside the keys of a phone of 320 a longer one takes the room of the second.
          const count = width === 296 && text === '14' ? 1 : 2;
          expect(seen().length).withContext(context).toBe(count);
          expect(isSeen(page.find('.name')))
            .withContext(context)
            .toBeFalse();
          expect(field().ariaLabel).toContain(
            language === 'de' ? 'Mahl' : 'Gr',
          );
        }
      }

      // It stays where nothing else needs the room, and so does a unit.
      await show({ ...onBurrs('14,5'), last: [] });
      expect(isSeen(page.find('.name'))).toBeTrue();
      await show(CLICKS);
      expect(page.all('.below').length).toBe(1);
      expect(isSeen(page.find('.name'))).toBeTrue();
    });

    it('is touched down to the lower edge of what was used before, not on the grinder there', async () => {
      for (const [width, lacking] of [
        [PHONE, 0],
        [328, 0],
        // The grinder needs 24 as well, and the row is no higher there.
        [296, 7],
      ]) {
        await resize(width);
        for (const grind of [NUMBER, CLICKS, onBurrs('14,5', '14', '16')]) {
          await show(grind);
          const before = keys().filter((one) => one.matches('.word, .earlier'));
          for (const one of before) {
            const { from, to, bottom } = page.place(one);
            const edge = bottom - lacking - 1;
            expect(one.contains(page.at((from + to) / 2, edge)))
              .withContext(`${nameOf(one)}, ${width}`)
              .toBeTrue();
          }
        }
      }
    });

    it('is touched on 24 by 24 and more in each of its keys', async () => {
      for (const [width, textSize] of [
        [PHONE, 100],
        [296, 100],
        [296, 200],
      ] as const) {
        await resize(width, textSize);
        for (const grind of [NUMBER, CLICKS, NONE]) {
          await show(grind);
          for (const one of keys()) {
            const { from, to, top, bottom } = page.place(one);
            let hit = 0;
            for (let y = top - 10; y < bottom + 10; y++) {
              hit += one.contains(page.at((from + to) / 2, y)) ? 1 : 0;
            }
            const context = `${nameOf(one)}, ${width}, ${textSize} %`;
            expect(hit).withContext(context).toBeGreaterThanOrEqual(24);
            expect(to - from)
              .withContext(context)
              .toBeGreaterThanOrEqual(24);
          }
        }
      }
    });

    it('gives a sentence that is typed all the room up to its keys, and none to what was there', async () => {
      for (const [width, textSize] of [
        [PHONE, 100],
        [328, 100],
        [296, 100],
        [296, 200],
      ] as const) {
        await resize(width, textSize);
        for (const [kind, grind] of Object.entries({
          NUMBER,
          CLICKS,
          FOREIGN,
          longest,
        })) {
          await show(grind);
          const steps = () =>
            page.all('app-step-buttons').map((keys) => page.place(keys));
          const isBelow = () => page.all('.below').length > 0;
          const stepsBefore = steps();
          const wasBelow = isBelow();
          tapField(field(), 0);
          typeKeys('zwischen 3 und 4, eher Richtung 3');
          await page.drawn();

          const context = `${kind}, ${width}, ${textSize} %`;
          expect(overlaps()).withContext(context).toEqual([]);
          expect(steps()).withContext(context).toEqual(stepsBefore);
          // The grinder does not go down for it.
          expect(isBelow() && !wasBelow)
            .withContext(context)
            .toBeFalse();
          field().blur();
        }
      }
    });

    it('goes below a number that gets longer while it is typed', async () => {
      await show({ ...NUMBER, mill: { ...COMANDANTE, detail: undefined } });
      const grinder = () => page.place('app-chosen-name').from;
      expect(grinder()).toBeGreaterThan(0);

      tapField(field(), 0);
      typeKeys('123456');
      await page.drawn();
      expect(grinder()).toBe(0);
    });
  });

  it('is one below the other at large text: grinder, number with its steps, earlier ones', async () => {
    await resize(296, 200);
    const [grinder, number, earlier] = [
      'app-chosen-name',
      '.typed',
      'app-earlier-grinds',
    ].map((part) => page.place(part));
    expect(number.top).toBeGreaterThanOrEqual(grinder.bottom);
    expect(earlier.top).toBeGreaterThan(number.bottom);
    expect(page.place('.ring').top).toBeGreaterThan(grinder.bottom);
    expect(page.place('app-step-buttons').to).toBe(296);
  });

  it('turns round from right to left, its number is read as ever', async () => {
    page.host.dir.set('rtl');
    await page.drawn();
    expect(page.place('.typed').from).toBe(0);
    expect(page.place('app-step-buttons').to).toBe(PHONE);
    expect(page.place('app-chosen-name').from).toBeGreaterThan(
      page.place('.typed').to,
    );
    expect(getComputedStyle(page.find('.number')).direction).toBe('ltr');
  });
});
