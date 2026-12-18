import { Settings } from '../../classes/settings/settings';
import { AppComponent } from '../app.component';

interface CountingApp {
  __checkPleaseActivateAnalyticsPage: () => Promise<void>;
  initialDataTrackings: () => Promise<void>;
}

/** A storage that only counts: building the instances is not allowed. */
function countOnlyStorage(_count: number) {
  return {
    getRawEntries: () => new Array<unknown>(_count).fill({}),
    getAllEntries: jasmine
      .createSpy('getAllEntries')
      .and.throwError('builds every instance'),
  };
}

function app(_settings: Partial<Settings>, _brews: number, _beans: number) {
  const settings = Object.assign(new Settings(), _settings);
  const modal = {
    present: jasmine.createSpy('present').and.resolveTo(),
    onWillDismiss: jasmine.createSpy('onWillDismiss').and.resolveTo({}),
  };
  const fakes = {
    uiSettingsStorage: { getSettings: () => settings },
    uiBrewStorage: countOnlyStorage(_brews),
    uiBeanStorage: countOnlyStorage(_beans),
    modalCtrl: { create: jasmine.createSpy('create').and.resolveTo(modal) },
    uiAnalytics: {
      trackBulkContentImpressions: jasmine
        .createSpy('trackBulkContentImpressions')
        .and.resolveTo(false),
    },
  };
  const component = Object.assign(
    Object.create(AppComponent.prototype),
    fakes,
  ) as CountingApp;
  return { component, fakes };
}

describe('AppComponent entry counts', () => {
  it('asks for analytics from 100 stored brews without building them', async () => {
    const { component, fakes } = app({ matomo_analytics: false }, 100, 0);

    await component.__checkPleaseActivateAnalyticsPage();

    expect(fakes.modalCtrl.create).toHaveBeenCalledOnceWith(
      jasmine.objectContaining({ componentProps: { beans: 0, brews: 100 } }),
    );
    expect(fakes.uiBrewStorage.getAllEntries).not.toHaveBeenCalled();
    expect(fakes.uiBeanStorage.getAllEntries).not.toHaveBeenCalled();
  });

  it('does not ask below 100 brews and 20 beans', async () => {
    const { component, fakes } = app({ matomo_analytics: false }, 99, 19);

    await component.__checkPleaseActivateAnalyticsPage();

    expect(fakes.modalCtrl.create).not.toHaveBeenCalled();
  });

  it('tracks the counts later without building the instances', async () => {
    jasmine.clock().install();
    try {
      const { component, fakes } = app(
        { matomo_analytics: true, matomo_initial_data_tracked: true },
        30000,
        7,
      );

      await component.initialDataTrackings();
      jasmine.clock().tick(5000);

      expect(
        fakes.uiAnalytics.trackBulkContentImpressions,
      ).toHaveBeenCalledOnceWith([
        jasmine.objectContaining({ contentPiece: '30000' }),
        jasmine.objectContaining({ contentPiece: '7' }),
      ]);
      expect(fakes.uiBrewStorage.getAllEntries).not.toHaveBeenCalled();
      expect(fakes.uiBeanStorage.getAllEntries).not.toHaveBeenCalled();
    } finally {
      jasmine.clock().uninstall();
    }
  });
});
