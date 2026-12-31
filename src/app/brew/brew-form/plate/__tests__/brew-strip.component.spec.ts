import { Component, signal, ViewEncapsulation } from '@angular/core';

import { ThumbnailService } from '../../../../../services/thumbnail/thumbnail.service';
import { UIFileHelper } from '../../../../../services/uiFileHelper';
import { accessibleName } from '../../../../../test-utils/accessible-name';
import { DrawnPart } from '../../../../../test-utils/drawn-part';
import type { Told } from '../../told';
import { BrewStripComponent } from '../brew-strip.component';
import type { ChosenView } from '../chosen-view';
import type { StripBean } from '../strip-rules';
import {
  COMANDANTE,
  DATERRA,
  GESHA,
  KIAMBU,
  NICHE,
  SANREMO,
  SWITCH,
  V60,
} from './example-strip';

/** What a phone of 390 leaves between its edges. */
const PHONE = 358;

@Component({
  imports: [BrewStripComponent],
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
    <app-brew-strip
      [beans]="beans()"
      [method]="method()"
      [mill]="mill()"
      [namesMill]="namesMill()"
      [locked]="locked()"
      (told)="told.push($event)"
    />
  </div>`,
})
class HostComponent {
  public readonly width = signal(PHONE);
  public readonly dir = signal<'ltr' | 'rtl'>('ltr');
  public readonly beans = signal<readonly StripBean[]>([DATERRA]);
  public readonly method = signal<ChosenView>(SANREMO);
  public readonly mill = signal<ChosenView | undefined>(NICHE);
  public readonly namesMill = signal(false);
  public readonly locked = signal(false);
  public readonly told: Told[] = [];
}

describe('BrewStripComponent', () => {
  let page: DrawnPart<HostComponent>;

  beforeEach(async () => {
    page = new DrawnPart();
    await page.open(HostComponent, [
      { provide: ThumbnailService, useValue: { getThumbnailSrc: noPicture } },
      { provide: UIFileHelper, useValue: { getInternalFileSrc: noPicture } },
    ]);
  });
  afterEach(() => page.close());

  const noPicture = () => Promise.resolve(undefined);
  const pictures = () => page.all<HTMLButtonElement>('.pictures button');
  const choices = () => page.all<HTMLButtonElement>('.choice');
  const said = () => choices().map(accessibleName);
  const widthOf = (part: Element) => {
    const { from, to } = page.place(part);
    return to - from;
  };
  const isSeen = (part: Element) =>
    getComputedStyle(part).visibility === 'visible' &&
    part.getClientRects().length > 0;
  /** What can be seen of the line below the bean. */
  const stock = () =>
    page
      .all('.stock .part > bdi')
      .filter((part) => part.getBoundingClientRect().width > 1)
      .map(({ textContent }) => textContent.trim());
  const fits = () =>
    page
      .all('.choice *:not(.visually-hidden)')
      .map((part) => page.place(part))
      .filter(({ from, to }) => to > from)
      .every(({ from, to }) => from >= -0.5 && to <= page.host.width() + 0.5);

  describe('its pictures', () => {
    it('show bean, method and grinder as one strip, an eighth, more and less of it', () => {
      const strip = page.place('.pictures');
      const places = pictures().map((picture) => page.place(picture));

      expect(strip.bottom - strip.top).toBe(79);
      expect(strip.to - strip.from).toBeCloseTo(0.56 * PHONE + 2, 0);
      expect(places.map(({ from, to }) => Math.round(to - from))).toEqual([
        44, 96, 60,
      ]);
      for (const { top, bottom } of places) {
        expect([top, bottom]).toEqual([strip.top, strip.bottom]);
      }
      expect(places[1].from - places[0].to).toBe(1);
      expect(places[2].to).toBe(strip.to);
      expect(getComputedStyle(page.find('.pictures')).borderRadius).toBe(
        '12px',
      );
    });

    it('are the photo of the bean or its roast, and the drawings of the others', async () => {
      const thumbs = () =>
        page
          .all('app-thumb')
          .map((thumb) => [
            thumb.getAttribute('data-roast') ?? '',
            thumb.querySelector('ion-icon').name,
            thumb.querySelector('async-image') !== null,
          ]);
      expect(thumbs()).toEqual([
        ['4', 'beanconqueror-nodo-coffee-bean', false],
        ['', 'beanconqueror-preparation-sanremo-you', false],
        ['', 'beanconqueror-mill-electric', false],
      ]);

      page.host.beans.set([KIAMBU]);
      await page.drawn();
      expect(thumbs()[0]).toEqual(['', 'beanconqueror-nodo-coffee-bean', true]);
    });

    it('open the choosers with a tap, and leave the rest to the names', () => {
      for (const picture of pictures()) {
        expect(picture.tabIndex).toBe(-1);
        expect(widthOf(picture)).toBeGreaterThanOrEqual(44);
        // A screen reader knows nothing of it, so it takes no focus with the tap.
        const press = new MouseEvent('mousedown', {
          bubbles: true,
          cancelable: true,
        });
        picture.dispatchEvent(press);
        expect(press.defaultPrevented).toBeTrue();
        picture.click();
      }
      expect(page.find('.pictures').ariaHidden).toBe('true');
      expect(page.host.told).toEqual([
        { do: 'open', sheet: 'bean', bean: 0 },
        { do: 'open', sheet: 'method' },
        { do: 'open', sheet: 'mill' },
      ]);
    });

    it('share the place of the bean between several, each its own key', async () => {
      page.host.beans.set([DATERRA, KIAMBU]);
      await page.drawn();
      const [first, second] = pictures().map((picture) => page.place(picture));

      expect(pictures().length).toBe(4);
      expect(first.from).toBe(second.from);
      expect(second.top - first.bottom).toBe(1);
      expect(first.bottom - first.top).toBeCloseTo(
        second.bottom - second.top,
        0,
      );
      pictures()[1].click();
      expect(page.host.told).toEqual([{ do: 'open', sheet: 'bean', bean: 1 }]);
    });

    it('have no place for a grinder that the brew does not ask for', async () => {
      page.host.mill.set(undefined);
      await page.drawn();
      expect(pictures().length).toBe(2);
      expect(page.place('.pictures').to).toBe(page.place(pictures()[1]).to);
    });
  });

  describe('its names', () => {
    it('stand beside the pictures: the bean on top, the method at the bottom', () => {
      const [bean, method] = page.all('.thing').map((name) => page.place(name));
      const strip = page.place('.pictures');

      expect(said()).toEqual([
        'Bohne: Daterra Sweet Collection noch 620 g , 12 Tage alt',
        'Zubereitung: Sanremo YOU',
      ]);
      expect(bean.from - strip.to).toBeCloseTo(12, 0);
      expect(bean.top).toBe(strip.top);
      expect(method.from).toBe(bean.from);
      expect(method.bottom).toBeCloseTo(strip.bottom + 2, 0);
      expect(fits()).toBeTrue();
    });

    it('open the choosers as well, which a screen reader is told', () => {
      for (const choice of choices()) {
        expect(choice.getAttribute('aria-haspopup')).toBe('dialog');
        choice.click();
      }
      expect(page.host.told).toEqual([
        { do: 'open', sheet: 'bean', bean: 0 },
        { do: 'open', sheet: 'method' },
      ]);
    });

    it('are each 24 high to a tap, also where a bean leaves them no room', async () => {
      page.host.beans.set([{ ...DATERRA, name: 'Yirgacheffe Aricha Natural' }]);
      for (const [width, namesMill] of [
        [296, false],
        [296, true],
        [343, true],
        [PHONE, false],
        [PHONE, true],
      ] as const) {
        page.host.namesMill.set(namesMill);
        await page.resize(width);
        const places = choices().map((choice) => page.place(choice));
        places.forEach(({ top, bottom }, at) => {
          // Of two that overlap the later one is hit.
          const end = Math.min(bottom, places[at + 1]?.top ?? bottom);
          expect(end - top)
            .withContext(`${width}, ${at}`)
            .toBeGreaterThanOrEqual(24);
        });
      }
    });

    it('have an arrow that stays at the last word, however they break or end', async () => {
      // A phone sets a blank behind each word that it suggests.
      for (const name of [SWITCH.name, `${SWITCH.name} `]) {
        page.host.method.set({ ...SWITCH, name });
        for (let width = 296; width <= PHONE; width += 4) {
          await page.resize(width);
          const arrows = page.all('.choice .last + ion-icon');
          expect(arrows.length).toBe(2);
          for (const arrow of arrows) {
            const text =
              arrow.previousElementSibling.querySelector('bdi').firstChild;
            const end = text.nodeValue.trimEnd().length;
            const last = document.createRange();
            last.setStart(text, end - 1);
            last.setEnd(text, end);
            const letter = last.getBoundingClientRect();
            const { left, top } = arrow.getBoundingClientRect();
            const context = `"${name}" at ${width}`;
            expect(left - letter.right)
              .withContext(context)
              .toBeCloseTo(2, 0);
            expect(Math.abs(top - letter.top))
              .withContext(context)
              .toBeLessThan(4);
          }
        }
      }
    });

    it('name the grinder, too, where its grind size does not', async () => {
      page.host.method.set(V60);
      page.host.mill.set(COMANDANTE);
      page.host.namesMill.set(true);
      await page.drawn();

      expect(said().slice(1)).toEqual([
        'Zubereitung: V60',
        'Mühle: Comandante C40 , Red Clix',
      ]);
      choices()[2].click();
      expect(page.host.told).toEqual([{ do: 'open', sheet: 'mill' }]);

      page.host.mill.set(undefined);
      await page.drawn();
      expect(choices().length).toBe(2);
    });

    it('are both names and both doses of two beans', async () => {
      const g = (text: string) => ({ text, unit: 'g' });
      page.host.beans.set([
        { ...DATERRA, dose: g('9') },
        { ...KIAMBU, dose: g('8,5') },
      ]);
      await page.drawn();
      expect(said()[0]).toBe(
        'Bohnen: Daterra Sweet Collection + Kiambu AA 9 g + 8,5 g',
      );
    });

    it('say with each of three beans, and count what has no room', async () => {
      page.host.beans.set([DATERRA, KIAMBU, { ...KIAMBU, name: 'Sidamo' }]);
      await page.drawn();
      expect(said()[0]).toBe(
        'Bohnen: Daterra Sweet Collection + Kiambu AA + Sidamo',
      );
      expect(page.find('.choice.bean [aria-hidden] .last').textContent).toBe(
        'Daterra Sweet Collection + 2 weitere',
      );
    });

    it('take the room of the pictures where they are long, and break only between words', async () => {
      const usual = widthOf(page.find('.pictures'));
      page.host.beans.set([GESHA]);
      page.host.method.set(SWITCH);
      page.host.mill.set({ ...NICHE, name: 'Mahlwerk Büro' });
      page.host.namesMill.set(true);
      await page.drawn();

      expect(widthOf(page.find('.pictures'))).toBeLessThan(usual - 25);
      for (const width of [PHONE, 343, 328, 320, 296]) {
        await page.resize(width);
        expect(fits()).withContext(`${width}`).toBeTrue();
        // The pictures are as high as the names beside them.
        const last = page.place(page.all('.thing').at(-1));
        expect(Math.abs(page.place('.pictures').bottom - last.bottom))
          .withContext(`${width}`)
          .toBeLessThanOrEqual(2);
      }
    });
  });

  describe('what is left of the bean', () => {
    it('is short on a phone and whole on a wide screen, and always said whole', async () => {
      expect(stock()).toEqual(['620\u00a0g', '12 Tage alt']);
      await page.resize(552);
      expect(stock()).toEqual(['noch 620\u00a0g', '12 Tage alt']);
    });

    it('is red with a word where the bag is nearly empty, as in the lists', async () => {
      page.host.beans.set([{ ...KIAMBU, isLow: true }]);
      await page.drawn();
      expect(stock()).toEqual(['178\u00a0g', 'fast leer']);
      expect(getComputedStyle(page.find('.low')).color).toBe(
        'rgb(255, 122, 136)',
      );
    });

    it('is a warning with its sign where the dose is larger', async () => {
      page.host.beans.set([GESHA]);
      await page.drawn();
      expect(stock()).toEqual(['nur noch 14\u00a0g']);
      expect(getComputedStyle(page.find('.warn')).color).toBe(
        'rgb(242, 184, 102)',
      );
      expect(page.find<HTMLIonIconElement>('.warn ion-icon').name).toBe(
        'warning-outline',
      );
    });
  });

  describe('from the tap on "Start" until the shot is over', () => {
    it('is locked and says why, and nothing moves', async () => {
      const before = choices().map((choice) => page.place(choice));
      page.host.locked.set(true);
      await page.drawn();

      for (const key of [...pictures(), ...choices()]) {
        key.click();
      }
      expect(page.host.told).toEqual([]);
      expect(before.length).toBe(2);
      expect(choices().map((choice) => page.place(choice))).toEqual(before);
      for (const choice of choices()) {
        expect(choice.ariaDisabled).toBe('true');
        expect(choice.getAttribute('aria-haspopup')).toBeNull();
        expect(isSeen(choice.querySelector('.thing ion-icon'))).toBeFalse();
        const why = document.getElementById(
          choice.getAttribute('aria-describedby'),
        );
        expect(why.textContent.trim()).toBe('während der Brühung gesperrt');
      }
    });
  });

  it('leaves its notes to the names that they belong to, and has none where nothing is locked or new', async () => {
    page.host.namesMill.set(true);
    for (const [locked, fresh] of [
      [false, false],
      [true, false],
      [false, true],
    ] as const) {
      page.host.locked.set(locked);
      page.host.mill.set({ ...COMANDANTE, fresh });
      await page.drawn();
      const strip = page.find('.strip');
      expect(strip.innerText).toContain('Comandante C40');
      expect(strip.innerText).not.toMatch(/gesperrt|neu nach dem Wechsel/);
      expect(/gesperrt|neu nach dem Wechsel/.test(strip.textContent)).toBe(
        locked || fresh,
      );
    }
  });

  it('underlines what the last choice has brought along, also in words', async () => {
    page.host.mill.set({ ...COMANDANTE, fresh: true });
    page.host.namesMill.set(true);
    await page.drawn();
    const [, method, mill] = choices();

    expect(method.getAttribute('aria-describedby')).toBeNull();
    expect(
      document.getElementById(mill.getAttribute('aria-describedby'))
        .textContent,
    ).toContain('neu nach dem Wechsel');
    const line = getComputedStyle(page.find('.mill .fresh'), '::after');
    expect(line.height).toBe('2px');
    expect(line.backgroundColor).toBe('rgb(217, 180, 138)');
  });

  it('is names alone at large text, one below the other, each to be touched', async () => {
    page.host.namesMill.set(true);
    for (const [width, textSize] of [
      [366, 150],
      [366, 200],
      [296, 130],
      [296, 200],
    ] as const) {
      const context = `${width}, ${textSize} %`;
      await page.resize(width, textSize);
      expect(isSeen(page.find('.pictures')))
        .withContext(context)
        .toBeFalse();
      const places = choices().map((choice) => page.place(choice));
      for (const { from, to, top, bottom } of places) {
        expect(from).withContext(context).toBe(0);
        expect(to).withContext(context).toBe(width);
        expect(bottom - top)
          .withContext(context)
          .toBeGreaterThan(39);
      }
      expect(places[1].top)
        .withContext(context)
        .toBeGreaterThanOrEqual(places[0].bottom);
      expect(fits()).withContext(context).toBeTrue();
    }
  });

  it('is turned round from right to left', async () => {
    page.host.dir.set('rtl');
    await page.drawn();
    const [bean, method, mill] = pictures().map((picture) =>
      page.place(picture),
    );
    expect(bean.from).toBe(0);
    expect(method.from).toBeLessThan(mill.from);
    expect(page.place(choices()[0]).from).toBeGreaterThan(mill.to);
    expect(
      page.find<HTMLIonIconElement>('.choice .thing ion-icon').flipRtl,
    ).toBeTrue();

    // A number that leads a text in Latin letters stays before it.
    const letter = (at: number) => {
      const range = document.createRange();
      range.setStart(page.find('.short').firstChild, at);
      range.setEnd(page.find('.short').firstChild, at + 1);
      return range.getBoundingClientRect();
    };
    expect(letter(4).left).toBeGreaterThan(letter(0).left);
  });
});
