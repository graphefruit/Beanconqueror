import { ChangeDetectorRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { Brew } from '../../../../classes/brew/brew';
import { Preparation } from '../../../../classes/preparation/preparation';
import { PreparationDeviceType } from '../../../../classes/preparationDevice';
import { MeticulousDevice } from '../../../../classes/preparationDevice/meticulous/meticulousDevice';
import { Move2Device } from '../../../../classes/preparationDevice/move2/move2Device';
import { SanremoYOUDevice } from '../../../../classes/preparationDevice/sanremo/sanremoYOUDevice';
import { XeniaDevice } from '../../../../classes/preparationDevice/xenia/xeniaDevice';
import { StorageClass } from '../../../../classes/storageClass';
import { EventQueueService } from '../../../../services/queueService/queue-service.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UIBeanStorage } from '../../../../services/uiBeanStorage';
import { UIBrewHelper } from '../../../../services/uiBrewHelper';
import { UIBrewStorage } from '../../../../services/uiBrewStorage';
import { UIHelper } from '../../../../services/uiHelper';
import { UIPreparationHelper } from '../../../../services/uiPreparationHelper';
import { UIPreparationStorage } from '../../../../services/uiPreparationStorage';
import { UISettingsStorage } from '../../../../services/uiSettingsStorage';
import { UIToast } from '../../../../services/uiToast';
import { prefillIndex } from '../../../../stores/brews/brew-prefill-index';
import { BrewPrefillStore } from '../../../../stores/brews/brew-prefill.store';
import { SanremoMachines } from '../../../../stores/sanremo/sanremo-machines.service';
import { driverDouble } from '../../../../test-utils/driver-double';
import { BrewBrewingPreparationDeviceComponent } from '../brew-brewing-preparation-device.component';

function brew(
  uuid: string,
  type: PreparationDeviceType,
  profile: string,
  time: number,
) {
  const entry = new Brew();
  entry.config.uuid = uuid;
  entry.config.unix_timestamp = time;
  entry.preparationDeviceBrew.type = type;
  entry.preparationDeviceBrew.params = { chosenProfileId: profile };
  return entry;
}

const { METICULOUS, SANREMO_YOU, MOVE2, XENIA, NONE } = PreparationDeviceType;

/** None of them is there, but the Xenia, whose settings only a machine that answers brings. */
const MACHINES = {
  [METICULOUS]: driverDouble(MeticulousDevice, {
    connectToSocket: () => Promise.resolve(false),
    disconnectSocket: () => undefined,
  }),
  [SANREMO_YOU]: driverDouble(SanremoYOUDevice, {
    deviceConnected: () => Promise.reject(new Error('not reachable')),
    usePreparation: () => undefined,
  }),
  [MOVE2]: driverDouble(Move2Device, {
    connect: (_connected: () => void, failed: () => void) => failed(),
    destroy: () => undefined,
  }),
  [XENIA]: driverDouble(XeniaDevice, {
    deviceConnected: () => Promise.resolve(true),
    getScripts: () => Promise.resolve([]),
    mapScriptsAndSaveTemp: () => undefined,
    scriptList: [],
  }),
};

describe('BrewBrewingPreparationDeviceComponent - settings of the last brew with the machine', () => {
  let brews: Brew[];
  let cloneData: jasmine.Spy;
  let component: BrewBrewingPreparationDeviceComponent;

  /** Chooses the method of a machine for the brew that is open, as one that begins like `template`. */
  const choose = (type: keyof typeof MACHINES, template?: Brew) => {
    const { data } = component;
    const preparation = new Preparation();
    preparation.connectedPreparationDevice.type = type;
    data.getPreparation = () => preparation;
    // A repeated one: its weight does not come from the page of the machine.
    return component.instancePreparationDevice(template, true);
  };

  beforeEach(() => {
    brews = [
      brew('1', METICULOUS, 'first', 100),
      brew('2', SANREMO_YOU, 'sanremo', 200),
      brew('3', METICULOUS, 'last', 300),
      brew('4', NONE, 'none', 400),
    ];
    cloneData = jasmine
      .createSpy('cloneData')
      .and.callFake((value: unknown) => StorageClass.cloneData(value));

    TestBed.configureTestingModule({
      providers: [
        { provide: UIBrewStorage, useValue: { getAllEntries: () => brews } },
        {
          provide: BrewPrefillStore,
          useValue: { index: () => prefillIndex(brews) },
        },
        { provide: UIHelper, useValue: { cloneData } },
        {
          provide: UIAlert,
          useValue: {
            showLoadingSpinner: () => Promise.resolve(),
            setLoadingSpinnerMessage: () => Promise.resolve(),
            hideLoadingSpinner: () => Promise.resolve(),
            showMessage: () => Promise.resolve(),
          },
        },
        {
          provide: UIPreparationHelper,
          useValue: {
            getConnectedDevice: ({ connectedPreparationDevice }: Preparation) =>
              MACHINES[
                connectedPreparationDevice.type as keyof typeof MACHINES
              ],
          },
        },
        {
          provide: SanremoMachines,
          useValue: {
            hold: (device: unknown) => ({ device, release: () => undefined }),
          },
        },
        { provide: UIBeanStorage, useValue: {} },
        { provide: UIToast, useValue: {} },
        { provide: UISettingsStorage, useValue: {} },
        { provide: UIPreparationStorage, useValue: {} },
        { provide: ChangeDetectorRef, useValue: {} },
        { provide: ModalController, useValue: {} },
        { provide: UIBrewHelper, useValue: {} },
        { provide: EventQueueService, useValue: {} },
      ],
    });
    component = TestBed.runInInjectionContext(
      () => new BrewBrewingPreparationDeviceComponent(),
    );
    component.data = new Brew();
  });

  it('takes the settings of the newest brew that used the machine', async () => {
    await choose(METICULOUS);

    expect(component.data.preparationDeviceBrew.type).toBe(METICULOUS);
    expect(component.data.preparationDeviceBrew.params).toEqual({
      chosenProfileId: 'last',
    });
  });

  it('takes the newest brew with the machine while the array is sorted newest first', async () => {
    // The dashboard and the brew form sort the array of the storage in place.
    brews.reverse();

    await choose(METICULOUS);

    expect(component.data.preparationDeviceBrew.params).toEqual({
      chosenProfileId: 'last',
    });
  });

  it('takes the later brew in the array of two with the same time', async () => {
    brews = [
      brew('3', METICULOUS, 'last', 300),
      brew('5', METICULOUS, 'saved last', 300),
      brew('1', METICULOUS, 'first', 100),
    ];

    await choose(METICULOUS);

    expect(component.data.preparationDeviceBrew.params).toEqual({
      chosenProfileId: 'saved last',
    });
  });

  const oddTimes: { name: string; times: unknown[] }[] = [
    {
      name: 'a brew without a time stands first',
      times: [undefined, 100, 300],
    },
    {
      name: 'a brew with a time that is no number stands first',
      times: [NaN, 300],
    },
    {
      name: 'an older brew has its time in milliseconds',
      times: [1_600_000_000_000, 1_700_000_000],
    },
    { name: 'the times are stored as text', times: ['999', '1000'] },
  ];

  for (const odd of oddTimes) {
    it(`takes the newest brew when ${odd.name}`, async () => {
      brews = odd.times.map((time, index) =>
        brew(
          `${index}`,
          METICULOUS,
          index === odd.times.length - 1 ? 'last' : 'older',
          time as number,
        ),
      );

      await choose(METICULOUS);

      expect(component.data.preparationDeviceBrew.params).toEqual({
        chosenProfileId: 'last',
      });
    });
  }

  it('skips a brew that has no machine settings at all', async () => {
    const without = brew('0', NONE, 'none', 50);
    without.preparationDeviceBrew = undefined;
    brews.unshift(without);

    await choose(METICULOUS);

    expect(component.data.preparationDeviceBrew.params).toEqual({
      chosenProfileId: 'last',
    });
  });

  it('gives the form a copy, so that changing it leaves the stored brew alone', async () => {
    await choose(SANREMO_YOU);

    expect(component.data.preparationDeviceBrew).not.toBe(
      brews[1].preparationDeviceBrew,
    );
    expect(component.data.preparationDeviceBrew.params).not.toBe(
      brews[1].preparationDeviceBrew.params,
    );
    component.data.preparationDeviceBrew.params.chosenProfileId = 'changed';
    expect(brews[1].preparationDeviceBrew.params).toEqual({
      chosenProfileId: 'sanremo',
    });
  });

  it('keeps the new settings when no brew used the machine', async () => {
    brews = [brew('4', NONE, 'none', 400)];

    await choose(SANREMO_YOU);

    expect(component.data.preparationDeviceBrew.type).toBe(SANREMO_YOU);
    expect(
      component.data.preparationDeviceBrew.params.chosenProfileId,
    ).not.toBe('none');
  });

  it('copies the settings it takes and not every brew, and leaves the array as it is', async () => {
    const order = [...brews];

    await choose(METICULOUS);

    expect(cloneData.calls.allArgs()).toEqual([
      [order[2].preparationDeviceBrew],
    ]);
    expect(brews).toEqual(order);
  });

  for (const [name, type] of [
    ['Xenia', XENIA],
    ['Move 2', MOVE2],
    ['Meticulous', METICULOUS],
    ['Sanremo YOU', SANREMO_YOU],
  ] as const) {
    it(`leaves the brew it was handed alone when a setting changes in the form (${name})`, async () => {
      const template = brew('9', type, 'template', 500);

      await choose(type, template);

      expect(component.data.preparationDeviceBrew.type).toBe(type);
      expect(component.data.preparationDeviceBrew.params).toEqual({
        chosenProfileId: 'template',
      });
      component.data.preparationDeviceBrew.params.chosenProfileId = 'changed';
      expect(template.preparationDeviceBrew.params).toEqual({
        chosenProfileId: 'template',
      });
    });
  }

  for (const { from, repeated } of [
    { from: 'that is repeated', repeated: true },
    { from: 'that was the last one', repeated: false },
  ]) {
    it(`leaves an imported shot with the brew ${from}`, async () => {
      const source = brew('9', METICULOUS, 'own', 500);
      Object.assign(source.preparationDeviceBrew.params, {
        shotId: 'a1',
        shotTimestamp: 1_790_000_000,
      });
      brews.push(source);

      await choose(METICULOUS, repeated ? source : undefined);

      const { type, params } = component.data.preparationDeviceBrew;
      expect(type).toBe(METICULOUS);
      expect(params).toEqual({ chosenProfileId: 'own' });
      expect(source.preparationDeviceBrew.params.shotId).toBe('a1');
    });
  }

  it('keeps the settings of the brew itself while it is edited', async () => {
    component.isEdit = true;
    component.data = brew('9', METICULOUS, 'own', 500);
    const params: unknown = component.data.preparationDeviceBrew.params;

    await choose(METICULOUS, component.data);

    expect(component.data.preparationDeviceBrew.params).toBe(params);
  });

  it('does not take the settings of another brew while a brew is edited', async () => {
    component.isEdit = true;

    await choose(METICULOUS);

    expect(component.data.preparationDeviceBrew.type).toBe(METICULOUS);
    expect(component.data.preparationDeviceBrew.params.chosenProfileId).toBe(
      '',
    );
    expect(cloneData).not.toHaveBeenCalled();
  });
});
