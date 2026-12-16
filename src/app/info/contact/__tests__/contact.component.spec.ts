import {
  CUSTOM_ELEMENTS_SCHEMA,
  provideZonelessChangeDetection,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { NavController, Platform } from '@ionic/angular';

import { AppLauncher } from '@capacitor/app-launcher';
import { AppLauncherWeb } from '@capacitor/app-launcher/dist/esm/web';
import { provideTranslateService } from '@ngx-translate/core';

import { ShareService } from '../../../../services/shareService/share-service.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIHelper } from '../../../../services/uiHelper';
import { UILog } from '../../../../services/uiLog';
import { ContactComponent } from '../contact.component';

describe('ContactComponent', () => {
  let fixture: ComponentFixture<ContactComponent>;
  let shareLogs: jasmine.Spy;
  let openExternalWebpage: jasmine.Spy;
  let trackEvent: jasmine.Spy;
  let showMessage: jasmine.Spy;
  let logError: jasmine.Spy;

  beforeEach(async () => {
    // Capacitor loads the web plugin on the first call; later calls reach the spies at once.
    await AppLauncher.canOpenUrl({ url: 'mailto:' });
    showMessage = jasmine.createSpy('showMessage').and.resolveTo();
    logError = jasmine.createSpy('error');
    shareLogs = jasmine.createSpy('shareLogs').and.resolveTo();
    openExternalWebpage = jasmine.createSpy('openExternalWebpage');
    trackEvent = jasmine.createSpy('trackEvent');
    TestBed.configureTestingModule({
      imports: [ContactComponent],
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        { provide: NavController, useValue: {} },
        { provide: ShareService, useValue: { shareLogs } },
        { provide: UIHelper, useValue: { openExternalWebpage } },
        { provide: UIAnalytics, useValue: { trackEvent } },
        { provide: UIAlert, useValue: { showMessage } },
        { provide: UILog, useValue: { error: logError } },
        { provide: Platform, useValue: { is: () => false } },
      ],
    });
    TestBed.overrideComponent(ContactComponent, {
      add: { schemas: [CUSTOM_ELEMENTS_SCHEMA] },
    });
    fixture = TestBed.createComponent(ContactComponent);
    await fixture.whenStable();
  });

  /** The rows in the order of the page, by the text of their action. */
  function row(text: string): HTMLElement {
    return [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>(
        'ion-item',
      ),
    ].find((item) => item.textContent.includes(text));
  }

  it('shares the logs, which says first what is in them', () => {
    row('INFO_HELP.SHARE_LOGS').click();

    expect(shareLogs).toHaveBeenCalledOnceWith();
  });

  for (const [text, url, action] of [
    ['Discord', 'https://discord.gg/vDzA5dZjG8', 'DISCORD'],
    ['INFO_HELP.HELP_WEBSITE', 'https://beanconqueror.com', 'WEBSITE'],
    [
      'INFO_HELP.REPORT_GITHUB',
      'https://github.com/graphefruit/Beanconqueror/issues',
      'GITHUB',
    ],
  ]) {
    it(`opens ${url} in the browser and counts the link`, () => {
      row(text).click();

      expect(openExternalWebpage).toHaveBeenCalledOnceWith(url);
      expect(trackEvent).toHaveBeenCalledOnceWith('LINK', action);
    });
  }

  it('writes to the support from the mail app, the version in the subject', async () => {
    const openUrl = spyOn(AppLauncherWeb.prototype, 'openUrl').and.resolveTo({
      completed: true,
    });

    row('INFO_HELP.EMAIL_SUPPORT').click();
    await fixture.whenStable();

    expect(openUrl).toHaveBeenCalledOnceWith({
      url: 'mailto:info@beanconqueror.com?subject=BeanConqueror',
    });
    expect(showMessage).not.toHaveBeenCalled();
  });

  it('says where to write when no mail app opens', async () => {
    spyOn(AppLauncherWeb.prototype, 'openUrl').and.rejectWith(
      new Error('No activity'),
    );

    await fixture.componentInstance.mailSupport();

    expect(logError).toHaveBeenCalled();
    expect(showMessage).toHaveBeenCalledOnceWith(
      'INFO_HELP.EMAIL_SUPPORT_FAILED',
      undefined,
      undefined,
      true,
    );
  });
});
