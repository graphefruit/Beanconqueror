import {
  CUSTOM_ELEMENTS_SCHEMA,
  provideZonelessChangeDetection,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { NavController } from '@ionic/angular';

import { TranslateModule } from '@ngx-translate/core';

import { ShareService } from '../../../../services/shareService/share-service.service';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIHelper } from '../../../../services/uiHelper';
import { ContactComponent } from '../contact.component';

describe('ContactComponent', () => {
  let fixture: ComponentFixture<ContactComponent>;
  let shareLogs: jasmine.Spy;
  let openExternalWebpage: jasmine.Spy;
  let trackEvent: jasmine.Spy;

  beforeEach(async () => {
    shareLogs = jasmine.createSpy('shareLogs').and.resolveTo();
    openExternalWebpage = jasmine.createSpy('openExternalWebpage');
    trackEvent = jasmine.createSpy('trackEvent');
    TestBed.configureTestingModule({
      imports: [ContactComponent, TranslateModule.forRoot()],
      providers: [
        provideZonelessChangeDetection(),
        { provide: NavController, useValue: {} },
        { provide: ShareService, useValue: { shareLogs } },
        { provide: UIHelper, useValue: { openExternalWebpage } },
        { provide: UIAnalytics, useValue: { trackEvent } },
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
});
