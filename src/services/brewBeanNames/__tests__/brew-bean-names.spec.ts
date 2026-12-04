import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { TranslateModule, TranslateService } from '@ngx-translate/core';

import { Bean } from '../../../classes/bean/bean';
import { Brew } from '../../../classes/brew/brew';
import { UISettingsStorage } from '../../uiSettingsStorage';
import { BrewBeanNames } from '../brew-bean-names';

describe('BrewBeanNames', () => {
  let beans: Record<string, Bean>;
  let names: BrewBeanNames;

  function bean(uuid: string, name: string, roastingDate = ''): Bean {
    const stored = new Bean();
    stored.config.uuid = uuid;
    stored.name = name;
    stored.roastingDate = roastingDate;
    return stored;
  }

  /** A brew of `uuids`, 9 g each, reading its beans from `beans`. */
  function brew(...uuids: string[]): Brew {
    const made = new Brew();
    made.bean = uuids[0];
    made.grind_weight = 9 * uuids.length;
    if (uuids.length > 1) {
      made.bean_parts = uuids.map((uuid) => ({ bean: uuid, grind_weight: 9 }));
    }
    spyOn(made, 'storedBean').and.callFake((uuid) => beans[uuid]);
    spyOn(made, 'getBean').and.callFake(() => beans[made.bean] ?? new Bean());
    return made;
  }

  beforeEach(() => {
    beans = {
      A: bean('A', 'Ethiopia', '2026-11-01T10:00:00.000Z'),
      B: bean('B', 'Ethiopia', '2026-11-20T10:00:00.000Z'),
      C: bean('C', 'Kenya'),
      D: bean('D', 'Kenya'),
    };
    beans.A.roaster = 'Roastery';
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        provideZonelessChangeDetection(),
        {
          provide: UISettingsStorage,
          useValue: { getSettings: () => ({ date_format: 'DD.MM.YYYY' }) },
        },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', {
      BREW_BEAN_PART_NONE: 'Bean not available',
      BREW_BEAN_PART_NUMBER: 'Bean {{number}}',
      BREW_BEANS_AND_MORE: '{{bean}} + {{count}} more',
    });
    translate.use('en');
    names = TestBed.inject(BrewBeanNames);
  });

  it('reads a single bean as the brew does', () => {
    const view = names.view(brew('A'));

    expect(view.name).toBe('Ethiopia');
    expect(view.roaster).toBe('Roastery');
    expect(view.shares).toEqual([]);
  });

  it('names the beans in the date format of the settings, with grams', () => {
    const view = names.view(brew('A', 'B'));

    expect(view.name).toBe('Ethiopia (01.11.2026) + Ethiopia (20.11.2026)');
    expect(view.sharesText).toBe(
      'Ethiopia (01.11.2026) 9 g, Ethiopia (20.11.2026) 9 g',
    );
  });

  it('translates an empty place, the position and more beans', () => {
    const view = names.view(brew('C', 'X', 'A'));

    expect(view.name).toBe('Kenya + 2 more');
    expect(view.fullName).toBe('Kenya + Bean not available + Ethiopia');
    expect(names.view(brew('C', 'D')).name).toBe(
      'Kenya (Bean 1) + Kenya (Bean 2)',
    );
  });

  it('formats grams as the brew card does', () => {
    expect(names.grams(9.125)).toBe('9.13 g');
    expect(names.grams(18)).toBe('18 g');
  });

  it('writes grams with the decimal sign of the app language', () => {
    TestBed.inject(TranslateService).use('de');

    expect(names.grams(9.5)).toBe('9,5 g');
  });
});
