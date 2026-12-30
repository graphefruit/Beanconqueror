import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { register, type SwiperContainer } from 'swiper/element/bundle';

import de from '../../../assets/i18n/de.json';
import en from '../../../assets/i18n/en.json';
import { CurrencyService } from '../../../services/currencyService/currency.service';
import { UnwrappedStats } from '../../../stores/brews/unwrapped-rules';
import { UnwrappedModalComponent } from '../unwrapped-modal.component';

// The app registers Swiper's elements once at its start (AppComponent).
register();

const STATS: UnwrappedStats = {
  year: 2026,
  totalBeans: 4,
  totalWeight: 1000,
  topCountries: [{ country: 'Kenya', count: 2 }],
  topRoasters: [{ roaster: 'Roastery North', count: 3 }],
  favoriteRoast: '',
  averageRating: 3.5,
  mostExpensiveBean: { name: 'Kenya Peaberry', costPerKg: 120 },
  topProcessingMethods: [{ method: 'Washed', count: 3 }],
  topVarieties: [{ variety: 'SL28', count: 2 }],
  topPreparations: [{ preparation: 'V60', count: 5 }],
  topGrinders: [{ grinder: 'Hand grinder', count: 4 }],
  totalCost: 66.5,
  totalBrews: 7,
  totalCaffeine: 1000,
  averageBrewsPerDay: 1.2,
  mostActiveDay: { date: '2026-03-10T08:00:00Z', count: 2 },
  mostActiveHour: { hour: 9, count: 3 },
  mostUsedBean: null,
  bestRatedBean: {
    name: 'Brazil Santos',
    rating: 4,
    roaster: 'Roastery South',
  },
};

describe('UnwrappedModalComponent', () => {
  let modal: jasmine.SpyObj<ModalController>;

  beforeEach(() => {
    modal = jasmine.createSpyObj<ModalController>('ModalController', {
      dismiss: Promise.resolve(true),
    });
  });

  async function render(language: 'en' | 'de') {
    TestBed.configureTestingModule({
      imports: [UnwrappedModalComponent],
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        { provide: ModalController, useValue: modal },
        {
          provide: CurrencyService,
          useValue: { getActualCurrencySymbol: () => '€' },
        },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation(language, language === 'de' ? de : en);
    translate.use(language);
    const fixture = TestBed.createComponent(UnwrappedModalComponent);
    fixture.componentRef.setInput('stats', STATS);
    document.body.appendChild(fixture.nativeElement as HTMLElement);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  afterEach(() => document.querySelector('app-unwrapped-modal')?.remove());

  for (const [language, name] of [
    ['en', 'Go to slide 2'],
    ['de', 'Gehe zu Folie 2'],
  ] as const) {
    it(`names the dots in the language of the app (${language})`, async () => {
      const element = await render(language);
      const swiper = element.querySelector<SwiperContainer>('swiper-container');
      const bullets = swiper?.swiper.pagination.bullets ?? [];
      expect(bullets.length).toBe(10);
      expect(bullets[1].getAttribute('aria-label')).toBe(name);
    });
  }

  it('reads each value together with its name, the visible parts hidden', async () => {
    const element = await render('en');
    const read = Array.from(
      element.querySelectorAll('.visually-hidden'),
      (node) => (node.textContent ?? '').replace(/\s+/g, ' ').trim(),
    );
    expect(read).toEqual([
      'Beans Tracked: 4',
      'Total Brews: 7',
      'Total Weight: 1,000 g',
      'Total Spent: 66.50 €',
      'Caffeine Intake: 1,000 mg',
      'Average Rating: 3.5',
      'Highest Rated Bean: Brazil Santos, Roastery South, 4.0',
      'Most Expensive Bean: Kenya Peaberry, 120.00 €/kg',
      'Avg Brews/Day: 1.2',
      jasmine.stringMatching(/^Busiest Day \(2\): \d\d\.03$/),
      'Peak Hour: 9:00',
      'Kenya: 2',
      'Roastery North: 3',
      'V60: 5',
      'SL28: 2',
      'Washed: 3',
      'Hand grinder: 4',
      'Beans explored: 4',
      'Countries: 1',
      'Roasters: 1',
    ]);
    for (const shown of Array.from(
      element.querySelectorAll(
        '.highlight, .sub-highlight, .bar-container, .count-container, .summary-row > span',
      ),
    )) {
      expect(shown.getAttribute('aria-hidden')).toBe('true');
    }
  });

  it('draws each ranking bar in proportion to the first', async () => {
    const element = await render('en');
    const widths = Array.from(
      element.querySelectorAll<HTMLElement>('.bar'),
      (bar) => bar.style.width,
    );
    expect(widths).toEqual(Array.from({ length: 6 }, () => '100%'));
  });

  it('closes from the button and from the last slide', async () => {
    const element = await render('en');

    element
      .querySelector<HTMLElement>('.close-button')
      ?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    element.querySelector<HTMLElement>('.slide-summary ion-button')?.click();

    expect(modal.dismiss.calls.count()).toBe(2);
  });
});
