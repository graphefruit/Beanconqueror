import { Provider, signal, WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import moment from 'moment';

import en from '../assets/i18n/en.json';
import { RoastingMachine } from '../classes/roasting-machine/roasting-machine';
import { IBean } from '../interfaces/bean/iBean';
import { IGreenBean } from '../interfaces/green-bean/iGreenBean';
import { IRoastingMachine } from '../interfaces/roasting-machine/iRoastingMachine';
import { TabletLayoutService } from '../services/tabletLayout/tablet-layout.service';
import { UIBeanHelper } from '../services/uiBeanHelper';
import { UIFileHelper } from '../services/uiFileHelper';
import { BeanStore } from '../stores/beans/bean.store';
import { AppClock } from '../stores/core/app-clock';
import { DeepReadonly } from '../stores/core/read-only';
import { GreenBeanStore } from '../stores/green-beans/green-bean.store';
import { RoastingMachineStore } from '../stores/roasting-machines/roasting-machine.store';
import { roastIndex } from '../stores/roasts/roast-history-rules';
import { RoastIndexStore } from '../stores/roasts/roast-index.store';

/**
 * Roasting machines, green beans and roasted beans for the specs of the
 * machine screens, with the stores they read, in English.
 */

export type Machine = DeepReadonly<IRoastingMachine>;
type Bean = DeepReadonly<IBean>;

/** 17 Dec 2026, noon. */
export const NOW = new Date('2026-12-17T12:00:00').getTime();

export function machine(
  uuid: string,
  name: string,
  fields: Partial<IRoastingMachine> = {},
): Machine {
  const entry = new RoastingMachine();
  entry.name = name;
  entry.config.uuid = uuid;
  Object.assign(entry, fields);
  return JSON.parse(JSON.stringify(entry)) as IRoastingMachine;
}

let stamp = 0;

/** A bean roasted from `green` on `machineUuid` on day `day` of December. */
export function roasted(
  green: string,
  machineUuid: string,
  day: number,
  weights: { green: number; roasted: number } = { green: 250, roasted: 212 },
  frozenGroupId = '',
): Bean {
  stamp++;
  return {
    name: `roast ${stamp}`,
    weight: weights.roasted,
    roastingDate: `2026-12-${String(day).padStart(2, '0')}T10:00:00`,
    frozenGroupId,
    // Grouped here only as a frozen portion, which always has an id.
    frozenId: frozenGroupId ? `F${stamp}` : '',
    config: { uuid: `bean-${stamp}`, unix_timestamp: stamp },
    bean_roast_information: {
      bean_uuid: green,
      roaster_machine: machineUuid,
      green_bean_weight: weights.green,
    },
  } as unknown as Bean;
}

export const NANO = machine('nano', 'Kaffelogic Nano 7', {
  attachments: ['nano.jpg'],
  note: 'Bought used\nnew fan',
});
export const GENE = machine('gene', 'Gene Café CBR-101');
export const BULLET = machine('bullet', 'Aillio Bullet R2');
export const BEHMOR = machine('behmor', 'Behmor 1600+', { finished: true });
export const UNNAMED = machine('old', '');

export const GREEN_BEANS = [
  { name: 'Kenya Kiambu', config: { uuid: 'kenya' } },
  { name: 'Sidamo Natural', config: { uuid: 'sidamo' } },
] as unknown as DeepReadonly<IGreenBean>[];

/** Six roasts on the Nano (one frozen in three portions), one on the Gene. */
export function roasts(): Bean[] {
  return [
    roasted('kenya', 'nano', 12),
    roasted('sidamo', 'nano', 10, { green: 200, roasted: 170 }),
    roasted('kenya', 'nano', 8, { green: 92, roasted: 78 }, 'bag'),
    roasted('kenya', 'nano', 8, { green: 92, roasted: 78 }, 'bag'),
    roasted('kenya', 'nano', 8, { green: 46, roasted: 39 }, 'bag'),
    roasted('kenya', 'nano', 6, { green: 0, roasted: 150 }),
    roasted('sidamo', 'nano', 4),
    roasted('kenya', 'nano', 2),
    roasted('sidamo', 'gene', 5, { green: 300, roasted: 255 }),
  ];
}

export interface MachineStores {
  readonly machines: WritableSignal<readonly Machine[]>;
  readonly beans: WritableSignal<readonly Bean[]>;
  readonly detailBean: jasmine.Spy;
  readonly modals: { create: jasmine.Spy };
  readonly split: WritableSignal<boolean>;
}

/** The stores and services the machine screens read, and English texts. */
export function machineProviders(
  machines: readonly Machine[] = [NANO, GENE, BULLET, BEHMOR],
  beans: readonly Bean[] = roasts(),
): { stores: MachineStores; providers: Provider[] } {
  const machineEntries = signal(machines);
  const beanEntries = signal(beans);
  const detailBean = jasmine.createSpy('detailBean').and.resolveTo();
  const modals = {
    create: jasmine.createSpy('create').and.resolveTo({
      present: () => Promise.resolve(),
      onWillDismiss: () => Promise.resolve({}),
    }),
  };
  const split = signal(false);
  return {
    stores: {
      machines: machineEntries,
      beans: beanEntries,
      detailBean,
      modals,
      split,
    },
    providers: [
      ...storeProviders(machineEntries, beanEntries),
      { provide: UIBeanHelper, useValue: { detailBean } },
      {
        provide: UIFileHelper,
        useValue: { getInternalFileSrc: () => Promise.resolve('') },
      },
      { provide: ModalController, useValue: modals },
      {
        provide: TabletLayoutService,
        useValue: { tablet: signal(false), split },
      },
    ],
  };
}

/** The stores of machines, green beans and beans, the roasts and the clock. */
function storeProviders(
  machineEntries: WritableSignal<readonly Machine[]>,
  beanEntries: WritableSignal<readonly Bean[]>,
): Provider[] {
  return [
    provideTranslateService(),
    {
      provide: RoastingMachineStore,
      useValue: { entries: machineEntries, isRead: signal(true) },
    },
    { provide: GreenBeanStore, useValue: { entries: signal(GREEN_BEANS) } },
    {
      provide: BeanStore,
      useValue: {
        entries: beanEntries,
        isRead: signal(true),
        byUuid: () =>
          new Map(beanEntries().map((bean) => [bean.config.uuid, bean])),
      },
    },
    {
      provide: RoastIndexStore,
      useValue: { index: () => roastIndex(beanEntries()) },
    },
    {
      provide: AppClock,
      useValue: {
        now: signal(NOW),
        today: signal(new Date(NOW).setHours(0, 0, 0, 0)),
      },
    },
  ];
}

let localeBefore = '';

/**
 * English texts, as the app shows them, and English dates; `restoreLocale`
 * gives the specs after these the locale of moment back.
 */
export function useEnglish(): void {
  const translate = TestBed.inject(TranslateService);
  translate.setTranslation('en', en);
  translate.use('en');
  localeBefore = moment.locale();
  moment.locale('en');
}

export function restoreLocale(): void {
  if (localeBefore) {
    moment.locale(localeBefore);
  }
}
