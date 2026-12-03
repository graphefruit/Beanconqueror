import { provideRouter } from '@angular/router';

import { CheckboxCustomEvent } from '@ionic/angular';

import { StorageClass } from '../../../../classes/storageClass';
import { THEME_MODE_ENUM } from '../../../../enums/settings/themeMode';
import { CurrencyService } from '../../../../services/currencyService/currency.service';
import { HEALTH_PORT } from '../../../../services/ports/health-port';
import { ThemeService } from '../../../../services/theme/theme.service';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIBeanStorage } from '../../../../services/uiBeanStorage';
import { UIBrewStorage } from '../../../../services/uiBrewStorage';
import { UIHealthKit } from '../../../../services/uiHealthKit';
import { UIHelper } from '../../../../services/uiHelper';
import { FakeHealthPort } from '../../../../test-utils/fake-health-port';
import {
  nameOf,
  SectionHarness,
  until,
} from '../../../../test-utils/settings-section-harness';
import { SettingsGeneralComponent } from '../settings-general.component';

describe('SettingsGeneralComponent', () => {
  let harness: SectionHarness<SettingsGeneralComponent>;
  let health: FakeHealthPort;
  let brews: { rating: number }[];
  let beans: { rating: number }[];
  const analytics = jasmine.createSpyObj<UIAnalytics>('UIAnalytics', [
    'trackEvent',
  ]);
  const uiHelper = jasmine.createSpyObj<UIHelper>('UIHelper', [
    'setMomentLocale',
  ]);
  const theme = jasmine.createSpyObj<ThemeService>('ThemeService', {
    adjustTheme: Promise.resolve(),
  });

  beforeEach(() => {
    health = new FakeHealthPort();
    health.available = false;
    brews = [];
    beans = [];
    harness = new SectionHarness(SettingsGeneralComponent, [
      provideRouter([]),
      { provide: CurrencyService, useValue: { getCurrencies: () => ({}) } },
      { provide: UIAnalytics, useValue: analytics },
      { provide: UIHelper, useValue: uiHelper },
      { provide: ThemeService, useValue: theme },
      { provide: UIBrewStorage, useValue: { getAllEntries: () => brews } },
      { provide: UIBeanStorage, useValue: { getAllEntries: () => beans } },
      UIHealthKit,
      { provide: HEALTH_PORT, useFactory: () => health },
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
      ['bruehen', 'PAGE_SETTINGS_BREW_RATING_STEPS'],
      ['bohnen', 'PAGE_SETTINGS_CURRENCY'],
      ['allgemein', 'PAGE_SETTINGS_LANGUAGE'],
      ['darstellung', 'PAGE_SETTINGS_THEME_MODE'],
    ] as const) {
      harness.inputs = { group };
      const page = await harness.render();
      const labels = [...page.querySelectorAll('[slot="label"]')].map((each) =>
        each.textContent.trim(),
      );
      expect(labels).withContext(group).toContain(harness.t(key));
      expect(labels.length).withContext(group).toBeLessThanOrEqual(3);
      harness.fixture.destroy();
    }
  });

  for (const language of ['en', 'de'] as const) {
    describe(language, () => {
      it('makes analytics one checkbox that says it opens a question', async () => {
        await harness.render(language);
        const name = harness.t('PAGE_SETTINGS_ANALYTICS_INFORMATION');

        const checkbox = harness.checkbox(name);
        expect(checkbox).toBeDefined();
        expect(description(checkbox)).toBe(harness.t('A11Y.OPENS_QUESTION'));
        expect(checkbox.hasAttribute('aria-haspopup')).toBeFalse();
        expect(checkbox.getAttribute('aria-checked')).toBe('false');
      });

      it('names checkboxes by their title and describes them by their explanation', async () => {
        await harness.render(language);

        const coordinates = harness.checkbox(
          harness.t('PAGE_SETTINGS_TRACK_BREW_COORDINATES'),
        );
        expect(description(coordinates)).toBe(
          harness.t('PAGE_SETTINGS_TRACK_BREW_COORDINATES_DESCRIPTION'),
        );
        for (const each of harness.checkboxes()) {
          const name = each.getAttribute('aria-label') ?? '';
          expect(name.length).withContext(name).toBeLessThanOrEqual(80);
        }
      });

      it('makes an info icon a button named after its topic that opens by keyboard', async () => {
        harness.inputs = { group: 'daten' };
        await harness.render(language);
        const name = harness.t('A11Y.MORE_INFORMATION_ABOUT', {
          topic: harness.t('PAGE_SETTINGS_IMAGE_QUALITY'),
        });

        const info = [
          ...harness.element.querySelectorAll<HTMLElement>('[role="button"]'),
        ].filter((each) => nameOf(each) === name);
        expect(info.length).toBe(1);
        for (const key of ['Enter', ' ']) {
          harness.showMessage.calls.reset();
          info[0].dispatchEvent(
            new KeyboardEvent('keydown', { key, cancelable: true }),
          );
          expect(harness.showMessage.calls.allArgs())
            .withContext(key)
            .toEqual([[harness.t('PAGE_SETTINGS_IMAGE_QUALITY_TOOLTIP')]]);
        }
      });
    });
  }

  it('switches a settings checkbox on and off and stores it', async () => {
    harness.inputs = { group: 'bruehen' };
    await harness.render();
    const fastRepeat = harness.checkbox(harness.t('PAGE_SETTINGS_FAST_REPEAT'));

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
    const fastRepeat = harness.checkbox(harness.t('PAGE_SETTINGS_FAST_REPEAT'));

    await harness.tap(fastRepeat);
    await until(() => StorageClass.getMessagesShown() > shown);
    await harness.settle();

    expect(StorageClass.getMessagesShown()).toBe(shown + 1);
    expect(harness.showMessage.calls.any()).toBeFalse();
    expect(harness.stored().fast_brew_repeat).toBeFalse();
    expect(fastRepeat.getAttribute('aria-checked')).toBe('false');
  });

  it('only asks about analytics and keeps the checkbox as stored', async () => {
    await harness.render();
    const target = { checked: true };

    await harness.call('askAboutAnalytics', { target });

    expect(target.checked).toBeFalse();
    expect(harness.modalCtrl.create.calls.count()).toBe(1);
    expect(harness.stored().matomo_analytics).toBe(
      harness.initial.matomo_analytics,
    );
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

  it('stores the theme and then applies it', async () => {
    await harness.render();

    await harness.call('changeTheme', THEME_MODE_ENUM.DARK);

    expect(harness.stored().theme_mode).toBe(THEME_MODE_ENUM.DARK);
    expect(theme.adjustTheme.calls.any()).toBeTrue();
  });

  describe('after a new highest rating', () => {
    beforeEach(async () => {
      await harness.render();
      jasmine.clock().install();
    });

    afterEach(() => {
      jasmine.clock().uninstall();
    });

    it('tells when brews are hidden', () => {
      brews = [{ rating: 50 }];
      beans = [{ rating: 3 }];

      harness.call('warnAboutHiddenBrews');
      harness.call('warnAboutHiddenBeans');
      jasmine.clock().tick(500);

      expect(harness.showMessage.calls.allArgs()).toEqual([
        [
          'PAGE_SETTINGS_BREW_RATING_CHANGED_BREWS_NOT_VISIBLE',
          'CARE',
          'CLOSE',
          true,
        ],
      ]);
    });

    it('tells when beans are hidden', () => {
      beans = [{ rating: 50 }];

      harness.call('warnAboutHiddenBeans');
      jasmine.clock().tick(500);

      expect(harness.showMessage.calls.mostRecent().args).toEqual([
        'PAGE_SETTINGS_BEAN_RATING_CHANGED_BEANS_NOT_VISIBLE',
        'CARE',
        'CLOSE',
        true,
      ]);
    });

    it('tells nothing once the page has closed', () => {
      brews = [{ rating: 50 }];
      beans = [{ rating: 50 }];

      harness.call('warnAboutHiddenBrews');
      harness.call('warnAboutHiddenBeans');
      harness.fixture.destroy();
      jasmine.clock().tick(500);

      expect(harness.showMessage).not.toHaveBeenCalled();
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
        geolocation: { checkPermissions, requestPermissions },
      });
      return checkPermissions;
    }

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
        } as unknown as CheckboxCustomEvent,
      };
    }

    it('is offered only where Apple Health is available', async () => {
      const name = () => harness.t('PAGE_SETTINGS_TRACK_CAFFEINE_CONSUMPTION');
      await harness.render();
      expect(harness.checkbox(name())).toBeUndefined();

      health.available = true;
      harness.fixture.destroy();
      await harness.render();
      expect(harness.checkbox(name())).toBeDefined();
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
