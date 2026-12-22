import { AlertController, ModalController, Platform } from '@ionic/angular';

import { Settings } from '../../../../classes/settings/settings';
import { BrewTrackingService } from '../../../../services/brewTracking/brew-tracking.service';
import { CoffeeBluetoothDevicesService } from '../../../../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIBrewHelper } from '../../../../services/uiBrewHelper';
import { UIBrewStorage } from '../../../../services/uiBrewStorage';
import { UIFileHelper } from '../../../../services/uiFileHelper';
import { UIHelper } from '../../../../services/uiHelper';
import { UIImage } from '../../../../services/uiImage';
import { UILog } from '../../../../services/uiLog';
import { UIPreparationHelper } from '../../../../services/uiPreparationHelper';
import { UISettingsStorage } from '../../../../services/uiSettingsStorage';
import { UIToast } from '../../../../services/uiToast';
import { VisualizerService } from '../../../../services/visualizerService/visualizer-service.service';
import { stub } from '../../brew-add/__tests__/brew-add-stubs';

/**
 * All the form of an edited brew injects. A test builds the real form with
 * them and provides what it needs after them.
 */
export function brewEditStubs(): ReturnType<typeof stub>[] {
  return [
    stub(UISettingsStorage, { getSettings: () => new Settings() }),
    ...[
      AlertController,
      BrewTrackingService,
      CoffeeBluetoothDevicesService,
      ModalController,
      Platform,
      UIAlert,
      UIAnalytics,
      UIBrewHelper,
      UIBrewStorage,
      UIFileHelper,
      UIHelper,
      UIImage,
      UILog,
      UIPreparationHelper,
      UIToast,
      VisualizerService,
    ].map((token) => stub(token)),
  ];
}
