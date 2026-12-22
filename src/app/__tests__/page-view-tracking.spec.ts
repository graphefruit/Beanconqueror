import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';

import { AlertController } from '@ionic/angular';

import { TranslateService } from '@ngx-translate/core';

import { Settings } from '../../classes/settings/settings';
import { UIAlert } from '../../services/uiAlert';
import { UIAnalytics } from '../../services/uiAnalytics';
import { UIHelper } from '../../services/uiHelper';
import { UILog } from '../../services/uiLog';
import { UISettingsStorage } from '../../services/uiSettingsStorage';
import { AppComponent } from '../app.component';

const MILL = 'f47ac10b-58cc-4372-a567-0e02b2c3d479';

/** A page is reported twice: with its title by the app, with its address by the analytics. */
describe('The page views of the app', () => {
  const scope = window as unknown as { Matomo?: unknown };
  let matomo: unknown;
  let trackPageView: jasmine.Spy;
  let settings: Settings;
  let logged: string[];

  beforeEach(() => {
    matomo = scope.Matomo;
    trackPageView = jasmine.createSpy('trackPageView');
    scope.Matomo = {
      getTracker: () => ({
        trackPageView,
        requireConsent: () => undefined,
        setConsentGiven: () => undefined,
        setCustomDimension: () => undefined,
        setCustomUrl: () => undefined,
        setDocumentTitle: () => undefined,
        setReferrerUrl: () => undefined,
        setUserId: () => undefined,
      }),
    };
    settings = new Settings();
    logged = [];
    const log = (text: string) => logged.push(text);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: '**', children: [] }]),
        {
          provide: UISettingsStorage,
          useValue: {
            storageReady: () => Promise.resolve(),
            getSettings: () => settings,
            saveSettings: () => Promise.resolve(),
          },
        },
        {
          provide: UILog,
          useValue: { log, info: log, warn: log, error: log },
        },
        { provide: AlertController, useValue: {} },
        { provide: TranslateService, useValue: {} },
        { provide: UIAlert, useValue: {} },
        { provide: UIHelper, useValue: {} },
      ],
    });
  });

  afterEach(() => {
    if (matomo === undefined) {
      delete scope.Matomo;
    } else {
      scope.Matomo = matomo;
    }
  });

  async function open(consent: boolean, ...addresses: string[]) {
    settings.matomo_analytics = consent;
    const uiAnalytics = TestBed.inject(UIAnalytics);
    await uiAnalytics.initializeTracking();
    for (const address of addresses) {
      uiAnalytics.trackPage(
        AppComponent.prototype['getPageNameFromUrl'](address),
      );
      await TestBed.inject(Router).navigateByUrl(address);
    }
  }

  it('keep both names they have in the reports', async () => {
    await open(true, '/home/dashboard', '/helper/brew-ratio');

    expect(trackPageView.calls.allArgs()).toEqual([
      ['Home - Dashboard'],
      ['/home/dashboard'],
      ['Helper - Brew Ratio'],
      ['/helper/brew-ratio'],
    ]);
  });

  it('carry no id of an entry, so all grinders count as one page', async () => {
    await open(
      true,
      `/home/profile/mills/${MILL}`,
      `/baristamode/barista?preparation=${MILL}`,
    );

    expect(trackPageView.calls.allArgs()).toEqual([
      ['Home - Profile - Mills - :uuid'],
      ['/home/profile/mills/:uuid'],
      ['Baristamode - Barista'],
      ['/baristamode/barista?preparation=:uuid'],
    ]);
  });

  for (const consent of [true, false]) {
    it(`leave no id of an entry in the log (${consent ? 'with' : 'without'} consent)`, async () => {
      await open(consent, `/home/profile/mills/${MILL}`);

      expect(logged.filter((text) => text.includes(':uuid')).length).toBe(2);
      expect(logged.join()).not.toMatch(/58cc.4372/);
      expect(trackPageView).toHaveBeenCalledTimes(consent ? 2 : 0);
    });
  }
});
