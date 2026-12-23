import { TestBed } from '@angular/core/testing';

import { ModalController, Platform } from '@ionic/angular';

import { CoffeeBluetoothDevicesService } from '../../../../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UIBrewHelper } from '../../../../services/uiBrewHelper';
import { UIImage } from '../../../../services/uiImage';
import { UILog } from '../../../../services/uiLog';
import { UIPreparationStorage } from '../../../../services/uiPreparationStorage';
import { BrewCommands } from '../../../../stores/brews/brew-commands';
import { BrewAddComponent } from '../brew-add.component';
import { brewAddStubs, stub } from './brew-add-stubs';

describe('BrewAddComponent leaving the form', () => {
  let component: BrewAddComponent;
  let uiAlert: Record<string, jasmine.Spy>;
  let showConfirm: jasmine.Spy;
  let modalDismiss: jasmine.Spy;
  let deleteAddedPhotos: jasmine.Spy;
  let cleanInvisibleBrewData: jasmine.Spy;
  /** Ends the store of the brew, which a save waits for. */
  let store: (saved: boolean) => void;
  let timerRunning: boolean;

  beforeEach(() => {
    uiAlert = jasmine.createSpyObj('UIAlert', {
      showConfirm: Promise.resolve('NO'),
      showLoadingMessage: Promise.resolve(),
      hideLoadingSpinner: Promise.resolve(),
      showMessage: Promise.resolve(),
      showMessageWithDetails: Promise.resolve(),
    });
    showConfirm = uiAlert.showConfirm;
    modalDismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    deleteAddedPhotos = jasmine.createSpy('deleteAddedPhotos').and.resolveTo();
    cleanInvisibleBrewData = jasmine.createSpy('cleanInvisibleBrewData');
    timerRunning = false;
    const stored = new Promise((resolve) => {
      store = (saved) => resolve({ saved });
    });
    TestBed.configureTestingModule({
      providers: [
        ...brewAddStubs(),
        stub(UIAlert, uiAlert),
        stub(ModalController, { dismiss: modalDismiss }),
        stub(Platform, {
          backButton: {
            subscribeWithPriority: () => ({ unsubscribe: () => undefined }),
          },
        }),
        stub(UIImage, { deleteAddedPhotos }),
        stub(UILog, jasmine.createSpyObj('UILog', ['log', 'error'])),
        stub(UIBrewHelper, { cleanInvisibleBrewData }),
        stub(UIPreparationStorage, {
          getAllEntries: (): unknown[] => [],
          getByUUID: () => ({ use_custom_parameters: false }),
        }),
        stub(CoffeeBluetoothDevicesService, { getScale: () => null }),
        stub(BrewCommands, { add: () => stored }),
      ],
    });
    component = TestBed.runInInjectionContext(() => new BrewAddComponent());
    component.data.grind_weight = 18;
    component.brewBrewing = {
      endAutomaticSave: () => undefined,
      shotImport: () => undefined,
      timer: { isTimerRunning: () => timerRunning },
      brewBrewingGraphEl: {
        flow_profile_raw: { weight: [], pressureFlow: [], temperatureFlow: [] },
        stopScaleTimer: () => undefined,
      },
    } as unknown as BrewAddComponent['brewBrewing'];
  });

  it('closes without asking when only the form filled in values', async () => {
    component.brewLoaded();
    component.data.coordinates = {
      ...component.data.coordinates,
      latitude: 52.5,
    };

    await component.confirmDismiss();

    expect(showConfirm).not.toHaveBeenCalled();
    expect(modalDismiss).toHaveBeenCalledTimes(1);
  });

  it('asks once the user changed a value', async () => {
    component.brewLoaded();
    component.data.grind_weight = 17;

    await component.confirmDismiss();

    expect(showConfirm).toHaveBeenCalledTimes(1);
    expect(modalDismiss).not.toHaveBeenCalled();
  });

  it('asks when the user typed before the form had loaded', async () => {
    component.noteInput();
    component.brewLoaded();

    await component.confirmDismiss();

    expect(showConfirm).toHaveBeenCalledTimes(1);
  });

  it('does not count events after loading as input by themselves', async () => {
    component.brewLoaded();
    component.noteInput();

    await component.confirmDismiss();

    expect(showConfirm).not.toHaveBeenCalled();
  });

  it('asks while the timer runs', async () => {
    component.brewLoaded();
    timerRunning = true;

    await component.confirmDismiss();

    expect(showConfirm).toHaveBeenCalledTimes(1);
  });

  it('asks when the scale wrote a flow profile', async () => {
    component.brewLoaded();
    component.brewBrewing.brewBrewingGraphEl.flow_profile_raw.weight.push(
      {} as never,
    );

    await component.confirmDismiss();

    expect(showConfirm).toHaveBeenCalledTimes(1);
  });

  it('stays while the brew is saved, and can be left again once that failed', async () => {
    component.brewLoaded();

    const saving = component.finish();
    await component.confirmDismiss();
    expect(deleteAddedPhotos).not.toHaveBeenCalled();
    expect(modalDismiss).not.toHaveBeenCalled();

    store(false);
    await saving;
    await component.confirmDismiss();
    expect(deleteAddedPhotos).toHaveBeenCalledOnceWith(component.data);
    expect(modalDismiss).toHaveBeenCalledTimes(1);
  });

  it('can be left after an error, also where the spinner cannot be hidden', async () => {
    component.brewLoaded();
    cleanInvisibleBrewData.and.throwError('no mill');
    uiAlert.hideLoadingSpinner.and.rejectWith(new Error('gone'));

    await expectAsync(component.finish()).toBeRejectedWithError('gone');
    expect(modalDismiss).not.toHaveBeenCalled();

    await component.confirmDismiss();
    expect(modalDismiss).toHaveBeenCalledTimes(1);
  });
});
