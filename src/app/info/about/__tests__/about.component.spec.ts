import {
  CUSTOM_ELEMENTS_SCHEMA,
  provideZonelessChangeDetection,
  signal,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { NavController, Platform } from '@ionic/angular';

import { App, AppInfo } from '@capacitor/app';
import { AppWeb } from '@capacitor/app/dist/esm/web';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { ISettings } from '../../../../interfaces/settings/iSettings';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIHelper } from '../../../../services/uiHelper';
import { UILog } from '../../../../services/uiLog';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { AboutComponent } from '../about.component';

describe('AboutComponent', () => {
  let settings: ReturnType<typeof signal<Partial<ISettings>>>;
  let onDevice: boolean;
  let logError: jasmine.Spy;
  let copyToClipboard: jasmine.Spy;
  let openExternalWebpage: jasmine.Spy;

  beforeEach(async () => {
    // Capacitor loads the web plugin on the first call; later calls reach the spies at once.
    await App.getInfo().catch(() => undefined);
    onDevice = true;
    settings = signal({ matomo_analytics: false, matomo_analytics_id: '' });
    logError = jasmine.createSpy('error');
    copyToClipboard = jasmine.createSpy('copyToClipboard').and.resolveTo();
    openExternalWebpage = jasmine.createSpy('openExternalWebpage');
    TestBed.configureTestingModule({
      imports: [AboutComponent],
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        provideRouter([]),
        {
          provide: UIHelper,
          useValue: { copyToClipboard, openExternalWebpage },
        },
        { provide: UIAnalytics, useValue: { trackEvent: () => undefined } },
        { provide: Platform, useValue: { is: () => onDevice } },
        { provide: NavController, useValue: {} },
        { provide: SettingsStore, useValue: { settings } },
        { provide: UILog, useValue: { error: logError } },
      ],
    });
    TestBed.overrideComponent(AboutComponent, {
      add: { schemas: [CUSTOM_ELEMENTS_SCHEMA] },
    });
    TestBed.inject(TranslateService).setTranslation('en', {
      PAGE_ABOUT_APP_VERSION: 'App Version',
      PAGE_ABOUT_NO_VERSION_AVAILABLE: 'No Version Available',
      ANALYTICS_INFORMATION_ABOUT: 'Id {{analyticsId}}',
      INFO_HELP: {
        BUILD: 'Build {{build}} · {{system}}',
        COPY_VERSION: 'Copy version',
      },
    });
    TestBed.inject(TranslateService).use('en');
  });

  /** Lets the promises started by the page end. */
  function settled(): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve));
  }

  async function shown(): Promise<string> {
    const fixture: ComponentFixture<AboutComponent> =
      TestBed.createComponent(AboutComponent);
    await settled();
    await fixture.whenStable();
    return (fixture.nativeElement as HTMLElement).textContent;
  }

  it('shows the app version once the device has named it', async () => {
    let name: (info: AppInfo) => void;
    spyOn(AppWeb.prototype, 'getInfo').and.returnValue(
      new Promise((resolve) => (name = resolve)),
    );
    const fixture = TestBed.createComponent(AboutComponent);
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('No Version Available');

    name({ name: 'BeanConqueror', id: 'app', build: '1', version: '8.8.0' });
    await settled();
    await fixture.whenStable();

    expect(fixture.nativeElement.textContent).toContain('App Version: 8.8.0');
    expect(fixture.nativeElement.textContent).not.toContain(
      'No Version Available',
    );
  });

  it('names build and system, and copies the version for a message to the support', async () => {
    spyOn(AppWeb.prototype, 'getInfo').and.resolveTo({
      name: 'BeanConqueror',
      id: 'app',
      build: '42',
      version: '8.8.0',
    });
    const fixture = TestBed.createComponent(AboutComponent);
    await settled();
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.textContent).toContain('Build 42 · ');

    const copy = [...element.querySelectorAll('ion-item')].find((item) =>
      item.textContent.includes('Copy version'),
    );
    copy.click();

    expect(copyToClipboard).toHaveBeenCalledOnceWith(
      jasmine.stringMatching(/^BeanConqueror 8\.8\.0 \(42\) · /),
    );
  });

  it('offers no copy without a version', async () => {
    onDevice = false;

    expect(await shown()).not.toContain('Copy version');
  });

  it('opens the contributors on GitHub', () => {
    const fixture = TestBed.createComponent(AboutComponent);

    fixture.componentInstance.openContributors();

    expect(openExternalWebpage).toHaveBeenCalledOnceWith(
      'https://github.com/graphefruit/Beanconqueror/graphs/contributors',
    );
  });

  it('names no version and logs why when the device cannot name it', async () => {
    spyOn(AppWeb.prototype, 'getInfo').and.rejectWith(new Error('No plugin'));

    expect(await shown()).toContain('No Version Available');
    expect(logError).toHaveBeenCalled();
  });

  it('names no version in the browser without asking for it', async () => {
    onDevice = false;
    const getInfo = spyOn(AppWeb.prototype, 'getInfo');

    expect(await shown()).toContain('No Version Available');
    expect(getInfo).not.toHaveBeenCalled();
  });

  it('names the analytics id only while analytics is on', async () => {
    onDevice = false;
    const fixture = TestBed.createComponent(AboutComponent);
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).not.toContain('Id ');

    settings.set({ matomo_analytics: true, matomo_analytics_id: 'id-1' });
    await fixture.whenStable();

    expect(fixture.nativeElement.textContent).toContain('Id id-1');
  });
});
