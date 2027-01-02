import {
  computed,
  provideZonelessChangeDetection,
  signal,
  Type,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import de from '../../../../assets/i18n/de.json';
import { Bean } from '../../../../classes/bean/bean';
import { GreenBean } from '../../../../classes/green-bean/green-bean';
import { Settings } from '../../../../classes/settings/settings';
import { IBeanInformation } from '../../../../interfaces/bean/iBeanInformation';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIBeanHelper } from '../../../../services/uiBeanHelper';
import { UIHelper } from '../../../../services/uiHelper';
import { BeanUsageStore } from '../../../../stores/beans/bean-usage.store';
import { BeanStore } from '../../../../stores/beans/bean.store';
import { AppClock } from '../../../../stores/core/app-clock';
import { RoastingMachineStore } from '../../../../stores/roasting-machines/roasting-machine.store';
import { roastIndex } from '../../../../stores/roasts/roast-history-rules';
import { RoastIndexStore } from '../../../../stores/roasts/roast-index.store';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { GreenBeanDetailComponent } from '../../../green-beans/green-bean-detail.component';
import { BeanMenu } from '../../bean-menu';
import { BeansDetailComponent } from '../beans-detail.component';

const BRAZIL = {
  country: 'Brasilien',
  region: 'Cerrado',
  elevation: '1100',
  certification: 'Fairtrade',
  purchasing_price: 4.5,
  fob_price: 3.2,
};

/** The origin of a bean and of a green bean, which both details write alike. */
describe('the origin in the details of a bean and of a green bean', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        { provide: ModalController, useValue: {} },
        { provide: UIHelper, useValue: {} },
        { provide: UIAnalytics, useValue: {} },
        { provide: UIBeanHelper, useValue: {} },
        { provide: BeanMenu, useValue: {} },
        { provide: RoastingMachineStore, useValue: { entries: signal([]) } },
        {
          provide: RoastIndexStore,
          useValue: { index: computed(() => roastIndex([])) },
        },
        { provide: AppClock, useValue: { today: signal(0) } },
        {
          provide: BeanStore,
          useValue: { entries: signal([]), byUuid: signal(new Map()) },
        },
        { provide: BeanUsageStore, useValue: { usage: signal(new Map()) } },
        {
          provide: SettingsStore,
          useValue: { settings: signal(new Settings()) },
        },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', de);
    translate.use('de');
  });

  /** Label and value of each cell under "Origin". */
  async function originOf(
    details: Type<unknown>,
    input: string,
    entry: Bean | GreenBean,
    origins: readonly (Partial<IBeanInformation> | null)[],
  ): Promise<string[][]> {
    entry.bean_information = origins as IBeanInformation[];
    const fixture = TestBed.createComponent(details);
    fixture.componentRef.setInput(input, JSON.parse(JSON.stringify(entry)));
    await fixture.whenStable();
    const readable = (element: Element | null) =>
      (element?.textContent ?? '').replace(/\s+/g, ' ').trim();
    return [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll(
        '[data-group="origin"] .bq-card-value',
      ),
    ].map((cell) => [
      readable(cell.querySelector('dt')),
      readable(cell.querySelector('dd')),
    ]);
  }

  const ofBean = (origins: readonly (Partial<IBeanInformation> | null)[]) =>
    originOf(BeansDetailComponent, 'bean', new Bean(), origins);
  const ofGreenBean = (
    origins: readonly (Partial<IBeanInformation> | null)[],
  ) =>
    originOf(GreenBeanDetailComponent, 'greenBean', new GreenBean(), origins);

  it('writes the prices of one origin in the currency of the settings', async () => {
    const cells = await ofBean([BRAZIL]);

    expect(cells).toEqual([
      ['Herkunftsland', 'Brasilien'],
      ['Region', 'Cerrado'],
      ['Anbauhöhe', '1.100 m'],
      ['Bohnenzertifikat', 'Fairtrade'],
      ['Einkaufspreis', '4,50 €'],
      ['FOB Preis', '3,20 €'],
    ]);
    expect(await ofGreenBean([BRAZIL])).toEqual(cells);
  });

  it('names the prices in the line of each origin of a blend', async () => {
    const origins = [
      { ...BRAZIL, percentage: 60 },
      { country: 'Indien', percentage: 40, purchasing_price: 0 },
    ];
    const cells = await ofBean(origins);

    expect(cells).toEqual([
      [
        'Sorte 1 · 60 %',
        'Brasilien · Cerrado · 1.100 m · Fairtrade · Einkaufspreis 4,50 € · FOB Preis 3,20 €',
      ],
      ['Sorte 2 · 40 %', 'Indien'],
    ]);
    expect(await ofGreenBean(origins)).toEqual(cells);
  });

  it('shows the share of one origin only at a bean, and passes over an origin stored as null', async () => {
    const whole = [{ country: 'Kenia', percentage: 100 }];
    expect(await ofBean(whole)).toEqual([
      ['Herkunftsland', 'Kenia'],
      ['Prozentualer Anteil', '100 %'],
    ]);
    // Written with its unit by hand, a height is still one.
    expect(await ofBean([{ country: 'Kenia', elevation: '1700 m' }])).toEqual([
      ['Herkunftsland', 'Kenia'],
      ['Anbauhöhe', '1.700 m'],
    ]);
    expect(await ofGreenBean(whole)).toEqual([['Herkunftsland', 'Kenia']]);

    const broken = [null, { country: 'Kenia' }];
    expect(await ofBean(broken)).toEqual([['Sorte 2', 'Kenia']]);
    expect(await ofGreenBean(broken)).toEqual([['Sorte 2', 'Kenia']]);
  });
});
