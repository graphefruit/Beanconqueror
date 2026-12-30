import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { provideTranslateService } from '@ngx-translate/core';

import { WhatsNewNews } from '../../../../popover/whats-new/whats-new-news';
import { UIHelper } from '../../../../services/uiHelper';
import { WhatsNewPageComponent } from '../whats-new.page';

describe('WhatsNewPageComponent', () => {
  it('lists every version up to the app, the newest open', async () => {
    TestBed.configureTestingModule({
      imports: [WhatsNewPageComponent],
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        provideRouter([]),
        { provide: UIHelper, useValue: {} },
        {
          provide: WhatsNewNews,
          useValue: {
            upToApp: () => Promise.resolve(['8.8.0', '8.7.0']),
            news: (version: string) => ({
              version,
              label: version,
              topics: [],
            }),
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(WhatsNewPageComponent);
    await fixture.whenStable();
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;

    expect(
      element.querySelector('app-header [role=heading]')?.textContent.trim(),
    ).toBe('WHATS_NEW.TITLE');
    const toggles = [...element.querySelectorAll('h2 > button')];
    expect(toggles.map((each) => each.getAttribute('aria-expanded'))).toEqual([
      'true',
      'false',
    ]);
  });
});
