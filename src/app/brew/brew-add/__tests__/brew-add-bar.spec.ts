import {
  createEnvironmentInjector,
  ElementRef,
  EnvironmentInjector,
  runInInjectionContext,
  signal,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { AlertController, ModalController, Platform } from '@ionic/angular';

import { TranslateService } from '@ngx-translate/core';
import { EMPTY, Subject } from 'rxjs';

import { Settings } from '../../../../classes/settings/settings';
import { AppEventType } from '../../../../enums/appEvent/appEvent';
import type { BrewBarPhase } from '../../../../interfaces/brew/brew-bar';
import { BrewTrackingService } from '../../../../services/brewTracking/brew-tracking.service';
import { CoffeeBluetoothDevicesService } from '../../../../services/coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { HapticService } from '../../../../services/hapticService/haptic.service';
import { EventQueueService } from '../../../../services/queueService/queue-service.service';
import { TextToSpeechService } from '../../../../services/textToSpeech/text-to-speech.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIBeanHelper } from '../../../../services/uiBeanHelper';
import { UIBeanStorage } from '../../../../services/uiBeanStorage';
import { UIBrewHelper } from '../../../../services/uiBrewHelper';
import { UIBrewStorage } from '../../../../services/uiBrewStorage';
import { UIHealthKit } from '../../../../services/uiHealthKit';
import { UIHelper } from '../../../../services/uiHelper';
import { UILog } from '../../../../services/uiLog';
import { UIPreparationHelper } from '../../../../services/uiPreparationHelper';
import { UIPreparationStorage } from '../../../../services/uiPreparationStorage';
import { UISettingsStorage } from '../../../../services/uiSettingsStorage';
import { UIToast } from '../../../../services/uiToast';
import { VisualizerService } from '../../../../services/visualizerService/visualizer-service.service';
import { BeanUsageStore } from '../../../../stores/beans/bean-usage.store';
import { BrewUsageStore } from '../../../../stores/brews/brew-usage.store';
import { AppClock } from '../../../../stores/core/app-clock';
import { MillStore } from '../../../../stores/mills/mill.store';
import { BrewAddComponent } from '../brew-add.component';

interface BarView {
  headSave: () => boolean;
  barPressed: (_action: string) => void;
  brewForm: () => unknown;
  brewBrewing: unknown;
  formShown: () => boolean;
  barShown: () => boolean;
}

/** After the next frame and the task queued in it. */
async function afterFrame(): Promise<void> {
  await new Promise((resolve) => requestAnimationFrame(resolve));
  await new Promise((resolve) => setTimeout(resolve));
}

/**
 * A new brew saves from the head until its timer ran; from then on the bar
 * "Brewing" saves, and its other buttons go to the form. The head names the
 * kind of brew, and the machine can save or close the form.
 */
describe('BrewAddComponent head, bar and machine events', () => {
  let component: BrewAddComponent;
  let view: BarView;
  let events: Map<AppEventType, Subject<unknown>>;

  beforeEach(() => {
    events = new Map();
    const on = (_type: AppEventType) => {
      const subject = new Subject<unknown>();
      events.set(_type, subject);
      return subject;
    };
    const stub = (token: unknown, value: unknown = {}) => ({
      provide: token,
      useValue: value,
    });
    const empty = {
      getAllEntries: (): unknown[] => [],
      getRawEntries: (): unknown[] => [],
      attachOnEvent: () => EMPTY,
      storageReady: () => Promise.resolve(),
      isRead: () => true,
    };
    TestBed.configureTestingModule({
      providers: [
        stub(UIBeanStorage, empty),
        stub(UIPreparationStorage, empty),
        stub(MillStore, { entries: (): unknown[] => [] }),
        stub(UISettingsStorage, { getSettings: () => new Settings() }),
        stub(BrewUsageStore, { byPreparation: () => new Map() }),
        stub(UIHelper, { cloneData: (value: unknown[]) => [...value] }),
        stub(AppClock, { today: () => Date.now() }),
        stub(EventQueueService, { on }),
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
          UIBeanHelper,
          BeanUsageStore,
          TextToSpeechService,
          TranslateService,
        ].map((token) => stub(token)),
      ],
    });
    component = TestBed.runInInjectionContext(() => new BrewAddComponent());
    view = component as unknown as BarView;
  });

  /** The form as the view query finds it, in the given phase of the bar. */
  const formIn = (phase: BrewBarPhase | undefined) => {
    view.brewForm = signal(
      phase === undefined ? undefined : { barButtons: () => ({ phase }) },
    );
  };

  it('saves the brew when the machine ends the shot by itself', () => {
    const finish = spyOn(component, 'finish').and.resolveTo();

    events.get(AppEventType.BREW_AUTOMATIC_SAVE).next(undefined);

    expect(finish).toHaveBeenCalledOnceWith(true);
  });

  it('closes when the brew screen is to close', () => {
    const dismiss = spyOn(component, 'dismiss').and.resolveTo();

    events.get(AppEventType.CLOSE_BREW_SCREEN).next(undefined);

    expect(dismiss).toHaveBeenCalledTimes(1);
  });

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

  it('leaves saving to the bar while the timer runs', () => {
    formIn('running');
    expect(view.headSave()).toBeFalse();
  });

  it('leaves saving to the bar after the brew is done', () => {
    formIn('done');
    expect(view.headSave()).toBeFalse();
  });

  it('saves the brew with "Save" in the bar', () => {
    const finish = spyOn(component, 'finish').and.resolveTo();
    const barPressed = jasmine.createSpy('barPressed');
    view.brewBrewing = { barPressed };

    view.barPressed('save');

    expect(finish).toHaveBeenCalledOnceWith();
    expect(barPressed).not.toHaveBeenCalled();
  });

  it('hands the other buttons of the bar to the form', () => {
    const finish = spyOn(component, 'finish').and.resolveTo();
    const barPressed = jasmine.createSpy('barPressed');
    view.brewBrewing = { barPressed };

    view.barPressed('tare');

    expect(barPressed).toHaveBeenCalledOnceWith('tare');
    expect(finish).not.toHaveBeenCalled();
  });

  it('ignores a button before the form is there', () => {
    view.brewBrewing = undefined;
    expect(() => view.barPressed('start')).not.toThrow();
  });

  it('builds the fields only after the first frame of the modal', async () => {
    expect(view.formShown()).toBeFalse();

    await afterFrame();

    expect(view.formShown()).toBeTrue();
  });

  it('builds the bar a frame after the form', async () => {
    await afterFrame();
    expect(view.formShown()).toBeTrue();
    expect(view.barShown()).toBeFalse();

    await afterFrame();

    expect(view.barShown()).toBeTrue();
  });

  it('builds no fields once the modal is gone', async () => {
    const injector = createEnvironmentInjector(
      [],
      TestBed.inject(EnvironmentInjector),
    );
    const closed = runInInjectionContext(
      injector,
      () => new BrewAddComponent(),
    ) as unknown as BarView;
    injector.destroy();

    await afterFrame();
    await afterFrame();

    expect(closed.formShown()).toBeFalse();
    expect(closed.barShown()).toBeFalse();
  });
});
