import { signal } from '@angular/core';

import { Subscription } from 'rxjs';

import { SCALE_TIMER_COMMAND } from '../../../../classes/devices';
import type { BrewBarAction } from '../../../../components/ui/brew-bar/brew-bar.component';
import BREW_TRACKING from '../../../../data/tracking/brewTracking';
import { SettingsPopoverBluetoothActionsComponent } from '../../../settings/settings-popover-bluetooth-actions/settings-popover-bluetooth-actions.component';
import { BrewAddComponent } from '../brew-add.component';

interface BarOwner {
  barPressed(_action: BrewBarAction): void;
}

/** What the add form does around saving: bar, keyboard, screen, leaving. */
describe('BrewAddComponent actions', () => {
  let component: BrewAddComponent;
  let modalController: { dismiss: jasmine.Spy; create: jasmine.Spy };
  let uiHelper: {
    deviceKeepAwake: jasmine.Spy;
    deviceAllowSleepAgain: jasmine.Spy;
  };
  let trackEvent: jasmine.Spy;
  let barPressed: jasmine.Spy;
  let scale: { setTimer: jasmine.Spy } | null;

  beforeEach(() => {
    modalController = {
      dismiss: jasmine.createSpy('dismiss'),
      create: jasmine.createSpy('create'),
    };
    uiHelper = {
      deviceKeepAwake: jasmine.createSpy('deviceKeepAwake'),
      deviceAllowSleepAgain: jasmine.createSpy('deviceAllowSleepAgain'),
    };
    trackEvent = jasmine.createSpy('trackEvent');
    barPressed = jasmine.createSpy('barPressed');
    scale = null;
    component = Object.assign(Object.create(BrewAddComponent.prototype), {
      settings: { wake_lock: false, track_brew_coordinates: false },
      showFooter: signal(true),
      modalController,
      uiHelper,
      uiAnalytics: { trackEvent },
      bleManager: { getScale: () => scale },
      brewBrewing: { barPressed },
    }) as BrewAddComponent;
  });

  it('saves the brew from the bar and leaves the other bar actions to the form', () => {
    const finish = spyOn(component, 'finish').and.resolveTo();
    const press = (_action: BrewBarAction) =>
      (component as unknown as BarOwner).barPressed(_action);

    press('save');
    press('tare');

    expect(finish).toHaveBeenCalledTimes(1);
    expect(barPressed).toHaveBeenCalledOnceWith('tare');
  });

  it('hides the footer while the keyboard is shown', () => {
    component.hideFooter();
    expect(component.showFooter()).toBeFalse();

    component.showFooterAgain();
    expect(component.showFooter()).toBeTrue();
  });

  it('counts the opened form and keeps the screen awake when the setting asks for it', () => {
    component.settings.wake_lock = true;

    component.ionViewDidEnter();
    component.ionViewWillLeave();

    expect(trackEvent).toHaveBeenCalledOnceWith(
      BREW_TRACKING.TITLE,
      BREW_TRACKING.ACTIONS.ADD,
    );
    expect(uiHelper.deviceKeepAwake).toHaveBeenCalledTimes(1);
    expect(uiHelper.deviceAllowSleepAgain).toHaveBeenCalledTimes(1);
  });

  it('leaves the screen alone without the setting', () => {
    component.ionViewDidEnter();
    component.ionViewWillLeave();

    expect(uiHelper.deviceKeepAwake).not.toHaveBeenCalled();
    expect(uiHelper.deviceAllowSleepAgain).not.toHaveBeenCalled();
  });

  it('starts no Magic Tap action once the form was left', async () => {
    const timerStartPressed = jasmine.createSpy('timerStartPressed');
    Object.assign(component, {
      brewBrewing: { timer: {}, timerStartPressed },
    });
    component.ionViewDidEnter();
    component.ionViewWillLeave();

    await component.handleVoiceOverMagicTap();

    expect(timerStartPressed).not.toHaveBeenCalled();
  });

  it('stops the timer of a connected scale when it closes', async () => {
    scale = { setTimer: jasmine.createSpy('setTimer') };

    await component.dismiss();

    expect(scale.setTimer).toHaveBeenCalledOnceWith(SCALE_TIMER_COMMAND.STOP);
    expect(modalController.dismiss).toHaveBeenCalledOnceWith(
      { dismissed: true },
      undefined,
      BrewAddComponent.COMPONENT_ID,
    );
  });

  it('opens the device actions as a sheet and waits until it closes', async () => {
    const popover = {
      present: jasmine.createSpy('present').and.resolveTo(),
      onWillDismiss: jasmine.createSpy('onWillDismiss').and.resolveTo({}),
    };
    modalController.create.and.resolveTo(popover);

    await component.popoverActionsBrew();

    expect(modalController.create).toHaveBeenCalledOnceWith(
      jasmine.objectContaining({
        component: SettingsPopoverBluetoothActionsComponent,
        id: SettingsPopoverBluetoothActionsComponent.COMPONENT_ID,
      }),
    );
    expect(popover.present).toHaveBeenCalled();
    expect(popover.onWillDismiss).toHaveBeenCalled();
  });

  it('ends the automatic save and the close request when it is destroyed', () => {
    const automaticSave = new Subscription();
    const closeScreen = new Subscription();
    component.automaticSaveSubscription = automaticSave;
    component.closeBrewScreenSubscription = closeScreen;

    component.ngOnDestroy();

    expect(automaticSave.closed).toBeTrue();
    expect(closeScreen.closed).toBeTrue();
    expect(component.automaticSaveSubscription).toBeUndefined();
    expect(component.closeBrewScreenSubscription).toBeUndefined();
  });
});
