import { SettingsPopoverBluetoothActionsComponent } from '../../../settings/settings-popover-bluetooth-actions/settings-popover-bluetooth-actions.component';
import { BrewAddComponent } from '../brew-add.component';

/** Bar, screen, scale and leaving around a new brew. */
describe('BrewAddComponent around the brew', () => {
  let component: BrewAddComponent;
  let brewing: { barPressed: jasmine.Spy };
  let automaticSave: { stop: jasmine.Spy };
  let modalController: { dismiss: jasmine.Spy; create: jasmine.Spy };
  let uiHelper: { deviceAllowSleepAgain: jasmine.Spy };
  let settings: Record<string, unknown>;

  beforeEach(() => {
    settings = { wake_lock: true };
    brewing = jasmine.createSpyObj('BrewBrewingComponent', [
      'barPressed',
      'stopScaleTimer',
    ]);
    automaticSave = jasmine.createSpyObj('AutomaticSave', ['stop']);
    modalController = jasmine.createSpyObj('ModalController', [
      'dismiss',
      'create',
    ]);
    uiHelper = jasmine.createSpyObj('UIHelper', ['deviceAllowSleepAgain']);
    component = Object.assign(Object.create(BrewAddComponent.prototype), {
      brewBrewing: brewing,
      automaticSave,
      modalController,
      uiHelper,
      settings,
      uiLog: jasmine.createSpyObj('UILog', ['log']),
    });
  });

  function press(_action: string): void {
    (component as unknown as { barPressed: (_a: string) => void }).barPressed(
      _action,
    );
  }

  it('saves from the bar and hands every other action to the form', () => {
    const finish = spyOn(component, 'finish').and.resolveTo();

    press('pause');
    press('save');

    expect(brewing.barPressed).toHaveBeenCalledOnceWith('pause');
    expect(finish).toHaveBeenCalledOnceWith();
  });

  it('lets the screen sleep again when leaving with the wake lock on', () => {
    component.ionViewWillLeave();

    expect(uiHelper.deviceAllowSleepAgain).toHaveBeenCalledTimes(1);
  });

  it('leaves the screen alone when leaving without the wake lock', () => {
    settings.wake_lock = false;

    component.ionViewWillLeave();

    expect(uiHelper.deviceAllowSleepAgain).not.toHaveBeenCalled();
  });

  it('ends the countdown of automatic saving before it closes', async () => {
    await component.dismiss();

    expect(automaticSave.stop).toHaveBeenCalledBefore(modalController.dismiss);
  });

  it('opens the device actions as a half sheet and waits until it closes', async () => {
    const popover = jasmine.createSpyObj('HTMLIonModalElement', {
      present: Promise.resolve(),
      onWillDismiss: Promise.resolve({}),
    });
    modalController.create.and.resolveTo(popover);

    await component.popoverActionsBrew();

    expect(modalController.create).toHaveBeenCalledOnceWith(
      jasmine.objectContaining({
        component: SettingsPopoverBluetoothActionsComponent,
        initialBreakpoint: 0.5,
        handleBehavior: 'none',
      }),
    );
    expect(popover.present).toHaveBeenCalledBefore(popover.onWillDismiss);
  });
});
