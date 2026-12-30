import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import de from '../../../assets/i18n/de.json';
import en from '../../../assets/i18n/en.json';
import { UIHelper } from '../../../services/uiHelper';
import { WhatsNewListComponent } from '../whats-new-list.component';
import { ALL_VERSIONS_URL, VersionNews, WhatsNewNews } from '../whats-new-news';

/** Text as a reader gets it: whitespace collapsed, without the word joiner. */
function readable(element: Element | null | undefined): string {
  return (element?.textContent ?? '')
    .replace(/\u2060/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const NEWS: Record<string, VersionNews> = {
  '9.0.0': {
    version: '9.0.0',
    label: '9.0',
    topics: [
      { heading: 'Look', points: ['Calm cards', '<i>Home</i> first'] },
      { heading: 'Graph', points: ['Full screen'] },
    ],
  },
  '8.8.0': {
    version: '8.8.0',
    label: '8.8',
    topics: [{ heading: undefined, points: ['One thing'] }],
  },
};

for (const [language, texts] of [
  ['en', en],
  ['de', de],
] as const) {
  describe(`WhatsNewListComponent (${language})`, () => {
    let fixture: ComponentFixture<WhatsNewListComponent>;
    let openExternalWebpage: jasmine.Spy;
    let t: (key: string, params?: Record<string, unknown>) => string;

    beforeEach(async () => {
      openExternalWebpage = jasmine.createSpy('openExternalWebpage');
      TestBed.configureTestingModule({
        imports: [WhatsNewListComponent],
        providers: [
          provideTranslateService(),
          provideZonelessChangeDetection(),
          { provide: UIHelper, useValue: { openExternalWebpage } },
          {
            provide: WhatsNewNews,
            useValue: { news: (version: string) => NEWS[version] },
          },
        ],
      });
      const translate = TestBed.inject(TranslateService);
      translate.setTranslation(language, texts);
      translate.use(language);
      t = (key, params) => translate.instant(key, params) as string;
      fixture = TestBed.createComponent(WhatsNewListComponent);
      fixture.componentRef.setInput('versions', ['9.0.0', '8.8.0']);
      await fixture.whenStable();
    });

    function element(): HTMLElement {
      return fixture.nativeElement as HTMLElement;
    }

    function toggles(): HTMLButtonElement[] {
      return [...element().querySelectorAll<HTMLButtonElement>('h2 > button')];
    }

    it('opens the newest version and closes the older ones', () => {
      const [newest, older] = toggles();
      expect(readable(newest)).toBe(t('WHATS_NEW.VERSION', { version: '9.0' }));
      expect(newest.getAttribute('aria-expanded')).toBe('true');
      expect(newest.getAttribute('aria-controls')).toBe('whats-new-9-0-0');
      expect(element().querySelector('#whats-new-9-0-0')).not.toBeNull();
      // The closed one names how many topics it holds.
      expect(readable(older)).toBe(
        `${t('WHATS_NEW.VERSION', { version: '8.8' })}, ${t('WHATS_NEW.TOPICS_ONE', { count: 1 })}`,
      );
      expect(older.getAttribute('aria-expanded')).toBe('false');
      expect(older.getAttribute('aria-controls')).toBeNull();
    });

    it('shows each topic as a heading with its points', () => {
      expect(
        [...element().querySelectorAll('h3')].map((h) => readable(h)),
      ).toEqual(['Look', 'Graph']);
      const points = [...element().querySelectorAll('li')];
      expect(points.map((li) => readable(li))).toEqual([
        'Calm cards',
        'Home first',
        'Full screen',
      ]);
      expect(points[1].innerHTML).toBe('<i>Home</i> first');
      expect(readable(element().querySelector('h3 ~ ul ~ h3'))).toBe('Graph');
    });

    it('opens and closes a version by its button', async () => {
      const [newest, older] = toggles();
      older.click();
      await fixture.whenStable();
      expect(older.getAttribute('aria-expanded')).toBe('true');
      expect(readable(element().querySelector('#whats-new-8-8-0'))).toBe(
        'One thing',
      );

      newest.click();
      await fixture.whenStable();
      expect(newest.getAttribute('aria-expanded')).toBe('false');
      expect(element().querySelector('#whats-new-9-0-0')).toBeNull();
      expect(readable(newest)).toContain(
        t('WHATS_NEW.TOPICS_OTHER', { count: 2 }),
      );
    });

    it('opens every version on the website in the browser', () => {
      const link = element().querySelector<HTMLAnchorElement>('a');
      expect(readable(link)).toBe(
        `${t('WHATS_NEW.ALL_VERSIONS')} (${t('WHATS_NEW.OPENS_WEBSITE')})`,
      );
      expect(link.getAttribute('href')).toBe(ALL_VERSIONS_URL);
      const click = new MouseEvent('click', { cancelable: true });
      link.dispatchEvent(click);
      expect(click.defaultPrevented).toBeTrue();
      expect(openExternalWebpage).toHaveBeenCalledOnceWith(ALL_VERSIONS_URL);
    });
  });
}
