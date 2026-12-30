import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { Platform } from '@ionic/angular';

import { App } from '@capacitor/app';
import { AppWeb } from '@capacitor/app/dist/esm/web';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { UILog } from '../../../services/uiLog';
import { WEB_VERSION, WhatsNewNews } from '../whats-new-news';

describe('WhatsNewNews', () => {
  let platforms: string[];
  let logError: jasmine.Spy;

  function news(): WhatsNewNews {
    return TestBed.inject(WhatsNewNews);
  }

  beforeEach(async () => {
    // Capacitor loads the web plugin on the first call; later calls reach the spies at once.
    await App.getInfo().catch(() => undefined);
    platforms = [];
    logError = jasmine.createSpy('error');
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService({ fallbackLang: 'en' }),
        provideZonelessChangeDetection(),
        {
          provide: Platform,
          useValue: { is: (name: string) => platforms.includes(name) },
        },
        { provide: UILog, useValue: { error: logError } },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', {
      UPDATE_TEXT_TITLE_TITLE: {
        '8.9.0': { DESCRIPTION: ['<b>Only English</b>', 'Point'] },
        '8.10.0': {
          DESCRIPTION: ['<b>Ten</b>', 'Everywhere', '[IOS]On iOS'],
        },
        NOTE: 'not a version',
      },
    });
    translate.setTranslation('de', {
      UPDATE_TEXT_TITLE_TITLE: {
        '8.10.0': { DESCRIPTION: ['<b>Zehn</b>', 'Überall', '[IOS]Auf iOS'] },
        // Not translated yet: Lokalise leaves the lines empty.
        '8.9.0': { DESCRIPTION: ['', ''] },
        '8.8.0': { DESCRIPTION: ['<b>Acht</b>', 'Nur Deutsch'] },
      },
    });
    translate.use('de');
  });

  it('lists the versions of the app language and of English, the newest first', () => {
    expect(news().released()).toEqual(['8.10.0', '8.9.0', '8.8.0']);
  });

  it('gives the news for this platform in the app language', () => {
    platforms = ['ios'];
    expect(news().news('8.10.0')).toEqual({
      version: '8.10.0',
      label: '8.10',
      topics: [{ heading: 'Zehn', points: ['Überall', 'Auf iOS'] }],
    });
  });

  it('falls back to English where the app language has no news', () => {
    expect(news().news('8.9.0').topics).toEqual([
      { heading: 'Only English', points: ['Point'] },
    ]);
  });

  it('stands for the release of the tests in the browser', async () => {
    expect(await news().appVersion()).toBe(WEB_VERSION);
    expect(await news().upToApp()).toEqual(['8.8.0']);
  });

  it('asks the device for the version of the app', async () => {
    platforms = ['capacitor'];
    spyOn(AppWeb.prototype, 'getInfo').and.resolveTo({
      name: 'BeanConqueror',
      id: 'com.beanconqueror.app',
      version: '8.9.1',
      build: '1',
    });

    expect(await news().upToApp()).toEqual(['8.9.0', '8.8.0']);
  });

  it('shows no version when the device cannot name its own', async () => {
    platforms = ['capacitor'];
    spyOn(AppWeb.prototype, 'getInfo').and.rejectWith(new Error('No plugin'));

    expect(await news().upToApp()).toEqual([]);
    expect(logError).toHaveBeenCalled();
  });
});
