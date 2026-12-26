import { ElementRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { AlertController, ModalController, Platform } from '@ionic/angular';

import { TranslateService } from '@ngx-translate/core';
import { Subject } from 'rxjs';

import { Bean } from '../../../../classes/bean/bean';
import { Settings } from '../../../../classes/settings/settings';
import { PREPARATION_SORT_AFTER } from '../../../../enums/preparations/preparationSortAfter';
import { PREPARATION_SORT_ORDER } from '../../../../enums/preparations/preparationSortOrder';
import { BrewTrackingService } from '../../../../services/brewTracking/brew-tracking.service';
import { CoffeeBluetoothDevicesService } from '../../../../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { HapticService } from '../../../../services/hapticService/haptic.service';
import { EventQueueService } from '../../../../services/queueService/queue-service.service';
import { TextToSpeechService } from '../../../../services/textToSpeech/text-to-speech.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIBeanHelper } from '../../../../services/uiBeanHelper';
import { UIBeanStorage } from '../../../../services/uiBeanStorage';
import { UIBrewHelper } from '../../../../services/uiBrewHelper';
import { UIBrewStorage } from '../../../../services/uiBrewStorage';
import { UIHealthKit } from '../../../../services/uiHealthKit';
import { UIHelper } from '../../../../services/uiHelper';
import { UILog } from '../../../../services/uiLog';
import { UIPreparationHelper } from '../../../../services/uiPreparationHelper';
import { UIPreparationStorage } from '../../../../services/uiPreparationStorage';
import { UISettingsStorage } from '../../../../services/uiSettingsStorage';
import { UIToast } from '../../../../services/uiToast';
import { VisualizerService } from '../../../../services/visualizerService/visualizer-service.service';
import { BeanCommands } from '../../../../stores/beans/bean-commands';
import { BeanUsageStore } from '../../../../stores/beans/bean-usage.store';
import { BrewUsageStore } from '../../../../stores/brews/brew-usage.store';
import { AppClock } from '../../../../stores/core/app-clock';
import { MillStore } from '../../../../stores/mills/mill.store';
import { BrewAddComponent } from '../brew-add.component';

interface Entry {
  name: string;
  finished: boolean;
  config: { uuid: string };
}

const entry = (name: string, finished = false): Entry => ({
  name,
  finished,
  config: { uuid: name.toLowerCase() },
});

/** A bean as the bean list reads it; frozen ones are in the freezer. */
function bean(name: string, finished = false, frozen = false): Bean {
  const created = new Bean();
  created.name = name;
  created.finished = finished;
  created.frozenDate = frozen ? '2026-12-01T00:00:00.000Z' : '';
  created.config.uuid = name.toLowerCase();
  return created;
}

/** A new brew without a template starts with a bean, a method and a grinder. */
describe('BrewAddComponent preselection of a new brew', () => {
  let beans: Bean[];
  let preparations: Entry[];
  let mills: Entry[];
  let settings: Settings;
  let usage: Map<string, { lastBrew: object; brews: number }>;

  beforeEach(() => {
    beans = [];
    preparations = [];
    mills = [];
    settings = new Settings();
    usage = new Map();
    const storage = <E>(entries: () => E[]) => ({
      getAllEntries: () => entries(),
    });
    const stub = (token: unknown, value: unknown = {}) => ({
      provide: token,
      useValue: value,
    });
    TestBed.configureTestingModule({
      providers: [
        stub(
          UIBeanStorage,
          storage(() => beans),
        ),
        stub(
          UIPreparationStorage,
          storage(() => preparations),
        ),
        stub(MillStore, { entries: () => mills }),
        stub(UISettingsStorage, { getSettings: () => settings }),
        stub(BrewUsageStore, { byPreparation: () => usage }),
        stub(UIHelper, { cloneData: (value: unknown[]) => [...value] }),
        stub(AppClock, { today: () => Date.now() }),
        stub(EventQueueService, { on: () => new Subject() }),
        stub(ElementRef, new ElementRef(document.createElement('div'))),
        ...[
          ModalController,
          AlertController,
          Platform,
          UIBrewStorage,
          UIToast,
          UILog,
          UIBrewHelper,
          UIPreparationHelper,
          UIHealthKit,
          UIAlert,
          BrewTrackingService,
          UIAnalytics,
          CoffeeBluetoothDevicesService,
          VisualizerService,
          HapticService,
          UIBeanHelper,
          BeanUsageStore,
          BeanCommands,
          TextToSpeechService,
          TranslateService,
        ].map((token) => stub(token)),
      ],
    });
  });

  const created = () =>
    TestBed.runInInjectionContext(() => new BrewAddComponent()).data;

  it('picks the first bean and grinder by name and the method used last', () => {
    beans = [bean('Kenya'), bean('Brazil'), bean('Ethiopia')];
    preparations = [entry('Aeropress'), entry('V60'), entry('Chemex')];
    usage.set('v60', {
      lastBrew: { config: { unix_timestamp: 20 } },
      brews: 1,
    });
    usage.set('chemex', {
      lastBrew: { config: { unix_timestamp: 10 } },
      brews: 9,
    });
    mills = [entry('Niche'), entry('Comandante')];

    const brew = created();

    expect(brew.bean).toBe('brazil');
    expect(brew.method_of_preparation).toBe('v60');
    expect(brew.mill).toBe('comandante');
  });

  it('follows the stored sort of the method list', () => {
    preparations = [entry('V60'), entry('Aeropress')];
    usage.set('v60', {
      lastBrew: { config: { unix_timestamp: 20 } },
      brews: 1,
    });
    settings.preparation_sort.OPEN = {
      sort_after: PREPARATION_SORT_AFTER.NAME,
      sort_order: PREPARATION_SORT_ORDER.ASCENDING,
    };

    expect(created().method_of_preparation).toBe('aeropress');
  });

  it('takes a frozen bean only without an open one', () => {
    beans = [bean('Brazil', false, true), bean('Kenya')];
    expect(created().bean).toBe('kenya');

    beans = [bean('Brazil', false, true)];
    expect(created().bean).toBe('brazil');
  });

  it('skips archived ones', () => {
    beans = [bean('Brazil', true), bean('Kenya')];
    preparations = [entry('Aeropress', true), entry('V60')];
    mills = [entry('Comandante', true), entry('Niche')];

    const brew = created();

    expect(brew.bean).toBe('kenya');
    expect(brew.method_of_preparation).toBe('v60');
    expect(brew.mill).toBe('niche');
  });

  it('picks nothing when there is nothing or only archived ones', () => {
    beans = [bean('Brazil', true)];

    const brew = created();

    expect(brew.bean).toBeUndefined();
    expect(brew.method_of_preparation).toBeUndefined();
    expect(brew.mill).toBeUndefined();
  });
});
