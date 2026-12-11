import { provideZonelessChangeDetection, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { provideTranslateService } from '@ngx-translate/core';

import { Settings } from '../../../classes/settings/settings';
import { ShareService } from '../../../services/shareService/share-service.service';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { ProfilePane } from '../../profile/profile-pane';
import { InfoHelpComponent } from '../info-help.component';

describe('InfoHelpComponent', () => {
  let fixture: ComponentFixture<InfoHelpComponent>;
  let shareLogs: jasmine.Spy;
  let settings: ReturnType<typeof signal<Settings>>;

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function texts(selector: string): string[] {
    return [...element().querySelectorAll(selector)].map((each) =>
      each.textContent.replace(/\s+/g, ' ').trim(),
    );
  }

  beforeEach(async () => {
    shareLogs = jasmine.createSpy('shareLogs').and.resolveTo();
    settings = signal(new Settings());
    TestBed.configureTestingModule({
      imports: [InfoHelpComponent],
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        provideRouter([]),
        { provide: ShareService, useValue: { shareLogs } },
        { provide: SettingsStore, useValue: { settings } },
      ],
    });
    fixture = TestBed.createComponent(InfoHelpComponent);
    await fixture.whenStable();
  });

  it('groups help, the app and the legal texts under headings', () => {
    expect(texts('h2')).toEqual([
      'INFO_HELP.SECTION_HELP',
      'INFO_HELP.SECTION_APP',
      'INFO_HELP.SECTION_LEGAL',
    ]);
    // The name of each row: its first line, without the state under it.
    const names = [...element().querySelectorAll('ion-item ion-label')].map(
      (label) => label.firstChild.textContent.trim(),
    );
    expect(names).toEqual([
      'INFO_HELP.SUPPORT',
      'INFO_HELP.SHARE_LOGS',
      'NAV_LOGS',
      'INFO_HELP.ABOUT',
      'NAV_IMPRESSUM',
      'NAV_PRIVACY',
      'NAV_TERMS',
      'NAV_COOKIE',
      'NAV_LICENCES',
    ]);
  });

  it('says which device logs are on, or that all are off', async () => {
    const logsLine = () => texts('.bq-state')[1];
    expect(logsLine()).toBe('INFO_HELP.ALL_LOGS_STATE_OFF');

    const on = new Settings();
    on.scale_log = true;
    on.temperature_log = true;
    settings.set(on);
    await fixture.whenStable();

    expect(logsLine()).toBe(
      'PAGE_SETTINGS_TAB_BLUETOOTH_SCALE, PAGE_SETTINGS_TAB_BLUETOOTH_TEMPERATURE',
    );
  });

  it('shares the logs, which tells first what is in them', () => {
    const share = [...element().querySelectorAll('ion-item')][1];
    share.click();

    expect(shareLogs).toHaveBeenCalledTimes(1);
  });
});

describe('InfoHelpComponent beside the hub on a wide tablet', () => {
  it('opens the logs in the pane, as a button instead of a link', async () => {
    TestBed.configureTestingModule({
      imports: [InfoHelpComponent],
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        provideRouter([]),
        ProfilePane,
        { provide: ShareService, useValue: {} },
        {
          provide: SettingsStore,
          useValue: { settings: signal(new Settings()) },
        },
      ],
    });
    const fixture = TestBed.createComponent(InfoHelpComponent);
    await fixture.whenStable();
    const logs = [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>(
        'ion-item',
      ),
    ][2];

    expect(logs.getAttribute('href')).toBeNull();
    logs.click();

    expect(TestBed.inject(ProfilePane).target()).toEqual({
      page: 'logs',
      focus: undefined,
    });
  });
});
