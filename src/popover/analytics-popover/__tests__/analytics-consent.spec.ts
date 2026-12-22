import { TestBed } from '@angular/core/testing';

import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { FakeSettingsStore } from '../../../test-utils/fake-settings-store';
import { analyticsConsent, AnalyticsWrite } from '../analytics-consent';

describe('analyticsConsent', () => {
  let store: FakeSettingsStore;
  let steps: string[];
  let analytics: Record<'enableTracking' | 'disableTracking', jasmine.Spy>;
  let showMessage: jasmine.Spy;

  beforeEach(() => {
    store = new FakeSettingsStore();
    steps = [];
    analytics = {
      enableTracking: jasmine.createSpy('enableTracking').and.callFake(() => {
        steps.push('track');
        return Promise.resolve();
      }),
      disableTracking: jasmine
        .createSpy('disableTracking')
        .and.callFake(() => steps.push('stop')),
    };
    showMessage = jasmine.createSpy('showMessage').and.resolveTo();
    TestBed.configureTestingModule({
      providers: [
        { provide: SettingsStore, useValue: store },
        { provide: UIAnalytics, useValue: analytics },
        { provide: UIAlert, useValue: { showMessage } },
      ],
    });
  });

  function consent(write?: AnalyticsWrite) {
    return TestBed.runInInjectionContext(() => analyticsConsent(write));
  }

  it('stops tracking before a no is written, and stores it with the time', async () => {
    const write = jasmine.createSpy('write').and.callFake(() => {
      steps.push('write');
      return Promise.resolve(true);
    });

    expect(await consent(write)(false, 1700000000)).toBeTrue();

    expect(steps).toEqual(['stop', 'write']);
    expect(write).toHaveBeenCalledOnceWith({
      matomo_analytics: false,
      matomo_analytics_last_question: 1700000000,
    });
    expect(analytics.enableTracking).not.toHaveBeenCalled();
  });

  it('sends nothing before a yes is stored', async () => {
    let finish: (saved: boolean) => void = () => undefined;
    const write: AnalyticsWrite = () =>
      new Promise<boolean>((resolve) => (finish = resolve));

    const answered = consent(write)(true, 1700000000);
    await Promise.resolve();
    expect(analytics.enableTracking).not.toHaveBeenCalled();

    finish(true);
    expect(await answered).toBeTrue();
    expect(analytics.enableTracking).toHaveBeenCalledTimes(1);
  });

  it('does not track a yes whose write ends after a no given meanwhile', async () => {
    const writes: ((saved: boolean) => void)[] = [];
    const write: AnalyticsWrite = () =>
      new Promise<boolean>((resolve) => writes.push(resolve));
    const answer = consent(write);

    const yes = answer(true, 1);
    const no = answer(false, 2);
    writes[1](true);
    await no;
    writes[0](true);
    await yes;

    expect(analytics.disableTracking).toHaveBeenCalledTimes(1);
    expect(analytics.enableTracking).not.toHaveBeenCalled();
  });

  it('writes through the settings store and reports a failed yes without tracking', async () => {
    store.fail = true;

    expect(await consent()(true)).toBeFalse();

    expect(store.writes).toEqual([{ matomo_analytics: true }]);
    expect(analytics.enableTracking).not.toHaveBeenCalled();
    expect(showMessage).toHaveBeenCalledOnceWith(
      'STORAGE_SAVE_FAILED',
      undefined,
      undefined,
      true,
    );
  });

  it('keeps tracking off when a no could not be stored', async () => {
    store.fail = true;

    expect(await consent()(false, 1)).toBeFalse();

    expect(analytics.disableTracking).toHaveBeenCalledTimes(1);
    expect(analytics.enableTracking).not.toHaveBeenCalled();
  });
});
