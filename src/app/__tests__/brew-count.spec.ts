import { TestBed } from '@angular/core/testing';

import { ModalController, Platform } from '@ionic/angular';

import { Settings } from '../../classes/settings/settings';
import TrackContentImpression from '../../data/tracking/trackContentImpression/trackContentImpression';
import { PleaseActivateAnalyticsPopoverComponent } from '../../popover/please-activate-analytics-popover/please-activate-analytics-popover.component';
import { UIAlert } from '../../services/uiAlert';
import { UIAnalytics } from '../../services/uiAnalytics';
import { UIBeanStorage } from '../../services/uiBeanStorage';
import { UIBrewStorage } from '../../services/uiBrewStorage';
import { SettingsStore } from '../../stores/settings/settings.store';
import { FakeSettingsStore } from '../../test-utils/fake-settings-store';
import { AppComponent } from '../app.component';

/** Brews counted from the stored entries; building the instances fails. */
function brewStorage(_count: number) {
  return {
    getRawEntries: (): object[] => Array.from({ length: _count }, () => ({})),
    getAllEntries: jasmine
      .createSpy('getAllEntries')
      .and.throwError('builds every brew'),
  };
}

interface StartChecks {
  __checkPleaseActivateAnalyticsPage: () => Promise<void>;
  initialDataTrackings: () => Promise<void>;
}

function appComponent(_settings: Settings, _brews: number) {
  const create = jasmine.createSpy('create').and.resolveTo({
    present: () => Promise.resolve(),
    onWillDismiss: () => Promise.resolve(),
  });
  const trackBulkContentImpressions = jasmine
    .createSpy('trackBulkContentImpressions')
    .and.resolveTo(false);
  const none = { getAllEntries: () => [], getRawEntries: () => [] };
  const component = Object.assign(Object.create(AppComponent.prototype), {
    uiSettingsStorage: { getSettings: () => _settings },
    uiBrewStorage: brewStorage(_brews),
    uiBeanStorage: none,
    uiMillStorage: none,
    uiPreparationStorage: none,
    uiWaterStorage: none,
    uiAlert: {
      showLoadingSpinner: () => Promise.resolve(),
      hideLoadingSpinner: () => Promise.resolve(),
    },
    uiAnalytics: { trackBulkContentImpressions },
    uiLog: { error: jasmine.createSpy('error') },
    modalCtrl: { create },
  }) as StartChecks;
  const brewsCount = () =>
    (
      trackBulkContentImpressions.calls.mostRecent().args[0] as {
        contentName: string;
        contentPiece: string;
      }[]
    ).find(
      (_impression) =>
        _impression.contentName ===
        TrackContentImpression.STATISTICS_BREWS_COUNT,
    )?.contentPiece;
  return { component, create, brewsCount };
}

describe('Brew count at the start', () => {
  it('asks to activate analytics from 100 brews on', async () => {
    const settings = new Settings();
    settings.matomo_analytics = false;
    settings.matomo_analytics_last_question = 0;

    const few = appComponent(settings, 99);
    await few.component.__checkPleaseActivateAnalyticsPage();
    expect(few.create).not.toHaveBeenCalled();

    const many = appComponent(settings, 100);
    await many.component.__checkPleaseActivateAnalyticsPage();
    expect(many.create).toHaveBeenCalledTimes(1);
  });

  it('tracks the brew count once after activating analytics', async () => {
    const settings = new Settings();
    settings.matomo_analytics = true;
    settings.matomo_initial_data_tracked = false;
    const { component, brewsCount } = appComponent(settings, 3);

    await component.initialDataTrackings();

    expect(brewsCount()).toBe('3');
  });

  it('tracks the brew count on later starts', async () => {
    jasmine.clock().install();
    try {
      const settings = new Settings();
      settings.matomo_analytics = true;
      settings.matomo_initial_data_tracked = true;
      const { component, brewsCount } = appComponent(settings, 7);

      await component.initialDataTrackings();
      jasmine.clock().tick(5000);

      expect(brewsCount()).toBe('7');
    } finally {
      jasmine.clock().uninstall();
    }
  });

  it('shows the brew count in the analytics popover', () => {
    TestBed.configureTestingModule({
      providers: [
        { provide: UIBrewStorage, useValue: brewStorage(42) },
        { provide: UIBeanStorage, useValue: { getRawEntries: () => [{}] } },
        { provide: SettingsStore, useValue: new FakeSettingsStore() },
        ...[ModalController, Platform, UIAnalytics, UIAlert].map((provide) => ({
          provide,
          useValue: {},
        })),
      ],
    });

    const popover = TestBed.runInInjectionContext(
      () => new PleaseActivateAnalyticsPopoverComponent(),
    );

    expect(popover.brewsCount).toBe(42);
    expect(popover.beansCount).toBe(1);
  });
});
