import { ElementRef } from '@angular/core';

import { AlertController, ModalController, Platform } from '@ionic/angular';

import { TranslateService } from '@ngx-translate/core';

import { Settings } from '../../../../classes/settings/settings';
import { BrewTrackingService } from '../../../../services/brewTracking/brew-tracking.service';
import { CoffeeBluetoothDevicesService } from '../../../../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { TextToSpeechService } from '../../../../services/textToSpeech/text-to-speech.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIBeanHelper } from '../../../../services/uiBeanHelper';
import { UIBeanStorage } from '../../../../services/uiBeanStorage';
import { UIBrewHelper } from '../../../../services/uiBrewHelper';
import { UIFileHelper } from '../../../../services/uiFileHelper';
import { UIHealthKit } from '../../../../services/uiHealthKit';
import { UIHelper } from '../../../../services/uiHelper';
import { UIImage } from '../../../../services/uiImage';
import { UILog } from '../../../../services/uiLog';
import { UIPreparationHelper } from '../../../../services/uiPreparationHelper';
import { UIPreparationStorage } from '../../../../services/uiPreparationStorage';
import { UISettingsStorage } from '../../../../services/uiSettingsStorage';
import { UIToast } from '../../../../services/uiToast';
import { VisualizerService } from '../../../../services/visualizerService/visualizer-service.service';
import { BeanCommands } from '../../../../stores/beans/bean-commands';
import { BeanUsageStore } from '../../../../stores/beans/bean-usage.store';
import { BrewCommands } from '../../../../stores/brews/brew-commands';
import { BrewUsageStore } from '../../../../stores/brews/brew-usage.store';
import { AppClock } from '../../../../stores/core/app-clock';
import { MillStore } from '../../../../stores/mills/mill.store';
import { SettingsStore } from '../../../../stores/settings/settings.store';

/** Stands in for a service, with nothing in it unless a value is given. */
export const stub = (token: unknown, value: unknown = {}) => ({
  provide: token,
  useValue: value,
});

/**
 * All the form of a new brew and what saves it inject, without beans, methods
 * and grinders. A test builds the real form with them and provides what it
 * needs after them.
 */
export function brewAddStubs(): ReturnType<typeof stub>[] {
  const empty = { getAllEntries: (): unknown[] => [] };
  return [
    stub(UIBeanStorage, empty),
    stub(UIPreparationStorage, empty),
    stub(MillStore, { entries: (): unknown[] => [] }),
    stub(UISettingsStorage, { getSettings: () => new Settings() }),
    stub(SettingsStore, { settings: () => new Settings() }),
    stub(BrewUsageStore, { byPreparation: () => new Map() }),
    stub(UIHelper, { cloneData: (value: unknown[]) => [...value] }),
    stub(AppClock, { today: () => Date.now() }),
    stub(ElementRef, new ElementRef(document.createElement('div'))),
    ...[
      AlertController,
      BeanCommands,
      BeanUsageStore,
      BrewCommands,
      BrewTrackingService,
      CoffeeBluetoothDevicesService,
      ModalController,
      Platform,
      TextToSpeechService,
      TranslateService,
      UIAlert,
      UIAnalytics,
      UIBeanHelper,
      UIBrewHelper,
      UIFileHelper,
      UIHealthKit,
      UIImage,
      UILog,
      UIPreparationHelper,
      UIToast,
      VisualizerService,
    ].map((token) => stub(token)),
  ];
}
