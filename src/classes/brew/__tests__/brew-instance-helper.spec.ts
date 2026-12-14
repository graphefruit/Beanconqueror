import { TestBed } from '@angular/core/testing';

import { TranslateService } from '@ngx-translate/core';
import { Subscription } from 'rxjs';

import { IVessel } from '../../../interfaces/vessel/iVessel';
import { UIAlert } from '../../../services/uiAlert';
import { UIBeanStorage } from '../../../services/uiBeanStorage';
import { UIBrewStorage } from '../../../services/uiBrewStorage';
import { UILog } from '../../../services/uiLog';
import { UIMillStorage } from '../../../services/uiMillStorage';
import { UIPreparationStorage } from '../../../services/uiPreparationStorage';
import { UIStorage } from '../../../services/uiStorage';
import { UIVesselStorage } from '../../../services/uiVesselStorage';
import { UIWaterStorage } from '../../../services/uiWaterStorage';
import {
  createMockTranslateService,
  createMockUIAlert,
  createMockUILog,
} from '../../../test-utils';
import BaristamodeBrew from '../baristamodeBrew';
import { Brew, BrewInstanceHelper } from '../brew';

describe('BrewInstanceHelper', () => {
  const readVessel = BrewInstanceHelper.readVessel;
  let database: Map<string, unknown>;
  let beans: UIBeanStorage;
  let mills: UIMillStorage;
  let preparations: UIPreparationStorage;
  let waters: UIWaterStorage;
  let vessels: UIVesselStorage;
  let brews: UIBrewStorage;
  let subscriptions: Subscription[];

  const raw = (uuid: string, name: string) => ({
    config: { uuid, unix_timestamp: 1 },
    name,
    finished: false,
  });

  const brewOf = (bean: string, uuid = 'brew-' + bean): Brew => {
    const brew = new Brew();
    brew.config.uuid = uuid;
    brew.bean = bean;
    brew.mill = 'mill-1';
    brew.method_of_preparation = 'preparation-1';
    brew.water = 'water-1';
    brew.vessel = 'vessel-1';
    return brew;
  };

  const create = <T>(factory: () => T): T =>
    TestBed.runInInjectionContext(factory);

  beforeEach(async () => {
    database = new Map<string, unknown>([
      [
        'BEANS',
        [
          raw('bean-1', 'Ethiopia'),
          raw('bean-2', 'Kenya'),
          raw('bean-3', 'Brazil'),
        ],
      ],
      ['MILL', [raw('mill-1', 'Hand grinder')]],
      ['PREPARATION', [raw('preparation-1', 'V60')]],
      ['WATER', [raw('water-1', 'Tap')]],
      ['VESSEL', [raw('vessel-1', 'Carafe')]],
      ['BREWS', [raw('brew-x', 'Brew')]],
    ]);
    const uiStorage = {
      getOrFail: (_key: string) => Promise.resolve(database.get(_key)),
      set: (_key: string, _value: unknown) => {
        database.set(_key, _value);
        return Promise.resolve(true);
      },
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: UIStorage, useValue: uiStorage },
        { provide: UILog, useValue: createMockUILog() },
        { provide: TranslateService, useValue: createMockTranslateService() },
      ],
    });
    spyOn(UIAlert, 'getInstance').and.returnValue(createMockUIAlert());

    beans = create(() => new UIBeanStorage());
    mills = create(() => new UIMillStorage());
    preparations = create(() => new UIPreparationStorage());
    waters = create(() => new UIWaterStorage());
    vessels = create(() => new UIVesselStorage());
    brews = create(() => new UIBrewStorage());
    for (const storage of [
      beans,
      mills,
      preparations,
      waters,
      vessels,
      brews,
    ]) {
      await storage.initializeStorage();
    }
    (UIBeanStorage as any).instance = beans;
    UIMillStorage.instance = mills;
    UIPreparationStorage.instance = preparations;
    UIWaterStorage.instance = waters;
    BrewInstanceHelper.readVessel = (_uuid) =>
      vessels.getByUUID(_uuid) as IVessel | undefined;

    BrewInstanceHelper.setEntryAmountBackToZero();
    subscriptions = BrewInstanceHelper.forgetOnChange({
      beans,
      mills,
      preparations,
      waters,
      vessels,
    });
  });

  afterEach(() => {
    subscriptions.forEach((_subscription) => _subscription.unsubscribe());
    (UIBeanStorage as any).instance = undefined;
    UIMillStorage.instance = undefined;
    UIPreparationStorage.instance = undefined;
    UIWaterStorage.instance = undefined;
    BrewInstanceHelper.readVessel = readVessel;
    BrewInstanceHelper.setEntryAmountBackToZero();
  });

  it('creates one bean for all brews of that bean', () => {
    const lookup = spyOn(beans, 'getByUUID').and.callThrough();
    const list = Array.from({ length: 300 }, (_v, i) =>
      brewOf('bean-1', 'brew-' + i),
    );

    const found = list.map((_brew) => _brew.getBean());

    expect(found.every((_bean) => _bean === found[0])).toBeTrue();
    expect(found[0].name).toBe('Ethiopia');
    expect(lookup).toHaveBeenCalledTimes(1);
  });

  it('shows the bean a brew was changed to', () => {
    const brew = brewOf('bean-1');
    expect(brew.getBean().name).toBe('Ethiopia');

    brew.bean = 'bean-2';

    expect(brew.getBean().name).toBe('Kenya');
  });

  it('shows the new values of a changed bean, mill, preparation, water and vessel', async () => {
    const brew = brewOf('bean-1');
    const other = brewOf('bean-2').getBean();
    expect(brew.getBean().name).toBe('Ethiopia');
    expect(brew.getMill().name).toBe('Hand grinder');
    expect(brew.getPreparation().name).toBe('V60');
    expect(brew.getWater().name).toBe('Tap');
    expect(brew.getVessel()?.name).toBe('Carafe');

    const bean = beans.getEntryByUUID('bean-1');
    bean.name = 'Ethiopia washed';
    expect(await beans.update(bean)).toBeTrue();
    expect(
      await mills.update({ ...raw('mill-1', 'Electric grinder') }),
    ).toBeTrue();
    expect(
      await preparations.update({ ...raw('preparation-1', 'Chemex') }),
    ).toBeTrue();
    expect(await waters.update({ ...raw('water-1', 'Bottled') })).toBeTrue();
    expect(await vessels.update({ ...raw('vessel-1', 'Cup') })).toBeTrue();

    expect(brew.getBean().name).toBe('Ethiopia washed');
    expect(brew.getMill().name).toBe('Electric grinder');
    expect(brew.getPreparation().name).toBe('Chemex');
    expect(brew.getWater().name).toBe('Bottled');
    expect(brew.getVessel()?.name).toBe('Cup');
    // A change of one bean leaves the other beans as they are.
    expect(brewOf('bean-2').getBean()).toBe(other);
  });

  it('shows a bean archived from its detail page on the brews of that bean', async () => {
    const brew = brewOf('bean-1');
    expect(brew.getBean().finished).toBeFalse();

    const bean = beans.getEntryByUUID('bean-1');
    bean.finished = true;
    expect(await beans.update(bean)).toBeTrue();

    expect(brew.getBean().finished).toBeTrue();
  });

  it('forgets the whole collection on events without an entry', async () => {
    const brew = brewOf('bean-1');
    const before = brew.getBean();

    await beans.add(raw('', 'Brazil'));
    expect(brew.getBean()).toBe(before);

    await beans.removeByUUID('bean-2');
    expect(brew.getBean()).not.toBe(before);
    expect(brew.getBean().name).toBe('Ethiopia');

    const reread = brew.getBean();
    database.set('BEANS', [raw('bean-1', 'Ethiopia imported')]);
    await beans.reinitializeStorage();
    expect(brew.getBean()).not.toBe(reread);
    expect(brew.getBean().name).toBe('Ethiopia imported');
  });

  it('forgets only the entries a write of several names, removed ones too', async () => {
    const renamed = (uuid: string, name: string) =>
      Object.assign(beans.getEntryByUUID(uuid), { name });
    const first = brewOf('bean-1').getBean();
    const third = brewOf('bean-3').getBean();

    expect(
      await beans.updateMany([
        renamed('bean-1', 'Ethiopia washed'),
        renamed('bean-2', 'Kenya AA'),
      ]),
    ).toBeTrue();

    expect(brewOf('bean-1').getBean()).not.toBe(first);
    expect(brewOf('bean-1').getBean().name).toBe('Ethiopia washed');
    expect(brewOf('bean-2').getBean().name).toBe('Kenya AA');
    expect(brewOf('bean-3').getBean()).toBe(third);

    const kept = brewOf('bean-1').getBean();
    const removed = await beans.applyChanges({
      update: [renamed('bean-1', 'Ethiopia natural')],
      remove: ['bean-3'],
    });
    expect(removed.saved).toBeTrue();

    expect(brewOf('bean-1').getBean()).not.toBe(kept);
    expect(brewOf('bean-3').getBean()).not.toBe(third);
  });

  it('keeps the related entries when only brews change', async () => {
    const brew = brewOf('bean-1');
    const bean = brew.getBean();
    const mill = brew.getMill();
    const preparation = brew.getPreparation();
    const water = brew.getWater();
    const vessel = brew.getVessel();

    const changed = brews.getEntryByUUID('brew-x');
    changed.note = 'changed';
    expect(await brews.update(changed)).toBeTrue();

    expect(brew.getBean()).toBe(bean);
    expect(brew.getMill()).toBe(mill);
    expect(brew.getPreparation()).toBe(preparation);
    expect(brew.getWater()).toBe(water);
    expect(brew.getVessel()).toBe(vessel);
  });

  it('shows the new preparation on barista mode brews', async () => {
    const brew = new BaristamodeBrew();
    brew.method_of_preparation = 'preparation-1';
    expect(brew.getPreparation().name).toBe('V60');

    expect(
      await preparations.update({ ...raw('preparation-1', 'Espresso') }),
    ).toBeTrue();

    expect(brew.getPreparation().name).toBe('Espresso');
  });

  it('forgets everything when reset', () => {
    const brew = brewOf('bean-1');
    const bean = brew.getBean();

    BrewInstanceHelper.setEntryAmountBackToZero();

    expect(brew.getBean()).not.toBe(bean);
  });
});
