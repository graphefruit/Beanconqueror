import { signal, WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';

import { ToggleCustomEvent } from '@ionic/angular';

import { NEVER } from 'rxjs';

import { PreparationDeviceType } from '../../../../classes/preparationDevice';
import { StorageClass } from '../../../../classes/storageClass';
import { PREPARATION_TYPES } from '../../../../enums/preparations/preparationTypes';
import { STARTUP_VIEW_ENUM } from '../../../../enums/settings/startupView';
import { THEME_MODE_ENUM } from '../../../../enums/settings/themeMode';
import { IPreparation } from '../../../../interfaces/preparation/iPreparation';
import { AnalyticsConsentSheetComponent } from '../../../../popover/analytics-popover/analytics-consent-sheet.component';
import { Announcer } from '../../../../services/a11y/announcer.service';
import { CurrencyService } from '../../../../services/currencyService/currency.service';
import { HEALTH_PORT } from '../../../../services/ports/health-port';
import { TabletLayoutService } from '../../../../services/tabletLayout/tablet-layout.service';
import { ThemeService } from '../../../../services/theme/theme.service';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIBeanStorage } from '../../../../services/uiBeanStorage';
import { UIBrewStorage } from '../../../../services/uiBrewStorage';
import { UIHealthKit } from '../../../../services/uiHealthKit';
import { UIHelper } from '../../../../services/uiHelper';
import { UIToast } from '../../../../services/uiToast';
import { DeepReadonly } from '../../../../stores/core/read-only';
import { PreparationStore } from '../../../../stores/preparations/preparation.store';
import { FakeHealthPort } from '../../../../test-utils/fake-health-port';
import {
  SectionHarness,
  until,
} from '../../../../test-utils/settings-section-harness';
import { SettingsGeneralComponent } from '../settings-general.component';

describe('SettingsGeneralComponent', () => {
  let harness: SectionHarness<SettingsGeneralComponent>;
  let health: FakeHealthPort;
  const analytics = {
    trackEvent: jasmine.createSpy('trackEvent'),
    enableTracking: jasmine.createSpy('enableTracking'),
    disableTracking: jasmine.createSpy('disableTracking'),
  };
  const showInfoToast = jasmine.createSpy('showInfoToast');
  const announce = jasmine.createSpy('announce');
  const uiHelper = jasmine.createSpyObj<UIHelper>('UIHelper', [
    'setMomentLocale',
  ]);
  const theme = jasmine.createSpyObj<ThemeService>('ThemeService', {
    adjustTheme: Promise.resolve(),
  });

  const preparations = signal<readonly DeepReadonly<IPreparation>[]>([]);

  beforeEach(() => {
    for (const spy of [
      analytics.enableTracking,
      analytics.disableTracking,
      showInfoToast,
      announce,
    ]) {
      spy.calls.reset();
    }
    analytics.enableTracking.and.resolveTo();
    preparations.set([]);
    health = new FakeHealthPort();
    health.available = false;
    harness = new SectionHarness(SettingsGeneralComponent, [
      provideRouter([]),
      {
        provide: CurrencyService,
        useValue: { getCurrencies: () => ({ EUR: '€', USD: '$' }) },
      },
      { provide: UIAnalytics, useValue: analytics },
      { provide: UIToast, useValue: { showInfoToast } },
      { provide: Announcer, useValue: { announce } },
      { provide: UIHelper, useValue: uiHelper },
      { provide: ThemeService, useValue: theme },
      // Privacy shows Visualizer, AI and webhook, which read the brews.
      ...[UIBrewStorage, UIBeanStorage].map((provide) => ({
        provide,
        useValue: {
          getRawEntries: () => [],
          getAllEntries: () => [],
          attachOnEvent: () => NEVER,
        },
      })),
      UIHealthKit,
      { provide: HEALTH_PORT, useFactory: () => health },
      { provide: PreparationStore, useValue: { entries: preparations } },
    ]);
    harness.configure();
    // Analytics, location and caffeine; tests of other rows pick their group.
    harness.inputs = { group: 'datenschutz' };
  });

  /** TalkBack and VoiceOver read the description of a control. */
  function description(element: Element): string {
    return (element.getAttribute('aria-describedby') ?? '')
      .split(/\s+/)
      .map((id) => (id ? harness.element.querySelector(`[id="${id}"]`) : null))
      .map((each) => each?.textContent.trim() ?? '')
      .join(' ')
      .trim();
  }

  it('shows only the rows of its group', async () => {
    for (const [group, key] of [
      ['bruehen', 'PAGE_SETTINGS_BREW_RATING'],
      ['bohnen', 'PAGE_SETTINGS_CURRENCY'],
      ['allgemein', 'PAGE_SETTINGS_LANGUAGE'],
    ] as const) {
      harness.inputs = { group };
      const page = await harness.render();
      const labels = [...page.querySelectorAll('app-choice-row .label')].map(
        (each) => each.textContent.trim(),
      );
      expect(labels).withContext(group).toContain(harness.t(key));
      expect(labels.length).withContext(group).toBeLessThanOrEqual(3);
      harness.fixture.destroy();
    }
  });

  describe('choices', () => {
    it('names a row with the setting and its value and opens a dialog', async () => {
      harness.inputs = { group: 'allgemein' };
      harness.given({ date_format: 'YYYY-MM-DD' });
      await harness.render();

      const row = harness.choiceRow(harness.t('PAGE_SETTINGS_DATE_FORMAT'));
      expect(row?.getAttribute('aria-label')).toBe(
        `${harness.t('PAGE_SETTINGS_DATE_FORMAT')}, YYYY-MM-DD`,
      );
      expect(row?.getAttribute('aria-haspopup')).toBe('dialog');
      expect(row?.id).toBe('general.dateFormat');
    });

    it('stores the chosen value and keeps it when the sheet is closed', async () => {
      harness.inputs = { group: 'allgemein' };
      await harness.render();
      const name = harness.t('PAGE_SETTINGS_STARTUP_VIEW');

      await harness.choose(name, STARTUP_VIEW_ENUM.BEANS_PAGE);
      expect(harness.stored().startup_view).toBe(STARTUP_VIEW_ENUM.BEANS_PAGE);
      expect(harness.offered().options.length).toBe(4);
      expect(harness.choiceRow(name)?.textContent).toContain(
        harness.t('NAV_BEANS'),
      );

      await harness.choose(name);
      expect(harness.stored().startup_view).toBe(STARTUP_VIEW_ENUM.BEANS_PAGE);
    });

    it('offers the Sanremo YOU as start view while one has a connection', async () => {
      preparations.set([
        {
          config: { uuid: 'espresso' },
          type: PREPARATION_TYPES.SANREMO_YOU,
          finished: false,
          connectedPreparationDevice: {
            type: PreparationDeviceType.SANREMO_YOU,
          },
        } as unknown as DeepReadonly<IPreparation>,
      ]);
      harness.inputs = { group: 'allgemein' };
      await harness.render();
      const name = harness.t('PAGE_SETTINGS_STARTUP_VIEW');

      await harness.choose(name, STARTUP_VIEW_ENUM.SANREMO_YOU);
      expect(harness.offered().options.length).toBe(5);
      expect(harness.stored().startup_view).toBe(STARTUP_VIEW_ENUM.SANREMO_YOU);
      expect(harness.choiceRow(name)?.textContent).toContain('Sanremo YOU');
    });

    it('opens a sheet on a phone and a centred dialog on a tablet', async () => {
      harness.inputs = { group: 'allgemein' };
      await harness.render();
      const name = harness.t('PAGE_SETTINGS_DATE_FORMAT');

      await harness.choose(name);
      const phone = harness.modalCtrl.create.calls.mostRecent().args[0] as {
        cssClass: string;
        breakpoints?: number[];
      };
      expect(phone.cssClass).toBe('bq-sheet');
      expect(phone.breakpoints).toEqual([0, 1]);

      (
        TestBed.inject(TabletLayoutService) as unknown as {
          isTablet: WritableSignal<boolean>;
        }
      ).isTablet.set(true);
      await harness.choose(name);
      const tablet = harness.modalCtrl.create.calls.mostRecent().args[0] as {
        cssClass: string;
        breakpoints?: number[];
      };
      expect(tablet.cssClass).toBe('bq-sheet');
      expect(tablet.breakpoints).toBeUndefined();
    });

    it('shows the currency with its symbol', async () => {
      harness.inputs = { group: 'bohnen' };
      harness.given({ currency: 'USD' });
      await harness.render();

      const row = harness.choiceRow(harness.t('PAGE_SETTINGS_CURRENCY'));
      expect(row?.textContent).toContain('USD ($)');
    });

    it('stores the time display in the two stored fields', async () => {
      harness.inputs = { group: 'bruehen' };
      harness.given({
        brew_milliseconds: false,
        brew_milliseconds_leading_digits: 3,
      });
      await harness.render();
      const name = harness.t('SETTINGS_TIME.DISPLAY');

      await harness.choose(name, 2);
      expect(harness.stored().brew_milliseconds).toBeTrue();
      expect(harness.stored().brew_milliseconds_leading_digits).toBe(2);

      await harness.choose(name, 0);
      expect(harness.stored().brew_milliseconds).toBeFalse();
      expect(harness.stored().brew_milliseconds_leading_digits).toBe(2);
      expect(harness.choiceRow(name)?.textContent).toContain(
        harness.t('SETTINGS_TIME.SECONDS'),
      );
    });

    it('stores and applies a chosen language', async () => {
      harness.inputs = { group: 'allgemein' };
      await harness.render();

      await harness.choose(harness.t('PAGE_SETTINGS_LANGUAGE'), 'de');
      expect(harness.stored().language).toBe('de');
      expect(uiHelper.setMomentLocale.calls.mostRecent().args).toEqual(['de']);
    });
  });

  describe('a switch with its value', () => {
    beforeEach(() => {
      harness.inputs = { group: 'bruehen' };
    });

    it('shows off and keeps the stored value while switched off', async () => {
      harness.given({
        brew_timer_start_delay_active: false,
        brew_timer_start_delay_time: 4,
      });
      await harness.render();

      const field = harness.stepper(harness.t('SETTINGS_STEPPER.START_DELAY'));
      expect(field?.value).toBe(harness.t('STEPPER.VALUE_OFF'));
      expect(field?.id).toBe('brew.startDelay');
    });

    it('switches on with the stored value and off again without losing it', async () => {
      harness.given({
        brew_save_automatic_active: false,
        brew_save_automatic_active_delay: 7,
      });
      await harness.render();
      const name = harness.t('SETTINGS_STEPPER.SAVE_AUTOMATIC');
      const increase = () =>
        harness
          .stepper(name)
          ?.closest('app-stepper')
          ?.querySelectorAll('button')[1];

      increase().click();
      await harness.settle();
      await harness.fixture.whenStable();
      expect(harness.stored().brew_save_automatic_active).toBeTrue();
      expect(harness.stored().brew_save_automatic_active_delay).toBe(7);

      await harness.typeInto(harness.stepper(name), '0');
      expect(harness.stored().brew_save_automatic_active).toBeFalse();
      expect(harness.stored().brew_save_automatic_active_delay).toBe(7);
    });
  });

  for (const language of ['en', 'de'] as const) {
    describe(language, () => {
      it('makes analytics one switch that says what it sends and, while off, that it opens a question', async () => {
        await harness.render(language);

        const analytics = harness.switch(harness.t('SETTINGS_ROW.ANALYTICS'));
        expect(analytics).toBeDefined();
        expect(description(analytics)).toBe(
          `${harness.t('SETTINGS_ROW.ANALYTICS_HINT')} ${harness.t('A11Y.OPENS_QUESTION')}`,
        );
        expect(analytics.hasAttribute('aria-haspopup')).toBeFalse();
        expect(analytics.getAttribute('aria-checked')).toBe('false');
      });

      it('does not say that the switch opens a question while it is on', async () => {
        harness.given({ matomo_analytics: true });
        await harness.render(language);

        const analytics = harness.switch(harness.t('SETTINGS_ROW.ANALYTICS'));
        expect(description(analytics)).toBe(
          harness.t('SETTINGS_ROW.ANALYTICS_HINT'),
        );
        expect(analytics.getAttribute('aria-checked')).toBe('true');
      });

      it('names switches by their title and describes them by their explanation', async () => {
        await harness.render(language);

        const location = harness.switch(
          harness.t('SETTINGS_ROW.BREW_LOCATION'),
        );
        expect(description(location)).toBe(
          harness.t('SETTINGS_ROW.BREW_LOCATION_HINT'),
        );
        for (const each of harness.switches()) {
          const name = each.getAttribute('aria-label') ?? '';
          expect(name.length).withContext(name).toBeLessThanOrEqual(80);
        }
      });

      it('explains the image quality in its card, without an info button', async () => {
        harness.inputs = { group: 'daten' };
        const page = await harness.render(language);

        expect(page.querySelectorAll('[role="button"]').length).toBe(0);
        expect(
          [...page.querySelectorAll('.bq-state')].map((each) =>
            each.textContent.trim(),
          ),
        ).toContain(harness.t('PAGE_SETTINGS_IMAGE_QUALITY_TOOLTIP'));
      });
    });
  }

  describe('nickname', () => {
    beforeEach(() => {
      harness.inputs = { group: 'allgemein' };
    });

    it('is a field of the group General', async () => {
      const page = await harness.render();

      expect(
        page.querySelector('ion-input[id="general.nickname"]'),
      ).not.toBeNull();
    });

    it('stores the name without spaces around it', async () => {
      await harness.render();

      await harness.call('changeNickname', '  Lars ');

      expect(harness.stored().user.nickname).toBe('Lars');
    });

    it('writes nothing when the name is unchanged', async () => {
      harness.given({
        user: { ...harness.initial.user, nickname: 'Lars' },
      });
      await harness.render();
      harness.db.set.calls.reset();

      await harness.call('changeNickname', 'Lars ');

      expect(harness.db.set.calls.any()).toBeFalse();
    });
  });

  it('switches a setting on and off and stores it', async () => {
    harness.inputs = { group: 'bruehen' };
    await harness.render();
    const fastRepeat = harness.switch(harness.t('PAGE_SETTINGS_FAST_REPEAT'));

    await harness.tap(fastRepeat);
    expect(fastRepeat.getAttribute('aria-checked')).toBe('true');
    expect(harness.stored().fast_brew_repeat).toBeTrue();

    await harness.tap(fastRepeat);
    expect(fastRepeat.getAttribute('aria-checked')).toBe('false');
    expect(harness.stored().fast_brew_repeat).toBeFalse();
  });

  it('tells when a switch could not be stored and shows it as stored', async () => {
    harness.inputs = { group: 'bruehen' };
    await harness.render();
    harness.db.failingWrites.add('SETTINGS');
    const shown = StorageClass.getMessagesShown();
    const fastRepeat = harness.switch(harness.t('PAGE_SETTINGS_FAST_REPEAT'));

    await harness.tap(fastRepeat);
    await until(() => StorageClass.getMessagesShown() > shown);
    await harness.settle();

    expect(StorageClass.getMessagesShown()).toBe(shown + 1);
    expect(harness.showMessage.calls.any()).toBeFalse();
    expect(harness.stored().fast_brew_repeat).toBeFalse();
    expect(fastRepeat.getAttribute('aria-checked')).toBe('false');
  });

  it('stores bean freezing in the group Beans', async () => {
    harness.inputs = { group: 'bohnen' };
    await harness.render();

    await harness.tap(
      harness.switch(harness.t('ACTIVE_BEAN_FREEZING_FEATURE')),
    );

    expect(harness.stored().freeze_coffee_beans).toBe(
      !harness.initial.freeze_coffee_beans,
    );
  });

  describe('analytics', () => {
    /** The event of the switch when it is tapped to `checked`. */
    function tapped(checked: boolean) {
      const target = { checked, focus: jasmine.createSpy('focus') };
      return { target, event: { detail: { checked }, target } };
    }

    it('asks before turning it on and keeps it off when the question is closed', async () => {
      await harness.render();
      const { target, event } = tapped(true);

      await harness.call('changeAnalytics', event);

      expect(target.checked).toBeFalse();
      expect(target.focus).toHaveBeenCalled();
      expect(harness.modalCtrl.create).toHaveBeenCalledOnceWith(
        jasmine.objectContaining({ component: AnalyticsConsentSheetComponent }),
      );
      expect(harness.stored().matomo_analytics).toBe(
        harness.initial.matomo_analytics,
      );
      expect(analytics.enableTracking).not.toHaveBeenCalled();
      expect(announce).not.toHaveBeenCalled();
    });

    it('turns it on once the consent is stored, then tracks and says so', async () => {
      await harness.render();
      harness.modal.onWillDismiss.and.resolveTo({ role: 'consented' });
      analytics.enableTracking.and.callFake(() => {
        expect(harness.stored().matomo_analytics).toBeTrue();
        return Promise.resolve();
      });

      const { target, event } = tapped(true);

      await harness.call('changeAnalytics', event);

      expect(target.focus).toHaveBeenCalled();
      expect(harness.stored().matomo_analytics).toBeTrue();
      expect(harness.stored().matomo_analytics_last_question).toBeGreaterThan(
        0,
      );
      expect(analytics.enableTracking).toHaveBeenCalledTimes(1);
      expect(announce).toHaveBeenCalledOnceWith(harness.t('ANALYTICS.ON'));
    });

    it('does not track a consent that could not be stored', async () => {
      await harness.render();
      harness.modal.onWillDismiss.and.resolveTo({ role: 'consented' });
      harness.db.failingWrites.add('SETTINGS');

      await harness.call('changeAnalytics', tapped(true).event);

      expect(analytics.enableTracking).not.toHaveBeenCalled();
      expect(announce).not.toHaveBeenCalled();
      expect(harness.stored().matomo_analytics).toBe(
        harness.initial.matomo_analytics,
      );
    });

    it('turns it off at once without a question and confirms it', async () => {
      harness.given({ matomo_analytics: true });
      await harness.render();

      await harness.call('changeAnalytics', tapped(false).event);

      expect(harness.modalCtrl.create).not.toHaveBeenCalled();
      expect(analytics.disableTracking).toHaveBeenCalledTimes(1);
      expect(harness.stored().matomo_analytics).toBeFalse();
      expect(harness.stored().matomo_analytics_last_question).toBeGreaterThan(
        0,
      );
      expect(showInfoToast).toHaveBeenCalledOnceWith('ANALYTICS.OFF');
    });

    it('stops tracking even when turning it off could not be stored', async () => {
      harness.given({ matomo_analytics: true });
      await harness.render();
      harness.db.failingWrites.add('SETTINGS');

      await harness.call('changeAnalytics', tapped(false).event);

      expect(analytics.disableTracking).toHaveBeenCalledTimes(1);
      expect(showInfoToast).not.toHaveBeenCalled();
      expect(harness.stored().matomo_analytics).toBeTrue();
    });
  });

  it('uses, tracks and stores another language', async () => {
    await harness.render();

    await harness.call('changeLanguage', 'de');

    expect(harness.stored().language).toBe('de');
    expect(analytics.trackEvent.calls.any()).toBeTrue();
    expect(uiHelper.setMomentLocale.calls.mostRecent().args).toEqual(['de']);
  });

  it('keeps the language when it could not be stored', async () => {
    await harness.render();
    harness.db.failingWrites.add('SETTINGS');
    uiHelper.setMomentLocale.calls.reset();

    await harness.call('changeLanguage', 'de');

    expect(uiHelper.setMomentLocale.calls.any()).toBeFalse();
  });

  describe('theme', () => {
    beforeEach(() => {
      harness.inputs = { group: 'darstellung' };
      harness.given({ theme_mode: THEME_MODE_ENUM.LIGHT });
      theme.adjustTheme.calls.reset();
    });

    function pills(): HTMLButtonElement[] {
      return [
        ...harness.element.querySelectorAll<HTMLButtonElement>(
          '[id="appearance.theme"] button',
        ),
      ];
    }

    it('shows the modes as pills in a named group, the stored one pressed', async () => {
      await harness.render();

      const group = harness.element.querySelector('[id="appearance.theme"]');
      expect(group?.getAttribute('role')).toBe('group');
      const nameId = group?.getAttribute('aria-labelledby') ?? '';
      expect(
        harness.element.querySelector(`[id="${nameId}"]`)?.textContent.trim(),
      ).toBe(harness.t('PAGE_SETTINGS_THEME_MODE'));
      expect(pills().map((each) => each.textContent.trim())).toEqual([
        harness.t('SETTINGS_THEME.LIGHT'),
        harness.t('SETTINGS_THEME.DARK'),
        harness.t('SETTINGS_THEME.DEVICE'),
      ]);
      expect(pills().map((each) => each.getAttribute('aria-pressed'))).toEqual([
        'true',
        'false',
        'false',
      ]);
    });

    it('stores a tapped mode, applies it and presses its pill', async () => {
      await harness.render();

      pills()[1].click();
      await until(() => theme.adjustTheme.calls.any());

      expect(harness.stored().theme_mode).toBe(THEME_MODE_ENUM.DARK);
      harness.fixture.detectChanges();
      expect(pills()[1].getAttribute('aria-pressed')).toBe('true');
    });

    it('leaves the stored mode alone when the pressed pill is tapped', async () => {
      await harness.render();

      await harness.call('changeTheme', THEME_MODE_ENUM.LIGHT);

      expect(theme.adjustTheme.calls.any()).toBeFalse();
    });
  });

  it('opens the fields at the beans from Beans and at the top from Brewing', async () => {
    const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(
      true,
    );
    for (const [group, key, extras] of [
      [
        'bohnen',
        'SETTINGS_ROW.BEAN_FIELDS',
        { queryParams: { focus: 'fields.beans' } },
      ],
      ['bruehen', 'SETTINGS_ROW.BREW_FIELDS', undefined],
    ] as const) {
      harness.inputs = { group };
      await harness.render();
      navigate.calls.reset();

      [...harness.element.querySelectorAll<HTMLElement>('ion-item')]
        .find((each) => each.textContent.includes(harness.t(key)))
        ?.click();

      expect(navigate)
        .withContext(group)
        .toHaveBeenCalledOnceWith(['/home/profile/fields'], extras);
      harness.fixture.destroy();
    }
  });

  describe('brew by weight webhook', () => {
    const row = () =>
      [...harness.element.querySelectorAll('ion-item')].find((each) =>
        each.textContent.includes(
          harness.t('PAGE_SETTINGS_BREW_BY_WEIGHT_WEBHOOK_SECTION'),
        ),
      );

    it('opens its own page from a row with its state', async () => {
      await harness.render();
      const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(
        true,
      );

      expect(row().textContent).toContain(harness.t('MILL_DETAIL_OFF'));
      expect(harness.element.querySelector('#webhook\\.active')).toBeNull();
      row().click();

      expect(navigate.calls.mostRecent().args[0]).toEqual([
        '/home/profile/settings/datenschutz/webhook',
      ]);
    });

    it('says when it is on', async () => {
      harness.given({
        brew_by_weight_webhook: {
          ...harness.initial.brew_by_weight_webhook,
          active: true,
        },
      });
      await harness.render();

      expect(row().textContent).toContain(harness.t('MILL_DETAIL_ON'));
    });
  });

  describe('brew location', () => {
    /** The plugin proxy cannot be spied on, so the section holds it. */
    function geolocation(
      permission: { location: string },
      requestPermissions: jasmine.Spy,
    ): jasmine.Spy {
      const checkPermissions = jasmine
        .createSpy('checkPermissions')
        .and.resolveTo(permission);
      Object.assign(harness.component, {
        geolocation: () =>
          Promise.resolve({
            Geolocation: { checkPermissions, requestPermissions },
          }),
      });
      return checkPermissions;
    }

    it('loads the plugin the permission is asked through', async () => {
      await harness.render();

      const { Geolocation } = await harness.component['geolocation']();

      expect(Geolocation).toBeDefined();
    });

    it('asks Android for the location once it is turned on', async () => {
      harness.platforms = ['android'];
      await harness.render();
      const request = jasmine.createSpy('requestPermissions').and.resolveTo({
        location: 'denied',
      });
      geolocation({ location: 'prompt' }, request);

      await harness.call('changeCoordinates', true);

      expect(harness.stored().track_brew_coordinates).toBeTrue();
      expect(request.calls.count()).toBe(1);
    });

    it('does not ask again once it is allowed', async () => {
      harness.platforms = ['android'];
      await harness.render();
      const request = jasmine.createSpy('requestPermissions');
      geolocation({ location: 'granted' }, request);

      await harness.call('changeCoordinates', true);

      expect(request.calls.any()).toBeFalse();
    });

    it('asks nothing elsewhere or when turned off', async () => {
      await harness.render();
      const check = geolocation({ location: 'prompt' }, jasmine.createSpy());

      await harness.call('changeCoordinates', true);
      harness.platforms = ['android'];
      await harness.call('changeCoordinates', false);

      expect(check.calls.any()).toBeFalse();
      expect(harness.stored().track_brew_coordinates).toBeFalse();
    });
  });

  describe('caffeine tracking', () => {
    function tapped(checked: boolean) {
      const target = { checked };
      return {
        target,
        event: {
          target,
          detail: { checked },
        } as unknown as ToggleCustomEvent,
      };
    }

    it('is offered only where Apple Health is available', async () => {
      const name = () => harness.t('SETTINGS_ROW.CAFFEINE');
      await harness.render();
      expect(harness.switch(name())).toBeUndefined();

      health.available = true;
      harness.fixture.destroy();
      await harness.render();
      expect(harness.switch(name())).toBeDefined();
    });

    it('turns on once writing caffeine is allowed', async () => {
      health.available = true;
      await harness.render();
      const { target, event } = tapped(true);

      await harness.call('changeCaffeineTracking', event);

      expect(target.checked).toBeFalse();
      expect(health.requests).toBe(1);
      expect(harness.stored().track_caffeine_consumption).toBeTrue();
    });

    it('stays off when the user declines in Health', async () => {
      health.available = true;
      health.grants = false;
      await harness.render();

      await harness.call('changeCaffeineTracking', tapped(true).event);

      expect(harness.stored().track_caffeine_consumption).toBeFalse();
    });

    it('asks Health nothing when the user says no in the app', async () => {
      health.available = true;
      harness.showConfirm.and.resolveTo('NO');
      await harness.render();

      await harness.call('changeCaffeineTracking', tapped(true).event);

      expect(health.requests).toBe(0);
      expect(harness.stored().track_caffeine_consumption).toBeFalse();
    });

    it('turns off without asking', async () => {
      harness.given({ track_caffeine_consumption: true });
      await harness.render();

      await harness.call('changeCaffeineTracking', tapped(false).event);

      expect(harness.showConfirm.calls.any()).toBeFalse();
      expect(harness.stored().track_caffeine_consumption).toBeFalse();
    });
  });
});
