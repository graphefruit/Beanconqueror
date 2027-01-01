import { Component, signal, ViewEncapsulation } from '@angular/core';

import { ThumbnailService } from '../../../../../services/thumbnail/thumbnail.service';
import { UIFileHelper } from '../../../../../services/uiFileHelper';
import { accessibleName } from '../../../../../test-utils/accessible-name';
import { DrawnPart } from '../../../../../test-utils/drawn-part';
import type { Told } from '../../told';
import type { BrewChoices } from '../bean-amounts';
import { BrewChoicesComponent } from '../brew-choices.component';
import {
  BEAN_WEIGHT,
  DOSE,
  KIAMBU,
  NICHE,
  ONE_BEAN,
  SANREMO,
  TWO_BEANS,
} from './example-choices';

@Component({
  imports: [BrewChoicesComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    '../../../../../theme/bq-tokens.scss',
    '../../../../../theme/_bq-blocks.scss',
    '../../../../../test-utils/drawn-part.scss',
  ],
  template: `<div class="page" [style.width.px]="width()" [dir]="dir()">
    <app-brew-choices
      [choices]="choices()"
      [locked]="locked()"
      (told)="told.push($event)"
    />
  </div>`,
})
class HostComponent {
  public readonly width = signal(358);
  public readonly dir = signal<'ltr' | 'rtl'>('ltr');
  public readonly choices = signal<BrewChoices>(ONE_BEAN);
  public readonly locked = signal(false);
  public readonly told: Told[] = [];
}

describe('BrewChoicesComponent', () => {
  let page: DrawnPart<HostComponent>;

  beforeEach(async () => {
    page = new DrawnPart();
    const noPicture = () => Promise.resolve(undefined);
    await page.open(HostComponent, [
      { provide: ThumbnailService, useValue: { getThumbnailSrc: noPicture } },
      { provide: UIFileHelper, useValue: { getInternalFileSrc: noPicture } },
    ]);
  });
  afterEach(() => page.close());

  const rows = () => page.all<HTMLButtonElement>('app-brew-choice button');
  const show = async (choices: BrewChoices) => {
    page.host.choices.set(choices);
    await page.drawn();
  };

  it('leaves the first bean and its dose where they are as a second one comes', async () => {
    const places = () => [page.place('button.bean'), page.place('app-cell')];
    for (const width of [358, 288]) {
      await page.resize(width, 100);
      await show(ONE_BEAN);
      const before = places();
      expect(before[0].bottom - before[0].top).toBeGreaterThanOrEqual(54);

      await show(TWO_BEANS);

      expect(rows().length).toBe(4);
      expect(places()).withContext(`${width}`).toEqual(before);
    }
  });

  it('says what each is, its name and how it stands, and opens its chooser', async () => {
    await show(TWO_BEANS);
    const [, second, method, mill] = rows();
    expect(accessibleName(second)).toContain('Bohne 2 von 2 Guji');
    expect(accessibleName(method)).toContain('Zubereitung Sanremo YOU');
    expect(method.getAttribute('aria-haspopup')).toBe('dialog');

    [second, method, mill].forEach((row) => row.click());

    expect(page.host.told).toEqual([
      { do: 'open', sheet: 'bean', bean: 1 },
      { do: 'open', sheet: 'method' },
      { do: 'open', sheet: 'mill' },
    ]);
  });

  it('is locked in a brew, keeps the focus then and tells of each tap', async () => {
    page.host.locked.set(true);
    await page.drawn();
    const [bean] = rows();
    bean.click();

    expect(page.host.told).toEqual([{ do: 'locked' }]);
    expect(bean.ariaDisabled).toBe('true');
    expect(bean.getAttribute('aria-haspopup')).toBeNull();
    expect(accessibleName(bean)).toContain('gesperrt');
  });

  it('tells which of several beans a weight is of, and nothing of a single one', async () => {
    const weigh = () => page.all<HTMLElement>('.scale').at(-1).click();
    weigh();
    await show(TWO_BEANS);
    weigh();

    expect(page.host.told).toEqual([
      { do: 'take', field: 'grind_weight', from: 'scale' },
      { do: 'take', field: 'grind_weight', from: 'scale', bean: 1 },
    ]);
  });

  it('has both weights of a bean side by side, below each other at large text', async () => {
    await show({
      ...ONE_BEAN,
      beans: [{ choice: KIAMBU, amounts: [BEAN_WEIGHT, DOSE] }],
      sums: { grinding: '2 g Verlust in der Mühle' },
    });
    const tops = () =>
      page
        .all('app-cell')
        .map((cell) => Math.round(cell.getBoundingClientRect().top));
    expect(new Set(tops()).size).toBe(1);
    expect(page.find('.sums').textContent).toContain('2 g Verlust');
    // It belongs to them, so no line sets it apart.
    expect(page.place('.sums').top).toBeLessThanOrEqual(
      page.place('.bean-row').bottom,
    );

    await page.resize(296, 200);
    expect(new Set(tops()).size).toBe(2);
  });

  it('has nothing wider than its card, whatever the names are and the text', async () => {
    const LONG =
      'Ethiopia Gesha Village Lot 74 Anaerobic Natural Oma Spezial Nr 7';
    await show({
      ...TWO_BEANS,
      beans: TWO_BEANS.beans.map((bean) => ({
        ...bean,
        choice: { ...bean.choice, name: LONG },
        amounts: [BEAN_WEIGHT, DOSE],
      })),
      method: { ...SANREMO, name: LONG },
      mill: { ...NICHE, name: LONG },
    });
    for (const [width, textSize] of [
      [358, 100],
      [296, 100],
      [296, 200],
      [358, 200],
    ]) {
      await page.resize(width, textSize);
      const tooWide = page
        .all('button, .name, .notes, app-cell, .sums')
        .filter((part) => part.scrollWidth > Math.ceil(part.clientWidth) + 1)
        .map(({ className, localName }) => `${localName}.${className}`);
      expect(tooWide).withContext(`${width}, ${textSize} %`).toEqual([]);
      expect(page.find('.rows').scrollWidth).toBe(width);
    }
  });

  it('moves what each is beside how it stands on a narrow phone', async () => {
    const sortOf = (part: string) =>
      getComputedStyle(page.all(part).at(-1)).position;
    expect(sortOf('.sort')).toBe('static');
    await page.resize(296, 100);
    expect(sortOf('.sort')).toBe('absolute');
    expect(getComputedStyle(page.all('.sort-beside').at(-1)).display).toBe(
      'inline',
    );
  });
});
