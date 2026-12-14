import { Subject, Subscription } from 'rxjs';

import { Brew } from '../../../../classes/brew/brew';
import { SCALE_TIMER_COMMAND } from '../../../../classes/devices';
import { SettingsPopoverBluetoothActionsComponent } from '../../../settings/settings-popover-bluetooth-actions/settings-popover-bluetooth-actions.component';
import { BrewAddComponent } from '../brew-add.component';

/** Bar, keyboard, screen, scale and leaving around a new brew. */
describe('BrewAddComponent around the brew', () => {
  let component: BrewAddComponent;
  let brewing: { barPressed: jasmine.Spy };
  let modalController: { dismiss: jasmine.Spy; create: jasmine.Spy };
  let uiHelper: { deviceAllowSleepAgain: jasmine.Spy };
  let visualizerService: { uploadToVisualizer: jasmine.Spy };
  let scale: { setTimer: jasmine.Spy } | null;
  let settings: Record<string, unknown>;

  beforeEach(() => {
    scale = null;
    settings = { wake_lock: true };
    brewing = { barPressed: jasmine.createSpy('barPressed') };
    modalController = jasmine.createSpyObj('ModalController', [
      'dismiss',
      'create',
    ]);
    uiHelper = jasmine.createSpyObj('UIHelper', ['deviceAllowSleepAgain']);
    visualizerService = {
      uploadToVisualizer: jasmine.createSpy('uploadToVisualizer'),
    };
    component = Object.assign(Object.create(BrewAddComponent.prototype), {
      brewBrewing: brewing,
      modalController,
      uiHelper,
      visualizerService,
      settings,
      bleManager: { getScale: () => scale },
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

  it('hides the footer while the keyboard is shown', () => {
    const shown: boolean[] = [];
    Object.assign(component, {
      showFooter: { set: (v: boolean) => shown.push(v) },
    });

    component.hideFooter();
    component.showFooterAgain();

    expect(shown).toEqual([false, true]);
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

  it('stops the timer of a connected scale when leaving', async () => {
    scale = { setTimer: jasmine.createSpy('setTimer') };

    await component.dismiss();

    expect(scale.setTimer).toHaveBeenCalledOnceWith(SCALE_TIMER_COMMAND.STOP);
    expect(modalController.dismiss).toHaveBeenCalledOnceWith(
      { dismissed: true },
      undefined,
      BrewAddComponent.COMPONENT_ID,
    );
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

  it('ends both event subscriptions when the form goes', () => {
    const save = new Subject<void>();
    const close = new Subject<void>();
    const automatic: Subscription = save.subscribe();
    const closing: Subscription = close.subscribe();
    component.automaticSaveSubscription = automatic;
    component.closeBrewScreenSubscription = closing;

    component.ngOnDestroy();

    expect(automatic.closed).toBeTrue();
    expect(closing.closed).toBeTrue();
    expect(component.automaticSaveSubscription).toBeUndefined();
    expect(component.closeBrewScreenSubscription).toBeUndefined();
  });

  it('stops saving automatically once detached', () => {
    const automatic = new Subject<void>().subscribe();
    component.automaticSaveSubscription = automatic;

    component.deattachBrewAutoSave();

    expect(automatic.closed).toBeTrue();
    expect(component.automaticSaveSubscription).toBeUndefined();
  });

  describe('automatic visualizer upload', () => {
    function upload(_brew: Brew): void {
      (
        component as unknown as {
          manageUploadToVisualizer: (_b: Brew) => void;
        }
      ).manageUploadToVisualizer(_brew);
    }

    beforeEach(() => {
      settings.visualizer_active = true;
      settings.visualizer_upload_automatic = true;
    });

    it('uploads a brew with a graph', () => {
      const brew = new Brew();
      brew.flow_profile = 'brews/b_flow_profile.json';

      upload(brew);

      expect(visualizerService.uploadToVisualizer).toHaveBeenCalledOnceWith(
        brew,
      );
    });

    it('uploads nothing for a brew without a graph', () => {
      upload(new Brew());

      expect(visualizerService.uploadToVisualizer).not.toHaveBeenCalled();
    });

    it('uploads nothing while automatic upload is off', () => {
      settings.visualizer_upload_automatic = false;
      const brew = new Brew();
      brew.flow_profile = 'brews/b_flow_profile.json';

      upload(brew);

      expect(visualizerService.uploadToVisualizer).not.toHaveBeenCalled();
    });
  });
});
