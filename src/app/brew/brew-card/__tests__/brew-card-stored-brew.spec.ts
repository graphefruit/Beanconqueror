import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import de from '../../../../assets/i18n/de.json';
import { Bean } from '../../../../classes/bean/bean';
import { Brew, BrewInstanceHelper } from '../../../../classes/brew/brew';
import { BrewFlow } from '../../../../classes/brew/brewFlow';
import { Mill } from '../../../../classes/mill/mill';
import { Preparation } from '../../../../classes/preparation/preparation';
import { Settings } from '../../../../classes/settings/settings';
import { BrewBeanNames } from '../../../../services/brewBeanNames/brew-bean-names';
import { GraphHelperService } from '../../../../services/graphHelper/graph-helper.service';
import { ThemeService } from '../../../../services/theme/theme.service';
import { UILog } from '../../../../services/uiLog';
import { toLegacyBrew } from '../../../../stores/brews/brew-overview.store';
import { AppClock } from '../../../../stores/core/app-clock';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import {
  createLegacyData,
  LEGACY_NO_TIMESTAMP_BREW_UUID,
  StoredEntry,
} from '../../../../test-utils/legacy-data-fixture';
import { BrewCardComponent } from '../brew-card.component';

/** The card with brews as they are stored, as the list hands them to it. */
describe('BrewCardComponent with a stored brew', () => {
  let fixture: ComponentFixture<BrewCardComponent>;

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  beforeEach(() => {
    BrewInstanceHelper.setEntryAmountBackToZero();
    const preparation = new Preparation();
    preparation.name = 'V60';
    spyOn(Brew.prototype, 'getPreparation').and.returnValue(preparation);
    spyOn(Brew.prototype, 'getMill').and.returnValue(new Mill());
    spyOn(Brew.prototype, 'getBean').and.returnValue(new Bean());
    spyOn(Brew.prototype, 'isArchived').and.returnValue(false);
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        {
          provide: SettingsStore,
          useValue: { settings: signal(new Settings()) },
        },
        {
          provide: BrewBeanNames,
          useValue: {
            view: () => ({ name: 'Kiambu AA', sharesText: '' }),
            textsOf: () => ({}),
          },
        },
        {
          provide: AppClock,
          useValue: { today: signal(new Date(2026, 11, 14, 20).getTime()) },
        },
        {
          provide: GraphHelperService,
          useValue: { readFlowProfile: () => Promise.resolve(new BrewFlow()) },
        },
        { provide: ThemeService, useValue: { dark: signal(false) } },
        { provide: UILog, useValue: { error: () => undefined } },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', de);
    translate.use('de');
    fixture = TestBed.createComponent(BrewCardComponent);
  });

  /** Shows the opened card of `stored`. */
  async function show(stored: StoredEntry): Promise<void> {
    fixture.componentRef.setInput('brew', toLegacyBrew(stored));
    fixture.componentRef.setInput('expanded', true);
    await fixture.whenStable();
  }

  it('shows an imported brew without a time under its beans and method, with its actions', async () => {
    const stored = createLegacyData({ brews: 1, beans: 1 }).BREWS.find(
      (brew: StoredEntry) => brew.config.uuid === LEGACY_NO_TIMESTAMP_BREW_UUID,
    );

    await show(stored);

    const texts = (selector: string) =>
      [...element().querySelectorAll(selector)].map((one) =>
        one.textContent.trim(),
      );
    expect(texts('.part')).toEqual(['V60']);
    expect(texts('.title .visually-hidden')).toEqual([', V60']);
    expect(
      element().querySelector('button.heart').getAttribute('aria-label'),
    ).toBe('Favorit, Kiambu AA');
    expect(element().querySelector('app-card-actions .more')).not.toBeNull();
  });
});
