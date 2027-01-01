import { provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import en from '../../../assets/i18n/en.json';
import { Settings } from '../../../classes/settings/settings';
import { IBeanInformation } from '../../../interfaces/bean/iBeanInformation';
import { IGreenBean } from '../../../interfaces/green-bean/iGreenBean';
import { AppClock } from '../../../stores/core/app-clock';
import { RoastStats } from '../../../stores/roasts/roast-history-rules';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { GreenBeanCardComponent } from '../green-bean-card.component';

const NOW = new Date(2026, 11, 17, 12).getTime();

const greenBean = (fields: Partial<IGreenBean> = {}): IGreenBean =>
  ({
    name: 'Kenia Kiambu AA',
    date: new Date(2026, 9, 2).toISOString(),
    weight: 3400,
    cost: 39.9,
    finished: false,
    rating: 4,
    decaffeinated: false,
    attachments: [],
    bean_information: [
      {
        country: 'Kenia',
        region: 'Kiambu',
        processing: 'Washed',
        variety: 'SL28',
        harvest_time: '2025/26',
      } as IBeanInformation,
    ],
    config: { uuid: 'kenia' },
    ...fields,
  }) as unknown as IGreenBean;

const ROASTED: RoastStats = {
  count: 7,
  green: 1000,
  withoutGreen: 0,
  last: new Date(2026, 11, 12).toISOString(),
};

describe('GreenBeanCardComponent', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideTranslateService(),
        {
          provide: SettingsStore,
          useValue: { settings: signal(new Settings()) },
        },
        { provide: AppClock, useValue: { today: signal(NOW) } },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
  });

  async function render(
    shown: IGreenBean,
    roasts: RoastStats,
    inputs: Record<string, unknown> = {},
  ) {
    const fixture = TestBed.createComponent(GreenBeanCardComponent);
    fixture.componentRef.setInput('greenBean', shown);
    fixture.componentRef.setInput('roasts', roasts);
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    await fixture.whenStable();
    return { fixture, element: fixture.nativeElement as HTMLElement };
  }

  const text = (element: Element | null) =>
    (element?.textContent ?? '').replace(/\s+/g, ' ').trim();

  it('shows the origin, the stock, the roasts and the last roast, said with the name', async () => {
    const { element } = await render(greenBean(), ROASTED);
    const head = element.querySelector('button.head');
    expect(head.getAttribute('aria-expanded')).toBe('false');
    expect(text(head)).toContain('Kenia Kiambu AA');
    expect(text(head)).toContain('Remaining 2,400 of 3,400 grams');
    expect(text(element.querySelector('.sub'))).toContain('Kiambu');
    expect(text(element.querySelector('app-bean-rest'))).toBe(
      '2,400 g of 3,400 g',
    );
    const values = text(element.querySelector('[bqValues]'));
    expect(values).toMatch(/^Roast count ?7 ?Last roasted ?\S.*12/);
    expect(text(element.querySelector('app-card-rating'))).toContain('4');
    expect(element.querySelector('app-thumb')).toBeNull();
    expect(element.querySelector('app-card-actions')).toBeNull();
  });

  it('opened, adds purchase, cost, variety and harvest, then Details · Roast · "…"', async () => {
    const { fixture, element } = await render(greenBean(), ROASTED, {
      expanded: true,
    });
    const extra = text(element.querySelector('[bqExtra]'));
    expect(extra).toContain('Buy date');
    expect(extra).toContain('39.90');
    expect(extra).toContain('SL28');
    expect(extra).toContain('2025/26');
    const action = jasmine.createSpy('action');
    fixture.componentInstance.action.subscribe(action);
    const buttons = [
      ...element.querySelectorAll<HTMLButtonElement>('app-card-actions button'),
    ];
    expect(buttons.map(text).slice(0, 2)).toEqual(['Details', 'Roast']);
    buttons[1].click();
    expect(action.calls.allArgs()).toEqual([['TRANSFER_ROAST']]);
  });

  it('names an archived, decaffeinated one without weight, roast or rating', async () => {
    const { element } = await render(
      greenBean({
        finished: true,
        decaffeinated: true,
        weight: 0,
        rating: 0,
        attachments: ['photo.jpg'],
      }),
      { count: 0, green: 0, withoutGreen: 0, last: null },
      { expanded: true },
    );
    const sub = text(element.querySelector('.sub'));
    expect(sub.startsWith('Archived')).toBeTrue();
    expect(sub).toContain('Decaffeinated');
    expect(text(element.querySelector('app-bean-rest'))).toBe(
      'Weight not recorded',
    );
    // The place of the last roast stays free.
    expect(
      [...element.querySelectorAll('[bqValues] .bq-card-value')].map((cell) =>
        cell.getAttribute('data-key'),
      ),
    ).toEqual(['roasts']);
    expect(element.querySelector('app-card-rating')).toBeNull();
    expect(element.querySelector('app-thumb')).not.toBeNull();
    expect(text(element.querySelector('app-card-actions'))).toContain(
      'Restore',
    );
  });

  it('beside a detail, chooses instead of opening and has no actions', async () => {
    const { element } = await render(greenBean(), ROASTED, {
      current: true,
      expanded: true,
    });
    const head = element.querySelector('button.head');
    expect(head.getAttribute('aria-current')).toBe('true');
    expect(element.querySelector('app-card-actions')).toBeNull();
    expect(element.querySelector('[bqExtra]')).toBeNull();
  });
});
