import {
  computed,
  provideZonelessChangeDetection,
  signal,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import en from '../../../assets/i18n/en.json';
import { Settings } from '../../../classes/settings/settings';
import { IBean } from '../../../interfaces/bean/iBean';
import { IBeanInformation } from '../../../interfaces/bean/iBeanInformation';
import { IGreenBean } from '../../../interfaces/green-bean/iGreenBean';
import { UIBeanHelper } from '../../../services/uiBeanHelper';
import { UIHelper } from '../../../services/uiHelper';
import { BeanStore } from '../../../stores/beans/bean.store';
import { AppClock } from '../../../stores/core/app-clock';
import { DeepReadonly } from '../../../stores/core/read-only';
import { GreenBeanStore } from '../../../stores/green-beans/green-bean.store';
import { RoastingMachineStore } from '../../../stores/roasting-machines/roasting-machine.store';
import { roastIndex } from '../../../stores/roasts/roast-history-rules';
import { RoastIndexStore } from '../../../stores/roasts/roast-index.store';
import { SettingsStore } from '../../../stores/settings/settings.store';
import { GreenBeanDetailComponent } from '../green-bean-detail.component';

type Bean = DeepReadonly<IBean>;

const NOW = new Date(2026, 11, 17, 12).getTime();

const origin = (fields: Partial<IBeanInformation>): IBeanInformation => ({
  country: '',
  region: '',
  farm: '',
  farmer: '',
  elevation: '',
  variety: '',
  processing: '',
  harvest_time: '',
  certification: '',
  percentage: 0,
  purchasing_price: 0,
  fob_price: 0,
  ...fields,
});

const greenBean = (fields: Partial<IGreenBean> = {}): IGreenBean => ({
  name: 'Kenia Kiambu AA',
  date: '2026-10-02T10:00:00.000Z',
  aromatics: 'Black currant',
  note: 'From the cooperative',
  config: { uuid: 'kenia', unix_timestamp: 1 },
  weight: 3400,
  finished: false,
  cost: 39.9,
  attachments: [],
  url: 'https://example.com/kenia',
  ean_article_number: '4006',
  cupping_points: '86',
  decaffeinated: false,
  bean_information: [
    origin({ country: 'Kenia', region: 'Kiambu', elevation: '1800' }),
  ],
  rating: 4,
  ...fields,
});

const roasted = (uuid: string, day: number, green: number): Bean =>
  ({
    config: { uuid, unix_timestamp: day },
    roastingDate: new Date(2026, 11, day, 10).toISOString(),
    weight: green * 0.85,
    bean_roast_information: {
      bean_uuid: 'kenia',
      roaster_machine: '',
      green_bean_weight: green,
    },
  }) as unknown as Bean;

describe('GreenBeanDetailComponent', () => {
  const beans = signal<Bean[]>([]);
  const byUuid = computed(
    () => new Map(beans().map((bean) => [bean.config.uuid, bean])),
  );
  let uiBeanHelper: jasmine.SpyObj<UIBeanHelper>;
  let uiHelper: jasmine.SpyObj<UIHelper>;

  beforeEach(() => {
    beans.set([]);
    uiBeanHelper = jasmine.createSpyObj<UIBeanHelper>('UIBeanHelper', {
      detailBean: Promise.resolve(),
    });
    uiHelper = jasmine.createSpyObj<UIHelper>('UIHelper', [
      'openExternalWebpage',
    ]);
    const settings = new Settings();
    settings.date_format = 'DD.MM.YYYY';
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideTranslateService(),
        { provide: BeanStore, useValue: { entries: beans, byUuid } },
        {
          provide: RoastIndexStore,
          useValue: { index: computed(() => roastIndex(beans())) },
        },
        { provide: GreenBeanStore, useValue: { entries: signal([]) } },
        { provide: SettingsStore, useValue: { settings: signal(settings) } },
        { provide: UIBeanHelper, useValue: uiBeanHelper },
        { provide: UIHelper, useValue: uiHelper },
        { provide: AppClock, useValue: { today: signal(NOW) } },
        { provide: RoastingMachineStore, useValue: { entries: signal([]) } },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
  });

  async function render(shown: IGreenBean) {
    const fixture = TestBed.createComponent(GreenBeanDetailComponent);
    fixture.componentRef.setInput('greenBean', shown);
    fixture.componentRef.setInput('titleId', 'pane-title');
    await fixture.whenStable();
    return { fixture, element: fixture.nativeElement as HTMLElement };
  }

  const text = (element: Element | null) =>
    (element?.textContent ?? '').replace(/\s+/g, ' ').trim();

  it('heads with the name, the countries and the stock with what was used', async () => {
    beans.set([roasted('r1', 12, 250), roasted('r2', 5, 750)]);
    const { element } = await render(greenBean());
    const head = element.querySelector('app-detail-head');
    expect(head.querySelector('h2')?.id).toBe('pane-title');
    expect(text(head.querySelector('h2'))).toBe('Kenia Kiambu AA');
    expect(text(head.querySelector('p.lines'))).toBe('Kenia');
    expect(text(head.querySelector('app-bean-rest'))).toContain(
      '2,400 g of 3,400 g',
    );
    expect(text(head.querySelector('app-bean-rest'))).toContain(
      '1,000 g consumed',
    );
    expect(head.querySelector('app-thumb')).toBeNull();
    expect(text(head.querySelector('app-card-rating'))).toContain('4');
  });

  it('lists the roasts newest first, five at most, and opens a roasted bean', async () => {
    beans.set([1, 2, 3, 4, 5, 6, 7].map((day) => roasted(`r${day}`, day, 100)));
    const { fixture, element } = await render(greenBean());
    const group = element.querySelector('[data-group="roasts"]');
    expect(group.querySelectorAll('ion-item.roast')).toHaveSize(5);
    const all = jasmine.createSpy('all');
    fixture.componentInstance.allRoasts.subscribe(all);
    group.querySelector<HTMLElement>('ion-item.all')?.click();
    expect(all).toHaveBeenCalled();

    group.querySelector<HTMLElement>('ion-item.roast')?.click();
    await fixture.whenStable();
    expect(uiBeanHelper.detailBean.calls.allArgs()).toEqual([
      [
        jasmine.objectContaining({
          config: jasmine.objectContaining({ uuid: 'r7' }),
        }),
      ],
    ]);
  });

  it('counts the roasts without a green bean weight below the rows', async () => {
    beans.set([roasted('r1', 12, 250), roasted('r2', 5, 0)]);
    const { element } = await render(greenBean());
    expect(text(element.querySelector('[data-group="roasts"]'))).toContain(
      '1 roast without green bean weight',
    );
  });

  it('says when it was never roasted, and shows origin, purchase, tasting and note', async () => {
    const { fixture, element } = await render(greenBean());
    expect(text(element.querySelector('[data-group="roasts"]'))).toContain(
      'No roasts yet',
    );
    expect(text(element.querySelector('[data-group="origin"]'))).toContain(
      'Kiambu',
    );
    expect(text(element.querySelector('[data-group="origin"]'))).toContain(
      '1,800 m',
    );
    const purchase = text(element.querySelector('[data-group="purchase"]'));
    expect(purchase).toContain('02.10.2026');
    expect(purchase).toContain('3,400 g');
    expect(purchase).toContain('39.9');
    expect(purchase).toContain('4006');
    expect(text(element.querySelector('[data-group="tasting"]'))).toContain(
      'Black currant',
    );
    expect(text(element.querySelector('[data-group="note"]'))).toContain(
      'From the cooperative',
    );
    (fixture.componentInstance as unknown as { open(key: string): void }).open(
      'url',
    );
    expect(uiHelper.openExternalWebpage.calls.allArgs()).toEqual([
      ['https://example.com/kenia'],
    ]);
  });

  it('names an archived decaf of several origins, each origin in a line with its prices named', async () => {
    const { element } = await render(
      greenBean({
        finished: true,
        decaffeinated: true,
        weight: 0,
        cost: 0,
        bean_information: [
          origin({
            country: 'Brasilien',
            percentage: 60,
            purchasing_price: 6.8,
          }),
          origin({ country: 'Indien' }),
        ],
      }),
    );
    const lines = [...element.querySelectorAll('app-detail-head p.lines')].map(
      text,
    );
    expect(lines[0]).toBe('Archived');
    expect(lines[1]).toMatch(/^Brasilien\b.*\bIndien\b.*\bDecaffeinated$/);
    const origins = text(element.querySelector('[data-group="origin"]'));
    expect(origins).toContain('Variety 1 · 60 %');
    expect(origins).toMatch(/Brasilien · Purchase price .*6\.80/);
    expect(origins).toContain('Variety 2');
    expect(text(element.querySelector('app-bean-rest'))).toBe(
      'Weight not recorded',
    );
    expect(
      text(element.querySelector('[data-group="purchase"]')),
    ).not.toContain('Cost');
  });
});
