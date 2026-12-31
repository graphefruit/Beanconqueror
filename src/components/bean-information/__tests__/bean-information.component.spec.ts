import { provideZonelessChangeDetection, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import {
  ActionSheetController,
  ModalController,
  Platform,
} from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { NgxStarsComponent } from 'ngx-stars';

import en from '../../../assets/i18n/en.json';
import { Bean } from '../../../classes/bean/bean';
import { Brew } from '../../../classes/brew/brew';
import { BeanListViewParameter } from '../../../classes/parameter/beanListViewParameter';
import { Settings } from '../../../classes/settings/settings';
import { IBean } from '../../../interfaces/bean/iBean';
import { ServerCommunicationService } from '../../../services/serverCommunication/server-communication.service';
import { ShareService } from '../../../services/shareService/share-service.service';
import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIBeanHelper } from '../../../services/uiBeanHelper';
import { UIBeanStorage } from '../../../services/uiBeanStorage';
import { UIBrewHelper } from '../../../services/uiBrewHelper';
import { UIBrewStorage } from '../../../services/uiBrewStorage';
import { UIHelper } from '../../../services/uiHelper';
import { UIImage } from '../../../services/uiImage';
import { UISettingsStorage } from '../../../services/uiSettingsStorage';
import { UIToast } from '../../../services/uiToast';
import { FakeStoreSource } from '../../../stores/core/__tests__/fake-store-source';
import { DeleteCommands } from '../../../stores/delete-commands';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { BeanInformationComponent } from '../bean-information.component';

const NOW = Date.parse('2026-03-01T08:00:00.000Z');
const DAY = 86_400_000;

function storedBean(uuid: string, fields: Partial<IBean> = {}): IBean {
  const bean = new Bean();
  Object.assign(bean, fields);
  bean.config.uuid = uuid;
  return JSON.parse(JSON.stringify(bean)) as IBean;
}

function legacyBean(stored: IBean): Bean {
  const bean = new Bean();
  bean.initializeByObject(JSON.parse(JSON.stringify(stored)) as IBean);
  return bean;
}

function storedBrew(bean: string, grams: number, daysAgo: number): object {
  const brew = new Brew();
  brew.bean = bean;
  brew.grind_weight = grams;
  brew.config.unix_timestamp = Math.floor((NOW - daysAgo * DAY) / 1000);
  return JSON.parse(JSON.stringify(brew)) as object;
}

/** The bean collection, with the writes the card makes. */
class FakeBeanStorage extends FakeStoreSource {
  public update = jasmine
    .createSpy('update')
    .and.callFake(async (bean: Bean) => {
      this.change(
        this.entries.map((entry) =>
          (entry as IBean).config.uuid === bean.config.uuid
            ? (JSON.parse(JSON.stringify(bean)) as IBean)
            : entry,
        ),
      );
      return true;
    });
}

class FakeBrewStorage extends FakeStoreSource {
  public getAllEntries = jasmine.createSpy('getAllEntries').and.callFake(() =>
    this.entries.map((entry) => {
      const brew = new Brew();
      brew.initializeByObject(entry as never);
      return brew;
    }),
  );
}

/** Spies by name, to be handed in as a service. */
function spies(names: string[]): Record<string, jasmine.Spy> {
  return Object.fromEntries(
    names.map((name) => [name, jasmine.createSpy(name)]),
  );
}

describe('BeanInformationComponent', () => {
  let beans: FakeBeanStorage;
  let beanWrites: jasmine.Spy;
  let brews: FakeBrewStorage;
  let commands: Record<string, jasmine.Spy>;
  let analytics: Record<string, jasmine.Spy>;
  let settingsStorage: jasmine.SpyObj<UISettingsStorage>;
  let settings: Settings;
  let storedSettings: ReturnType<typeof signal<Settings>>;
  let helper: Record<string, jasmine.Spy>;
  let alert: Record<string, jasmine.Spy>;
  let toast: Record<string, jasmine.Spy>;
  let brewHelper: Record<string, jasmine.Spy>;
  let modal: Record<string, jasmine.Spy>;
  let actionSheet: Record<string, jasmine.Spy>;
  let server: Record<string, jasmine.Spy>;
  let share: Record<string, jasmine.Spy>;
  let image: Record<string, jasmine.Spy>;
  let uiHelper: Record<string, jasmine.Spy>;

  const alpha = storedBean('alpha', {
    name: 'Alpha',
    weight: 250,
    cost: 12.5,
    roastingDate: new Date(NOW - 10 * DAY).toISOString(),
    roast_range: 3,
    rating: 4,
    qr_code: 'qr',
    frozenId: 'F1',
    attachments: ['photo.jpg'],
    cupped_flavor: {
      custom_flavors: ['Honey'],
      predefined_flavors: { 1: true },
    },
  });

  beforeEach(async () => {
    // The card counts the age of a bean from now.
    spyOn(Date, 'now').and.returnValue(NOW);

    beans = new FakeBeanStorage();
    beanWrites = spyOn(beans, 'applyChanges').and.callThrough();
    brews = new FakeBrewStorage();
    settings = new Settings();
    for (const key of Object.keys(settings.bean_visible_list_view_parameters)) {
      settings.bean_visible_list_view_parameters[key] = true;
    }
    settings.freeze_coffee_beans = true;
    settings.best_brew = true;
    storedSettings = signal(settings);
    settingsStorage = jasmine.createSpyObj('UISettingsStorage', [
      'getSettings',
      'saveSettings',
    ]);
    settingsStorage.getSettings.and.returnValue(settings);
    settingsStorage.saveSettings.and.resolveTo(true);
    helper = spies([
      'getAllBrewsForThisBean',
      'detailBean',
      'cupBean',
      'generateQRCode',
      'freezeBean',
      'editBean',
      'repeatBean',
    ]);
    helper.getAllBrewsForThisBean.and.returnValue([]);
    alert = spies([
      'showConfirm',
      'showConfirmOfTexts',
      'showLoadingSpinner',
      'hideLoadingSpinner',
      'showMessage',
      'withLoadingSpinner',
    ]);
    alert.withLoadingSpinner.and.callFake(
      async <T>(work: () => T | Promise<T>) => work(),
    );
    toast = spies(['showInfoToast']);
    commands = spies(['deleteBean', 'beanBrewCounts']);
    commands.deleteBean.and.resolveTo('deleted');
    commands.beanBrewCounts.and.returnValue({ deleted: 1, kept: 0 });
    analytics = spies(['trackEvent']);
    brewHelper = spies(['showAssociatedBrews', 'repeatBrew']);
    modal = spies(['create']);
    actionSheet = spies(['create']);
    server = spies(['getBeanInformation']);
    share = spies(['shareBean']);
    image = spies(['viewPhotos']);
    uiHelper = spies(['toFixedIfNecessary', 'copyToClipboard']);
    uiHelper.toFixedIfNecessary.and.callFake((value: number, dp: number) =>
      UIHelper.prototype.toFixedIfNecessary(value, dp),
    );

    TestBed.configureTestingModule({
      imports: [BeanInformationComponent],
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        { provide: UIBeanStorage, useValue: beans },
        { provide: UIBrewStorage, useValue: brews },
        { provide: UISettingsStorage, useValue: settingsStorage },
        { provide: SettingsStore, useValue: { settings: storedSettings } },
        { provide: UIBeanHelper, useValue: helper },
        { provide: UIAlert, useValue: alert },
        { provide: UIToast, useValue: toast },
        { provide: UIBrewHelper, useValue: brewHelper },
        { provide: ModalController, useValue: modal },
        { provide: ActionSheetController, useValue: actionSheet },
        { provide: ServerCommunicationService, useValue: server },
        { provide: ShareService, useValue: share },
        { provide: UIImage, useValue: image },
        { provide: UIHelper, useValue: uiHelper },
        { provide: UIAnalytics, useValue: analytics },
        { provide: DeleteCommands, useValue: commands },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', {
      BEAN_AGE: {
        DAYS_OLD_ONE: '{{count}} day old',
        DAYS_OLD_OTHER: '{{count}} days old',
      },
    });
    translate.use('en');
    await beans.load([alpha, storedBean('beta', { name: 'Beta' })]);
    await brews.load([
      storedBrew('alpha', 18, 3),
      storedBrew('beta', 30, 2),
      storedBrew('alpha', 18.5, 1),
    ]);
  });

  async function render(
    bean: IBean | Bean,
    inputs: Record<string, unknown> = {},
  ): Promise<ComponentFixture<BeanInformationComponent>> {
    const fixture = TestBed.createComponent(BeanInformationComponent);
    fixture.componentRef.setInput('bean', bean);
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    await fixture.whenStable();
    return fixture;
  }

  function value(
    fixture: ComponentFixture<BeanInformationComponent>,
    label: string,
  ): string {
    const element = fixture.nativeElement as HTMLElement;
    // Ionic hides the text of a label from textContent.
    // Whitespace is compared as a reader sees it, as in the E2E helper.
    const normalize = (content: string) => content.replace(/\s+/g, ' ').trim();
    const headline = [
      ...element.querySelectorAll('ion-label.card-headline'),
    ].find(
      (node) =>
        normalize(node.innerHTML.replace(/<!--[\s\S]*?-->/g, '')) === label,
    );
    return normalize(
      headline?.parentElement?.querySelector('ion-text')?.textContent ?? '',
    );
  }

  function text(fixture: ComponentFixture<BeanInformationComponent>): string {
    return (fixture.nativeElement as HTMLElement).textContent ?? '';
  }

  it('shows the stored bean, not the copy it was handed', async () => {
    const stale = legacyBean(alpha);
    stale.name = 'Unsaved change';

    const fixture = await render(stale);

    expect(text(fixture)).toContain('Alpha');
    expect(text(fixture)).not.toContain('Unsaved change');
    expect(value(fixture, 'PAGE_HOME_TOTAL_BREWS')).toBe('2');
    expect(value(fixture, 'ROASTED_BEFORE')).toBe('10 days old');
    expect(value(fixture, 'BREW_DATA_FLAVOR')).toBe('Honey,CUPPING_1');
    expect(value(fixture, 'BEAN_DATA_COST')).toBe('12.5 (50 €/kg)');
    expect(value(fixture, 'BEAN_DATA_ROAST_NAME_TYPE')).toBe('-');
    expect(text(fixture)).not.toContain('BEAN_ROASTING_TYPE_');
  });

  it('shows no age for a roast date in the future', async () => {
    const fixture = await render(
      storedBean('early', {
        roastingDate: new Date(NOW + 2 * DAY).toISOString(),
      }),
    );

    expect(value(fixture, 'ROASTED_BEFORE')).toBe('-');
  });

  it('shows a bean that is not stored as it was handed in', async () => {
    const preview = storedBean('preview', {
      name: 'Preview',
      roast: 'CUSTOM_ROAST' as never,
      roast_custom: 'House',
      bean_roasting_type: 'FILTER' as never,
      frozenDate: new Date(NOW - DAY).toISOString(),
      unfrozenDate: new Date(NOW).toISOString(),
      bean_roast_information: { bean_uuid: 'green' } as never,
      roastingDate: new Date(NOW - 2 * DAY).toISOString(),
    });

    const fixture = await render(preview);

    expect(text(fixture)).toContain('Preview');
    expect(text(fixture)).toContain('(BEAN_ROASTING_TYPE_FILTER)');
    expect(value(fixture, 'PAGE_HOME_TOTAL_BREWS')).toBe('0');
    expect(value(fixture, 'ROASTED_BEFORE')).toBe('1 day old');
    expect(value(fixture, 'BEAN_DATA_ROAST_NAME_TYPE')).toBe('House');
    expect(
      fixture.nativeElement.querySelector(
        'ion-icon[name="beanconqueror-nodo-flame"]',
      ),
    ).not.toBeNull();
  });

  it('shows the QR symbol only for a bean with a code', async () => {
    const symbol = (fixture: ComponentFixture<BeanInformationComponent>) =>
      (fixture.nativeElement as HTMLElement).querySelector(
        'ion-icon[name="qr-code-outline"]',
      );

    expect(symbol(await render(legacyBean(alpha)))).not.toBeNull();
    for (const qr_code of [null, undefined, '']) {
      const unscanned = storedBean('unscanned', { qr_code });

      expect(symbol(await render(unscanned))).toBeNull();
    }
  });

  it('follows a brew saved elsewhere and a change of the bean', async () => {
    const fixture = await render(legacyBean(alpha));

    brews.change([...brews.entries, storedBrew('alpha', 20, 0)]);
    await fixture.whenStable();

    expect(value(fixture, 'PAGE_HOME_TOTAL_BREWS')).toBe('3');

    beans.change([
      storedBean('alpha', { ...alpha, roast: 'CITY_ROAST' as never }),
    ]);
    await fixture.whenStable();

    expect(value(fixture, 'BEAN_DATA_ROAST_NAME_TYPE')).toBe('City roast');
  });

  it('shows the grams used and what is left of the bag', async () => {
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', {
      BEAN_WEIGHT_ALREADY_USED:
        '{{gramUsed}} used of {{gramTotal}}, {{leftOver}} left',
    });
    translate.use('en');

    const fixture = await render(legacyBean(alpha));

    expect(value(fixture, 'BEANS_AMOUNT_USED')).toBe(
      '36.5 used of 250, 213.5 left',
    );
  });

  it('stops the age of an archived bean on the day of its last brew', async () => {
    beans.change([storedBean('alpha', { ...alpha, finished: true })]);

    const fixture = await render(legacyBean(alpha));

    expect(value(fixture, 'ROASTED_BEFORE')).toBe('9 days old');
  });

  it('counts the age on when the app comes back the next day', async () => {
    const fixture = await render(legacyBean(alpha));
    expect(value(fixture, 'ROASTED_BEFORE')).toBe('10 days old');

    (Date.now as jasmine.Spy).and.returnValue(NOW + DAY);
    TestBed.inject(Platform).resume.next();
    await fixture.whenStable();

    expect(value(fixture, 'ROASTED_BEFORE')).toBe('11 days old');
  });

  /**
   * The card in English, as the user reads it, with the settings of a new
   * user: only the varieties are switched on beyond the defaults.
   */
  function inEnglish(): void {
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
    settings.date_format = 'DD.MM.YYYY';
    settings.currency = 'EUR';
    settings.bean_visible_list_view_parameters = Object.assign(
      new BeanListViewParameter(),
      { bean_information: true, country: true, percentage: true },
    );
  }

  it('shows the brews, the usage and the age of a bean', async () => {
    inEnglish();
    beans.change([
      storedBean('alpha', {
        name: 'Alpha Filter',
        roaster: 'Rösterei Nord',
        roastingDate: new Date(NOW - 10 * DAY).toISOString(),
        weight: 250,
        cost: 12.5,
      }),
      storedBean('ethiopia', { name: 'Äthiopien', weight: 0 }),
      // Known defect: more used than the bag held leaves a negative rest.
      storedBean('overused', {
        name: 'Delta Minus',
        weight: 100,
        roastingDate: new Date(NOW - 20 * DAY).toISOString(),
      }),
    ]);
    brews.change([
      storedBrew('alpha', 18, 3),
      // The weight of the beans put in counts instead of the ground weight.
      { ...storedBrew('alpha', 18, 1), bean_weight_in: 18.5 },
      ...[6, 5, 4].map((days) => storedBrew('overused', 40, days)),
    ]);

    const alphaCard = await render(beans.entries[0] as IBean);
    expect(value(alphaCard, 'Roast date')).toBe('19.02.2026');
    expect(value(alphaCard, 'Roaster')).toBe('Rösterei Nord');
    expect(value(alphaCard, 'Brews')).toBe('2');
    expect(value(alphaCard, 'Roasted before')).toBe('10 days old');
    expect(value(alphaCard, 'Consumed')).toBe('36.5g of 250g (213.5g)');
    expect(value(alphaCard, 'Cost')).toBe('12.5 (50 €/kg)');

    const ethiopia = await render(beans.entries[1] as IBean);
    expect(value(ethiopia, 'Roast date')).toBe('-');
    expect(value(ethiopia, 'Roasted before')).toBe('-');
    expect(value(ethiopia, 'Consumed')).toBe('0g of 0g (0g)');

    const overused = await render(beans.entries[2] as IBean);
    expect(value(overused, 'Consumed')).toBe('120g of 100g (-20g)');
  });

  it('shows no age for a bean without a roasting date', async () => {
    inEnglish();
    beans.change([storedBean('undated', { name: 'Undated', weight: 250 })]);

    const card = await render(beans.entries[0] as IBean);

    expect(['', '-']).toContain(value(card, 'Roasted before'));
  });

  it('shows the price per kilogram rounded to two digits', async () => {
    inEnglish();
    beans.change([
      storedBean('third', { name: 'Third', weight: 300, cost: 10 }),
      storedBean('small', { name: 'Small', weight: 125, cost: 7.99 }),
    ]);

    expect(value(await render(beans.entries[0] as IBean), 'Cost')).toBe(
      '10 (33.33 €/kg)',
    );
    expect(value(await render(beans.entries[1] as IBean), 'Cost')).toBe(
      '7.99 (63.92 €/kg)',
    );
  });

  it('shows no price per kilogram for a bag of one kilogram or without weight, and no cost without one', async () => {
    inEnglish();
    beans.change([
      storedBean('kilo', { name: 'Kilo', weight: 1000, cost: 30 }),
      storedBean('unweighed', { name: 'Unweighed', weight: 0, cost: 9 }),
      storedBean('free', { name: 'Free', weight: 250, cost: 0 }),
    ]);

    expect(value(await render(beans.entries[0] as IBean), 'Cost')).toBe('30');
    expect(value(await render(beans.entries[1] as IBean), 'Cost')).toBe('9');
    expect(value(await render(beans.entries[2] as IBean), 'Cost')).toBe('');
  });

  it('numbers the fields of the varieties of a blend', async () => {
    inEnglish();
    const blend = storedBean('blend', {
      name: 'Gamma Blend',
      beanMix: 'BLEND' as never,
      bean_information: [
        { country: 'Ethiopia', percentage: 50 },
        { country: 'Brazil', percentage: 30 },
        { country: 'Colombia', percentage: 20 },
      ] as never,
    });
    beans.change([blend]);

    const fixture = await render(blend);

    expect(value(fixture, 'Bean mix')).toBe('Blend');
    for (const [index, country, percentage] of [
      [1, 'Ethiopia', '50'],
      [2, 'Brazil', '30'],
      [3, 'Colombia', '20'],
    ] as const) {
      expect(value(fixture, `${index}. Country`)).toBe(country);
      expect(value(fixture, `${index}. Percentage`)).toBe(percentage);
    }
  });

  it('names the only variety of a single origin bean without a number', async () => {
    inEnglish();
    const single = storedBean('single', {
      name: 'Gamma Blend',
      beanMix: 'SINGLE_ORIGIN' as never,
      bean_information: [{ country: 'Ethiopia', percentage: 50 }] as never,
    });
    beans.change([single]);

    const fixture = await render(single);

    expect(value(fixture, 'Country')).toBe('Ethiopia');
    expect(value(fixture, '1. Country')).toBe('');
    expect(value(fixture, '2. Country')).toBe('');
  });

  /** The names of the symbols a screen reader speaks, in their order. */
  function symbols(
    fixture: ComponentFixture<BeanInformationComponent>,
  ): string[] {
    return [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll(
        'ion-icon[aria-label]',
      ),
    ].map((icon) => icon.getAttribute('aria-label'));
  }

  /** The frozen ids on the cards, from top to bottom. */
  function frozenIds(
    fixture: ComponentFixture<BeanInformationComponent>,
  ): string[] {
    return [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll(
        '.frozen-id-label',
      ),
    ].map((label) => label.textContent.trim());
  }

  /**
   * An attribute of ion-button, which Ionic moves to its inner button once it
   * has rendered again.
   */
  async function buttonAttribute(
    button: Element,
    name: string,
  ): Promise<string | null> {
    for (let frame = 0; frame < 3; frame++) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }
    return (
      button.shadowRoot?.querySelector('button')?.getAttribute(name) ??
      button.getAttribute(name)
    );
  }

  it('shows when a bean was frozen, its note and its id with spoken symbols', async () => {
    inEnglish();
    // 10 days until it was frozen; 90 days in the freezer count as one.
    const frozen = storedBean('frozen', {
      name: 'Eta Frost',
      roastingDate: new Date(NOW - 210 * DAY).toISOString(),
      frozenDate: new Date(NOW - 200 * DAY).toISOString(),
      frozenId: 'EF1',
      frozenNote: 'Vakuumiert',
    });
    beans.change([frozen]);

    const fixture = await render(frozen);

    expect(value(fixture, 'Frozen date')).toBe('13.08.2025');
    expect(value(fixture, 'Roasted before')).toBe('12 days old');
    expect(value(fixture, 'Frozen notes')).toBe('Vakuumiert');
    expect(frozenIds(fixture)).toEqual(['EF1']);
    expect(symbols(fixture)).toEqual(['Frozen', 'Frozen id']);
  });

  it('ends the age of an archived bean with its last brew, also when it was frozen later', async () => {
    const archived = storedBean('archived', {
      finished: true,
      roastingDate: new Date(NOW - 60 * DAY).toISOString(),
    });
    // Known defect: the days until it was frozen count although the last
    // brew was before that.
    const archivedLate = storedBean('late', {
      finished: true,
      roastingDate: new Date(NOW - 50 * DAY).toISOString(),
      frozenDate: new Date(NOW - 20 * DAY).toISOString(),
      frozenId: 'LA1',
    });
    beans.change([archived, archivedLate]);
    brews.change([storedBrew('archived', 15, 40), storedBrew('late', 15, 45)]);

    expect(value(await render(archived), 'ROASTED_BEFORE')).toBe('20 days old');
    expect(value(await render(archivedLate), 'ROASTED_BEFORE')).toBe(
      '29 days old',
    );
  });

  it('moves the stars when the stored rating changes', async () => {
    const fixture = await render(legacyBean(alpha));
    const [roastStars, ratingStars] = fixture.debugElement
      .queryAll((node) => node.name === 'ngx-stars')
      .map((node) => node.componentInstance as NgxStarsComponent);
    expect(ratingStars.rating).toBe(4);

    beans.change([
      storedBean('alpha', { ...alpha, rating: 2, roast_range: 1 }),
    ]);
    await fixture.whenStable();

    expect(roastStars.rating).toBe(1);
    expect(ratingStars.rating).toBe(2);
  });

  it('counts brews without going through all brews for each card', async () => {
    const read = spyOn(brews, 'getRawEntries').and.callThrough();
    for (const bean of [alpha, beans.entries[1] as IBean, alpha]) {
      await render(legacyBean(bean));
    }

    expect(read).toHaveBeenCalledTimes(1);
    expect(brews.getAllEntries).not.toHaveBeenCalled();
    expect(helper.getAllBrewsForThisBean).not.toHaveBeenCalled();
  });

  describe('taps', () => {
    let fixture: ComponentFixture<BeanInformationComponent>;
    let card: BeanInformationComponent;
    const event = () => new Event('click');

    beforeEach(async () => {
      fixture = await render(legacyBean(alpha));
      card = fixture.componentInstance;
    });

    /** The bean handed to legacy code by the last call of `spy`. */
    function handed(spy: jasmine.Spy): Bean {
      return spy.calls.mostRecent().args[0] as Bean;
    }

    it('open the detail on a tap', async () => {
      await card.showBean();

      expect(handed(helper.detailBean).config.uuid).toBe('alpha');
    });

    it('open the photos on the photo', async () => {
      await card.showPhoto(event());

      expect(handed(image.viewPhotos).config.uuid).toBe('alpha');
    });

    it('edit on a long press, unless the card is disabled', async () => {
      await card.longPressEditBean(event());

      expect(handed(helper.editBean).config.uuid).toBe('alpha');

      fixture.componentRef.setInput('disabled', true);
      await card.longPressEditBean(event());

      expect(helper.editBean).toHaveBeenCalledTimes(1);
    });
  });
});
