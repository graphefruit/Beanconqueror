import { TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import {
  cuppingScoreText,
  groupedFlavors,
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
      CUPPING: {
        SCORE_SHOWN: '{{score}} von 110',
        GENERAL: '{{name}} (allgemein)',
        SCORE_PART: '{{score}} von 110 · {{count}} von 10 Merkmalen',
      },
    });
    translate.use('de');
  });

  it('gives no score while nothing of the sheet is filled in', () => {
    expect(cuppingScoreText(undefined, translate, 'de')).toBeUndefined();
  });

  it('says how many features are set while not all are', () => {
    expect(cuppingScoreText({ body: 7, flavor: 8.5 }, translate, 'de')).toBe(
      '15,5 von 110 · 2 von 10 Merkmalen',
    );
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
    expect(cuppingScoreText(full as never, translate, 'de')).toBe(
      '80,0 von 110',
    );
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
