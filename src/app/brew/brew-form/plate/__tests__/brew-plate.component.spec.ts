import { Component, signal, viewChild, ViewEncapsulation } from '@angular/core';

import { ThumbnailService } from '../../../../../services/thumbnail/thumbnail.service';
import { UIFileHelper } from '../../../../../services/uiFileHelper';
import { accessibleName } from '../../../../../test-utils/accessible-name';
import { DrawnPart } from '../../../../../test-utils/drawn-part';
import {
  NICHE,
  ONE_BEAN,
  SANREMO,
  TWO_BEANS,
} from '../../head/__tests__/example-choices';
import type { Told } from '../../told';
import { BrewPlateComponent } from '../brew-plate.component';
import type { GrindView } from '../grind-view';
import type { RecipeView } from '../recipe-view';
import { NUMBER } from './example-grinds';
import {
  DOSE,
  ESPRESSO,
  FILTER,
  FIRST,
  missing,
  WATER,
} from './example-recipes';

@Component({
  imports: [BrewPlateComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    '../../../../../theme/bq-tokens.scss',
    '../../../../../theme/_bq-blocks.scss',
    '../../../../../test-utils/drawn-part.scss',
  ],
  template: `<div class="page" [style.width.px]="width()" [dir]="dir()">
    <app-brew-plate
      [choices]="choices()"
      [grind]="grind()"
      [recipe]="recipe()"
      [locked]="locked()"
      (told)="told.push($event)"
    />
  </div>`,
})
class HostComponent {
  public readonly plate = viewChild.required(BrewPlateComponent);
  public readonly width = signal(390);
  public readonly dir = signal<'ltr' | 'rtl'>('ltr');
  public readonly choices = signal(ONE_BEAN);
  public readonly grind = signal<GrindView | undefined>(NUMBER);
  public readonly recipe = signal<RecipeView>(ESPRESSO);
  public readonly locked = signal(false);
  public readonly told: Told[] = [];
}

describe('BrewPlateComponent', () => {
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

  const choices = () => page.all<HTMLButtonElement>('app-brew-choice button');
  const colourOf = (part: string, name: 'backgroundColor' | 'borderBottom') =>
    getComputedStyle(page.find(part))[name];

  it('lies on a ground of its own as dark as the head above it, with the red line at its end', () => {
    expect(page.place('.ground')).toEqual(page.place('app-brew-plate'));
    expect(colourOf('.ground', 'backgroundColor')).toBe('rgb(33, 25, 20)');
    expect(colourOf('.ground', 'borderBottom')).toBe(
      '2px solid rgb(199, 53, 69)',
    );
    expect(colourOf('app-brew-plate', 'backgroundColor')).toBe(
      'rgba(0, 0, 0, 0)',
    );
    expect(page.find('.ground').ariaHidden).toBe('true');
  });

  it('is read from what is brewed over the grind size to the recipe', () => {
    const rows = ['app-brew-choices', 'app-grind-row', 'app-recipe-row'];
    expect(page.all(rows.join()).map((row) => row.localName)).toEqual(rows);
    const [strip, grind, recipe] = rows.map((row) => page.place(row));
    expect(strip.top).toBe(6);
    expect(grind.top).toBeGreaterThanOrEqual(strip.bottom);
    expect(recipe.top).toBeGreaterThan(grind.bottom);
    expect(page.place('.ground').bottom - recipe.bottom).toBe(8);
  });

  it('keeps to the edges and to the column of its page', async () => {
    const edges = async (width: number, textSize = 100) => {
      await page.resize(width, textSize);
      const { from, to } = page.place('app-recipe-row');
      return [from, width - to];
    };
    expect(await edges(390)).toEqual([16, 16]);
    expect(await edges(360)).toEqual([16, 16]);
    expect(await edges(320)).toEqual([12, 12]);
    expect(await edges(390, 130)).toEqual([12, 12]);
    // The column of a brew is 600 wide at 100 %, whatever is beside it.
    expect(await edges(844)).toEqual([122, 122]);
    expect(await edges(844, 130)).toEqual([32, 32]);
  });

  it('sets the recipe apart by a line, unless a box with an edge of its own stands there', async () => {
    const [line, recipe] = ['.bq-on-head > .line', 'app-recipe-row'].map(
      (part) => page.place(part),
    );
    expect(line.bottom - line.top).toBe(1);
    expect(line.top - page.place('app-grind-row').bottom).toBe(5);
    expect(recipe.top - line.bottom).toBe(5);

    page.host.grind.set(undefined);
    await page.drawn();
    // Nothing is left that it could set apart.
    expect(page.find('.bq-on-head > .line').getClientRects().length).toBe(0);

    for (const recipe of [
      { ...ESPRESSO, dose: missing(DOSE) },
      { ...FILTER, target: missing(WATER) },
      FIRST,
    ]) {
      page.host.recipe.set(recipe);
      await page.drawn();
      expect(page.all('.bq-on-head > .line')).toEqual([]);
    }
  });

  it('locks the choices in a shot, while each number can still be typed', async () => {
    page.host.locked.set(true);
    await page.drawn();

    for (const choice of choices()) {
      expect(choice.ariaDisabled).toBe('true');
    }
    const weight = page.find<HTMLInputElement>('app-cell input');
    expect(weight.readOnly).toBeFalse();
    weight.focus();
    weight.value = '17';
    weight.dispatchEvent(new Event('input'));
    weight.blur();
    expect(page.host.told).toEqual([
      { do: 'enter', field: 'grind_weight', text: '17' },
    ]);
  });

  it('tells what was wanted, and fills its bar with what the scale reads', async () => {
    choices()[1].click();
    expect(page.host.told).toEqual([{ do: 'open', sheet: 'method' }]);

    page.host.plate().fill(0.5);
    expect(page.find('app-rest-bar').style.getPropertyValue('--bq-rest')).toBe(
      '0.5',
    );
    page.host.recipe.set(FIRST);
    await page.drawn();
    expect(() => page.host.plate().fill(0.6)).not.toThrow();
  });

  it('has room for long names and two beans on any phone, and with large text', async () => {
    page.host.choices.set(TWO_BEANS);
    page.host.recipe.set(FILTER);
    page.host.grind.set(undefined);
    for (const [width, textSize] of [
      [390, 100],
      [360, 130],
      [320, 100],
      [320, 200],
    ] as const) {
      await page.resize(width, textSize);
      const outside = page
        .all('.rows, .line, app-recipe-row *:not(.visually-hidden, input)')
        .map((part) => page.place(part))
        .filter(
          ({ from, to }) => to > from && (from < 11.5 || to > width - 11.5),
        );
      expect(outside).withContext(`${width}, ${textSize} %`).toEqual([]);
    }
  });
});
