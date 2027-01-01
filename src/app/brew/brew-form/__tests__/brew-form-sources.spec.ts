import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import type { IBean } from '../../../../interfaces/bean/iBean';
import { BeanSortFilterHelperService } from '../../../../services/beanSortFilterHelper/bean-sort-filter-helper.service';
import { BeanUsageStore } from '../../../../stores/beans/bean-usage.store';
import { BeanStore } from '../../../../stores/beans/bean.store';
import {
  bean,
  BREWS,
  kitchen,
  settings,
} from '../../../../stores/brews/__tests__/kitchen-to-brew-in';
import { firstChoice } from '../../../../stores/brews/brew-choice-rules';
import {
  brewRef,
  prefillIndex,
} from '../../../../stores/brews/brew-prefill-index';
import { BrewPrefillStore } from '../../../../stores/brews/brew-prefill.store';
import { BrewTextsStore } from '../../../../stores/brews/brew-texts.store';
import { BrewUsageStore } from '../../../../stores/brews/brew-usage.store';
import { MillStore } from '../../../../stores/mills/mill.store';
import { PreparationStore } from '../../../../stores/preparations/preparation.store';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { VesselStore } from '../../../../stores/vessels/vessel.store';
import { WaterStore } from '../../../../stores/waters/water.store';
import { BrewFormSources } from '../brew-form-sources';

const WITH_JUG = [
  { ...BREWS[3], vessel: 'jug' },
  { ...BREWS[1], vessel: 'gone' },
];
const JUG = {
  name: 'jug',
  weight: 96.5,
  finished: false,
  config: { uuid: 'jug' },
};

const WATER = { name: 'Volvic', finished: false, config: { uuid: 'volvic' } };

describe('what the rules of a brew ask in its form', () => {
  const inUse = signal({
    ...settings(true),
    bean_sort: { OPEN: { sort_after: 'NAME', sort_order: 'DESCENDING' } },
    bean_rating: 5,
    brew_milliseconds: false,
    brew_milliseconds_leading_digits: 2,
    use_numeric_keyboard_for_grind_size: true,
  });
  let listed: jasmine.Spy;
  let sources: BrewFormSources;

  beforeEach(() => {
    const { methods, mills } = kitchen();
    listed = jasmine
      .createSpy('initializeBeansView')
      .and.callFake((_list: string, beans: IBean[]) => [...beans].reverse());
    const entries = (all: unknown) => ({ entries: signal(all) });
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService({ lang: 'de' }),
        { provide: SettingsStore, useValue: { settings: inUse } },
        {
          provide: BeanStore,
          useValue: entries([bean('peru'), bean('kenya'), bean('brazil')]),
        },
        { provide: PreparationStore, useValue: entries(methods) },
        { provide: MillStore, useValue: entries(mills) },
        { provide: VesselStore, useValue: entries([JUG]) },
        { provide: WaterStore, useValue: entries([WATER]) },
        {
          provide: BeanUsageStore,
          useValue: {
            usage: signal(
              new Map([['kenya', { brews: 10, grams: 180, lastBrewAt: 0 }]]),
            ),
          },
        },
        {
          provide: BrewUsageStore,
          useValue: {
            byPreparation: () => new Map(),
            storedBrewsOf: (key: string, uuid: string) =>
              WITH_JUG.filter((brew) => brew[key] === uuid),
            storedBrew: (uuid: string) =>
              WITH_JUG.find((brew) => brewRef(brew).brew === uuid),
          },
        },
        {
          provide: BrewPrefillStore,
          useValue: { index: signal(prefillIndex(WITH_JUG)) },
        },
        {
          provide: BrewTextsStore,
          useValue: { texts: { pressure_profile: signal(['Turbo', 'Lever']) } },
        },
        {
          provide: BeanSortFilterHelperService,
          useValue: { initializeBeansView: listed },
        },
        BrewFormSources,
      ],
    });
    TestBed.inject(TranslateService).use('de');
    sources = TestBed.inject(BrewFormSources);
  });

  it('is the first bean of the list in its sort, whatever is filtered there', () => {
    expect(firstChoice(sources.choice()).bean).toBe('peru');

    const [list, , search, sort, filter] = listed.calls.mostRecent()
      .args as unknown[];
    expect([list, search, sort]).toEqual(['open', '', inUse().bean_sort.OPEN]);
    expect(filter).toEqual(
      jasmine.objectContaining({ favourite: false, bean_roasting_type: [] }),
    );
  });

  it('is the vessel used last with a method, and all that a brew is made with besides', () => {
    expect(sources.choice().vesselOf('v60')).toBe('jug');
    expect(sources.equipment()).toEqual({
      waters: [WATER],
      vessels: [JUG],
    } as never);
    expect(sources.brewsOf('v60')).toEqual(WITH_JUG);
    expect(sources.brewOf(brewRef(WITH_JUG[0]).brew)).toBe(WITH_JUG[0]);
    expect(sources.beanUsageOf('kenya')?.grams).toBe(180);
  });

  it('is what earlier brews hold in a field of free text', () => {
    expect(sources.textsOf('pressure_profile')).toEqual(['Turbo', 'Lever']);
  });

  it('is no curve to brew against yet', () => {
    expect(sources.curveOf('brew:1')).toBeUndefined();
  });

  it('follows the settings for times and for the keyboard of the grind size', () => {
    expect(sources.writing()).toEqual({
      language: 'de',
      msDigits: 0,
      grindAsNumber: true,
    });
    expect(sources.pace()).toEqual({ tickMs: 1000, withMilliseconds: false });

    inUse.update((before) => ({ ...before, brew_milliseconds: true }));

    expect(sources.writing().msDigits).toBe(2);
    expect(sources.pace()).toEqual({ tickMs: 10, withMilliseconds: true });
  });
});
