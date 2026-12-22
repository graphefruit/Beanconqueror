import { TestBed } from '@angular/core/testing';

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
import { BrewEditComponent } from '../brew-edit.component';

/**
 * The form fills itself in after it is shown and only then takes its starting
 * point; until then it is marked busy, for a screen reader and for tests.
 */
describe('BrewEditComponent while the form fills itself in', () => {
  beforeEach(() => {
    const stub = (token: unknown, value: unknown = {}) => ({
      provide: token,
      useValue: value,
    });
    TestBed.configureTestingModule({
      providers: [
        stub(UISettingsStorage, { getSettings: () => new Settings() }),
        ...[
          ModalController,
          AlertController,
          Platform,
          UIBrewStorage,
          UIHelper,
          UIToast,
          UIBrewHelper,
          UIPreparationHelper,
          BrewTrackingService,
          UIAnalytics,
          CoffeeBluetoothDevicesService,
          UIAlert,
          VisualizerService,
          UIFileHelper,
          UIImage,
          UILog,
        ].map((token) => stub(token)),
      ],
    });
  });

  it('is busy until the form has filled itself in', () => {
    const component = TestBed.runInInjectionContext(
      () => new BrewEditComponent(),
    );

    expect(component.filling()).toBeTrue();

    component.brewLoaded();

    expect(component.filling()).toBeFalse();
  });
});
