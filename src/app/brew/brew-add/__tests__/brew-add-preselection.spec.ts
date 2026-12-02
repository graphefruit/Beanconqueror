import { ElementRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { AlertController, ModalController, Platform } from '@ionic/angular';

import { TranslateService } from '@ngx-translate/core';
import { Subject } from 'rxjs';

import { Settings } from '../../../../classes/settings/settings';
import { BrewTrackingService } from '../../../../services/brewTracking/brew-tracking.service';
import { CoffeeBluetoothDevicesService } from '../../../../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { HapticService } from '../../../../services/hapticService/haptic.service';
import { EventQueueService } from '../../../../services/queueService/queue-service.service';
import { TextToSpeechService } from '../../../../services/textToSpeech/text-to-speech.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIBeanStorage } from '../../../../services/uiBeanStorage';
import { UIBrewHelper } from '../../../../services/uiBrewHelper';
import { UIBrewStorage } from '../../../../services/uiBrewStorage';
import { UIHealthKit } from '../../../../services/uiHealthKit';
import { UIHelper } from '../../../../services/uiHelper';
import { UILog } from '../../../../services/uiLog';
import { UIMillStorage } from '../../../../services/uiMillStorage';
import { UIPreparationHelper } from '../../../../services/uiPreparationHelper';
import { UIPreparationStorage } from '../../../../services/uiPreparationStorage';
import { UISettingsStorage } from '../../../../services/uiSettingsStorage';
import { UIToast } from '../../../../services/uiToast';
import { VisualizerService } from '../../../../services/visualizerService/visualizer-service.service';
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

/** A new brew without a template starts with a bean, a method and a grinder. */
describe('BrewAddComponent preselection of a new brew', () => {
  let beans: Entry[];
  let preparations: Entry[];
  let mills: Entry[];

  beforeEach(() => {
    beans = [];
    preparations = [];
    mills = [];
    const storage = (entries: () => Entry[]) => ({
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
        stub(
          UIMillStorage,
          storage(() => mills),
        ),
        stub(UISettingsStorage, { getSettings: () => new Settings() }),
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
          UIHelper,
          TextToSpeechService,
          TranslateService,
        ].map((token) => stub(token)),
      ],
    });
  });

  const created = () =>
    TestBed.runInInjectionContext(() => new BrewAddComponent()).data;

  it('picks the alphabetically first bean, method and grinder', () => {
    beans = [entry('Kenya'), entry('Brazil'), entry('Ethiopia')];
    preparations = [entry('V60'), entry('Aeropress')];
    mills = [entry('Niche'), entry('Comandante')];

    const brew = created();

    expect(brew.bean).toBe('brazil');
    expect(brew.method_of_preparation).toBe('aeropress');
    expect(brew.mill).toBe('comandante');
  });

  it('skips archived ones', () => {
    beans = [entry('Brazil', true), entry('Kenya')];
    preparations = [entry('Aeropress', true), entry('V60')];
    mills = [entry('Comandante', true), entry('Niche')];

    const brew = created();

    expect(brew.bean).toBe('kenya');
    expect(brew.method_of_preparation).toBe('v60');
    expect(brew.mill).toBe('niche');
  });

  it('picks nothing when there is nothing or only archived ones', () => {
    beans = [entry('Brazil', true)];

    const brew = created();

    expect(brew.bean).toBeUndefined();
    expect(brew.method_of_preparation).toBeUndefined();
    expect(brew.mill).toBeUndefined();
  });
});
