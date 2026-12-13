import { Subject } from 'rxjs';

import { SCALE_TIMER_COMMAND } from '../../../../classes/devices';
import { SettingsPopoverBluetoothActionsComponent } from '../../../settings/settings-popover-bluetooth-actions/settings-popover-bluetooth-actions.component';
import { BrewAddComponent } from '../brew-add.component';

describe('BrewAddComponent around the form', () => {
  let component: BrewAddComponent;
  let uiHelper: Record<
    'deviceKeepAwake' | 'deviceAllowSleepAgain',
    jasmine.Spy
  >;
  let modalController: Record<'create' | 'dismiss', jasmine.Spy>;
  let scale: { setTimer: jasmine.Spy } | null;
  let brewing: { barPressed: jasmine.Spy };

  beforeEach(() => {
    uiHelper = jasmine.createSpyObj('UIHelper', [
      'deviceKeepAwake',
      'deviceAllowSleepAgain',
    ]);
    modalController = jasmine.createSpyObj('ModalController', [
      'create',
      'dismiss',
    ]);
    scale = null;
    brewing = jasmine.createSpyObj('BrewBrewingComponent', ['barPressed']);
    component = Object.assign(Object.create(BrewAddComponent.prototype), {
      settings: { wake_lock: false, track_brew_coordinates: false },
      uiHelper,
      modalController,
      brewBrewing: brewing,
      uiAnalytics: jasmine.createSpyObj('UIAnalytics', ['trackEvent']),
      bleManager: { getScale: () => scale },
    }) as BrewAddComponent;
  });

  it('keeps the screen awake while the form shows, when the person wants it', () => {
    component.ionViewDidEnter();
    component.ionViewWillLeave();
    expect(uiHelper.deviceKeepAwake).not.toHaveBeenCalled();

    component.settings.wake_lock = true;
    component.ionViewDidEnter();
    component.ionViewWillLeave();

    expect(uiHelper.deviceKeepAwake).toHaveBeenCalledTimes(1);
    expect(uiHelper.deviceAllowSleepAgain).toHaveBeenCalledTimes(1);
  });

  it('stops the timer of a connected scale when it closes', async () => {
    const setTimer = jasmine.createSpy('setTimer');
    scale = { setTimer };

    await component.dismiss();

    expect(setTimer).toHaveBeenCalledOnceWith(SCALE_TIMER_COMMAND.STOP);
    expect(modalController.dismiss).toHaveBeenCalledOnceWith(
      { dismissed: true },
      undefined,
      BrewAddComponent.COMPONENT_ID,
    );
  });

  it('saves from the bar and hands every other action of the bar to the form', () => {
    const finish = spyOn(component, 'finish').and.resolveTo();
    const bar = component as unknown as { barPressed(action: string): void };

    bar.barPressed('save');
    bar.barPressed('pause');

    expect(finish).toHaveBeenCalledTimes(1);
    expect(brewing.barPressed).toHaveBeenCalledOnceWith('pause');
  });

  it('opens the Bluetooth actions as a sheet', async () => {
    const sheet = jasmine.createSpyObj('HTMLIonModalElement', {
      present: Promise.resolve(),
      onWillDismiss: Promise.resolve({}),
    });
    modalController.create.and.resolveTo(sheet);

    await component.popoverActionsBrew();

    expect(modalController.create).toHaveBeenCalledOnceWith(
      jasmine.objectContaining({
        component: SettingsPopoverBluetoothActionsComponent,
        id: SettingsPopoverBluetoothActionsComponent.COMPONENT_ID,
        handleBehavior: 'none',
      }),
    );
    expect(sheet.present).toHaveBeenCalled();
  });

  it('hears no automatic save and no request to close once it is gone', () => {
    const save = new Subject<void>();
    const close = new Subject<void>();
    const finish = spyOn(component, 'finish').and.resolveTo();
    const dismiss = spyOn(component, 'dismiss').and.resolveTo();
    component.automaticSaveSubscription = save.subscribe(
      () => void component.finish(true),
    );
    component.closeBrewScreenSubscription = close.subscribe(
      () => void component.dismiss(),
    );

    component.ngOnDestroy();
    save.next();
    close.next();

    expect(finish).not.toHaveBeenCalled();
    expect(dismiss).not.toHaveBeenCalled();
    expect(component.automaticSaveSubscription).toBeUndefined();
    expect(component.closeBrewScreenSubscription).toBeUndefined();
  });
});
