import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { AlertController, ModalController, Platform } from '@ionic/angular';

import { Settings } from '../../../../classes/settings/settings';
import type { BrewBarPhase } from '../../../../components/ui/brew-bar/brew-bar.component';
import { BrewTrackingService } from '../../../../services/brewTracking/brew-tracking.service';
import { CoffeeBluetoothDevicesService } from '../../../../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIBrewHelper } from '../../../../services/uiBrewHelper';
import { UIBrewStorage } from '../../../../services/uiBrewStorage';
import { UIFileHelper } from '../../../../services/uiFileHelper';
import { UIHelper } from '../../../../services/uiHelper';
import { UIImage } from '../../../../services/uiImage';
import { UIPreparationHelper } from '../../../../services/uiPreparationHelper';
import { UISettingsStorage } from '../../../../services/uiSettingsStorage';
import { UIToast } from '../../../../services/uiToast';
import { VisualizerService } from '../../../../services/visualizerService/visualizer-service.service';
import { BrewEditComponent } from '../brew-edit.component';

interface BarView {
  headSave: () => boolean;
  barPressed: (_action: string) => void;
  brewForm: () => unknown;
  brewBrewing: unknown;
}

/**
 * Editing a brew saves from the head until its timer ran; from then on the
 * bar "Brewing" saves, and its other buttons go to the form. The screen stays
 * on while editing when the settings say so.
 */
describe('BrewEditComponent bar and screen', () => {
  let component: BrewEditComponent;
  let view: BarView;
  let settings: Settings;
  let uiHelper: jasmine.SpyObj<
    Pick<UIHelper, 'deviceKeepAwake' | 'deviceAllowSleepAgain'>
  >;

  beforeEach(() => {
    settings = new Settings();
    uiHelper = jasmine.createSpyObj('UIHelper', [
      'deviceKeepAwake',
      'deviceAllowSleepAgain',
    ]);
    const stub = (token: unknown, value: unknown = {}) => ({
      provide: token,
      useValue: value,
    });
    TestBed.configureTestingModule({
      providers: [
        stub(UISettingsStorage, { getSettings: () => settings }),
        ...[
          ModalController,
          AlertController,
          Platform,
          UIBrewStorage,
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
        ].map((token) => stub(token)),
        stub(UIHelper, uiHelper),
      ],
    });
    component = TestBed.runInInjectionContext(() => new BrewEditComponent());
    view = component as unknown as BarView;
  });

  /** The form as the view query finds it, in the given phase of the bar. */
  const formIn = (phase: BrewBarPhase | undefined) => {
    view.brewForm = signal(
      phase === undefined ? undefined : { barButtons: () => ({ phase }) },
    );
  };

  it('saves from the head while no form is there yet', () => {
    formIn(undefined);
    expect(view.headSave()).toBeTrue();
  });

  it('saves from the head before the brew', () => {
    formIn('before');
    expect(view.headSave()).toBeTrue();
  });

  it('keeps the head save while the timer waits for the scale', () => {
    formIn('waiting');
    expect(view.headSave()).toBeTrue();
  });

  it('leaves saving to the bar once the timer runs or ran', () => {
    formIn('running');
    expect(view.headSave()).toBeFalse();
  });

  it('leaves saving to the bar after the brew is done', () => {
    formIn('done');
    expect(view.headSave()).toBeFalse();
  });

  it('saves the brew with "Save" in the bar', () => {
    const update = spyOn(component, 'updateBrew').and.resolveTo();
    const barPressed = jasmine.createSpy('barPressed');
    view.brewBrewing = { barPressed };

    view.barPressed('save');

    expect(update).toHaveBeenCalledTimes(1);
    expect(barPressed).not.toHaveBeenCalled();
  });

  it('hands the other buttons of the bar to the form', () => {
    const update = spyOn(component, 'updateBrew').and.resolveTo();
    const barPressed = jasmine.createSpy('barPressed');
    view.brewBrewing = { barPressed };

    view.barPressed('finish');

    expect(barPressed).toHaveBeenCalledOnceWith('finish');
    expect(update).not.toHaveBeenCalled();
  });

  it('ignores a button before the form is there', () => {
    view.brewBrewing = undefined;
    expect(() => view.barPressed('start')).not.toThrow();
  });

  it('keeps the screen on while editing when the setting asks for it', () => {
    settings.wake_lock = true;

    component.ionViewDidEnter();
    expect(uiHelper.deviceKeepAwake).toHaveBeenCalledTimes(1);

    component.ionViewWillLeave();
    expect(uiHelper.deviceAllowSleepAgain).toHaveBeenCalledTimes(1);
  });

  it('leaves the screen alone without the setting', () => {
    settings.wake_lock = false;

    component.ionViewDidEnter();
    component.ionViewWillLeave();

    expect(uiHelper.deviceKeepAwake).not.toHaveBeenCalled();
    expect(uiHelper.deviceAllowSleepAgain).not.toHaveBeenCalled();
  });
});
