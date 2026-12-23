import { TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { ICupping } from '../../../interfaces/cupping/iCupping';
import {
  cuppingBig,
  cuppingCell,
  groupedFlavors,
  lastWordApart,
  shownFlavors,
} from '../cupping-texts';

describe('cupping texts', () => {
  let translate: TranslateService;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', {
      CUPPING_1: 'Fruchtnoten',
      CUPPING_4: 'Limette',
      CUPPING_53: 'Süß',
      CUPPING_54: 'Brauner Zucker',
      CUSTOM_FLAVORS_AROMAS: 'Individuelle Aromen',
      POPOVER_BREWS_OPTION_CUPPING: 'Verkosten',
      CUPPING: {
        SCORE_SHOWN: '{{score}} von 110',
        GENERAL: '{{name}} (allgemein)',
        SCORE_PART: '{{score}} von 110 · {{count}} von 10 Merkmalen',
      },
    });
    translate.use('de');
  });

  /** The cupping as the details show it, without aromas. */
  const cellOf = (cupping: Partial<ICupping> | undefined) =>
    cuppingCell('Verkostung', cupping, undefined, translate, 'de');

  it('gives no score while nothing of the sheet is filled in', () => {
    const cell = cellOf(undefined);

    expect(cell.figure).toBeUndefined();
    expect(cell.shown).toBe('Verkosten');
  });

  it('says how many features are set while not all are, the score apart from the rest', () => {
    const cell = cellOf({ body: 7, flavor: 8.5 });

    expect(cell.figure).toEqual({
      number: '15,5',
      unit: 'von 110 · 2 von 10 Merkmalen',
    });
    expect(cell.shown).toBe('15,5 von 110 · 2 von 10 Merkmalen');
  });

  it('gives the score alone for a full sheet', () => {
    const full = Object.fromEntries(
      [
        'dry_fragrance',
        'wet_aroma',
        'brightness',
        'flavor',
        'body',
        'finish',
        'sweetness',
        'clean_cup',
        'complexity',
        'uniformity',
      ].map((key) => [key, 8]),
    );
    expect(cellOf(full).shown).toBe('80,0 von 110');
  });

  it('names the aromas of the wheel with their colour', () => {
    expect(
      shownFlavors(
        { predefined_flavors: { '4': true }, custom_flavors: [] },
        translate,
      ),
    ).toEqual([{ key: 'p4', label: 'Limette', color: '#A0D165' }]);
  });

  it('groups the aromas by the main groups of the wheel, the own ones last', () => {
    const groups = groupedFlavors(
      {
        predefined_flavors: { '4': true, '1': true },
        custom_flavors: ['Malz'],
      },
      translate,
    );
    expect(groups.map((group) => group.title)).toEqual([
      'Fruchtnoten',
      'Individuelle Aromen',
    ]);
    expect(groups[0].items.map((item) => item.label)).toEqual([
      'Fruchtnoten (allgemein)',
      'Limette',
    ]);
  });
});

describe('cuppingBig', () => {
  it('is big from 200 %, and on 320 from 130 %', () => {
    expect(cuppingBig(2, 1180)).toBeTrue();
    expect(cuppingBig(1.3, 320)).toBeTrue();
    expect(cuppingBig(1.3, 390)).toBeFalse();
    expect(cuppingBig(1, 320)).toBeFalse();
    // 130 % measures a hair below 1.3 in layout units.
    expect(cuppingBig(1.2998, 320)).toBeTrue();
  });
});

describe('lastWordApart', () => {
  it('sets the last word apart, so the (i) after it never stands alone', () => {
    expect(lastWordApart('Dry Fragrance')).toEqual(['Dry ', 'Fragrance']);
    expect(lastWordApart('Body')).toEqual(['', 'Body']);
  });
});
