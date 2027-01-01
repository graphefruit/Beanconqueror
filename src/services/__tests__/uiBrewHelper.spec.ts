import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { TranslateService } from '@ngx-translate/core';

import { BrewAddComponent } from '../../app/brew/brew-add/brew-add.component';
import { BrewChoosePreparationToBrewComponent } from '../../app/brew/brew-choose-preparation-to-brew/brew-choose-preparation-to-brew.component';
import { Bean } from '../../classes/bean/bean';
import { Brew } from '../../classes/brew/brew';
import { BrewFlow } from '../../classes/brew/brewFlow';
import { Preparation } from '../../classes/preparation/preparation';
import { Settings } from '../../classes/settings/settings';
import {
  prefillIndex,
  type PrefillIndex,
} from '../../stores/brews/brew-prefill-index';
import { BrewPrefillStore } from '../../stores/brews/brew-prefill.store';
import { BrewRecordings } from '../../stores/brews/brew-recordings';
import { OpenQuestions } from '../../stores/brews/open-questions';
import { advance, withMockClock } from '../../test-utils/fake-clock';
import { BrewSetup } from '../brew-setup.service';
import { CoffeeBluetoothDevicesService } from '../coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { UIAlert } from '../uiAlert';
import { UIAnalytics } from '../uiAnalytics';
import { UIBeanHelper } from '../uiBeanHelper';
import { UIBeanStorage } from '../uiBeanStorage';
import { UIBrewHelper } from '../uiBrewHelper';
import { UIBrewStorage } from '../uiBrewStorage';
import { UIHelper } from '../uiHelper';
import { UILog } from '../uiLog';
import { UIMillStorage } from '../uiMillStorage';
import { UIPreparationStorage } from '../uiPreparationStorage';
import { UISettingsStorage } from '../uiSettingsStorage';
import { UIToast } from '../uiToast';

interface IModalOptions {
  component: unknown;
  componentProps?: Record<string, unknown>;
  backdropDismiss?: boolean;
}

/**
 * Stands in for an ion-modal. Like the real one, onWillDismiss() only hears a
 * dismiss that happens after it was called.
 */
class FakeModal {
  public presented = false;
  public dismissed = false;
  /** A tap beside it closes it. */
  public backdropDismiss: boolean;
  private willDismissListeners: ((detail: { data?: unknown }) => void)[] = [];

  constructor(public readonly options: IModalOptions) {
    this.backdropDismiss = options.backdropDismiss ?? true;
  }

  public present(): Promise<void> {
    this.presented = true;
    return Promise.resolve();
  }

  public onWillDismiss(): Promise<{ data?: unknown }> {
    return new Promise((resolve) => this.willDismissListeners.push(resolve));
  }

  /** What saving, cancelling, the back gesture or the backdrop do. */
  public dismiss(data?: unknown): void {
    this.presented = false;
    this.dismissed = true;
    const listeners = this.willDismissListeners;
    this.willDismissListeners = [];
    listeners.forEach((resolve) => resolve({ data }));
  }
}

class FakeModalController {
  public readonly modals: FakeModal[] = [];
  public readonly dismiss = jasmine.createSpy('dismiss');
  /** Lets a test change the next modal before the brew helper presents it. */
  public prepareNextModal: (modal: FakeModal) => void;

  public create(options: IModalOptions): Promise<FakeModal> {
    const modal = new FakeModal(options);
    if (this.prepareNextModal) {
      this.prepareNextModal(modal);
      this.prepareNextModal = undefined;
    }
    this.modals.push(modal);
    return Promise.resolve(modal);
  }

  public brewForms(): FakeModal[] {
    return this.modals.filter(
      (modal) => modal.options.component === BrewAddComponent,
    );
  }

  public preparationChoosers(): FakeModal[] {
    return this.modals.filter(
      (modal) =>
        modal.options.component === BrewChoosePreparationToBrewComponent,
    );
  }
}

/** Lets every pending step of the brew helper run, the loading of the brew form too. */
async function settle(): Promise<void> {
  await import('../../app/brew/brew-add/brew-add.component');
  await new Promise((resolve) => setTimeout(resolve));
}

describe('UIBrewHelper opening the brew form', () => {
  let helper: UIBrewHelper;
  let recordings: BrewRecordings;
  let modalController: FakeModalController;
  let showNoteToast: jasmine.Spy;
  let trackEvent: jasmine.Spy;
  let prefill: jasmine.Spy<() => PrefillIndex>;

  const bean = {
    config: { uuid: 'bean-1' },
    finished: false,
    internal_share_code: 'BEAN01',
  } as unknown as Bean;
  const preparation = {
    config: { uuid: 'preparation-1' },
    finished: false,
  } as unknown as Preparation;
  const lastBrew = {
    config: { uuid: 'brew-1', unix_timestamp: 1700000000 },
    getBean: () => ({ finished: false }),
    getMill: () => ({ finished: false }),
    getPreparation: () => ({ finished: false }),
  } as unknown as Brew;
  const brewFlow = {} as BrewFlow;

  beforeEach(() => {
    const noEvents = { subscribe: () => ({ unsubscribe: () => undefined }) };
    const storage = (entries: unknown[]) => ({
      attachOnEvent: () => noEvents,
      getAllEntries: () => entries,
    });
    modalController = new FakeModalController();
    showNoteToast = jasmine.createSpy('showNoteToast');
    trackEvent = jasmine.createSpy('trackEvent');
    prefill = jasmine.createSpy('index').and.returnValue(prefillIndex([]));
    spyOn(UIBeanHelper, 'getInstance').and.returnValue({
      getAllBrewsForThisBean: () => [lastBrew],
    } as unknown as UIBeanHelper);

    TestBed.configureTestingModule({
      providers: [
        UIBrewHelper,
        { provide: ModalController, useValue: modalController },
        { provide: UIToast, useValue: { showNoteToast } },
        { provide: UIBeanStorage, useValue: storage([bean]) },
        { provide: UIMillStorage, useValue: storage([{ finished: false }]) },
        { provide: UIPreparationStorage, useValue: storage([preparation]) },
        { provide: UIBrewStorage, useValue: storage([lastBrew]) },
        {
          provide: UISettingsStorage,
          useValue: {
            attachOnEvent: () => noEvents,
            getSettings: () => new Settings(),
          },
        },
        {
          provide: UIAlert,
          useValue: jasmine.createSpyObj('UIAlert', {
            presentCustomPopover: Promise.resolve(),
            showMessageWithDetails: Promise.resolve(),
          }),
        },
        { provide: UIAnalytics, useValue: { trackEvent } },
        { provide: TranslateService, useValue: {} },
        {
          provide: UILog,
          useValue: jasmine.createSpyObj('UILog', ['log', 'info', 'error']),
        },
        { provide: UIHelper, useValue: {} },
        { provide: CoffeeBluetoothDevicesService, useValue: {} },
        { provide: BrewPrefillStore, useValue: { index: prefill } },
      ],
    });
    helper = TestBed.inject(UIBrewHelper);
    // Already loaded here; a real load would outlast settle().
    spyOn(helper, 'loadBrewForm').and.resolveTo(BrewAddComponent);
    recordings = TestBed.inject(BrewRecordings);
  });

  it('opens the brew form with the preset of each entry point', async () => {
    const entryPoints = [
      () => helper.addBrew(),
      () => helper.addBrewWithPresetBean(bean),
      () => helper.addBrewFromVisualizerWithGraph(brewFlow),
      () => helper.repeatBrew(lastBrew),
      () => helper.startBrewForBeanByInternalShareCode('BEAN01'),
      () => helper.repeatLastBrewForBeanByInternalShareCode('BEAN01'),
      () => helper.addBrewWithPreparation(preparation),
    ];
    for (const open of entryPoints) {
      void open();
      await settle();
      modalController.brewForms().at(-1).dismiss();
      await settle();
    }

    expect(
      modalController.brewForms().map((form) => form.options.componentProps),
    ).toEqual([
      undefined,
      { bean_preset: bean },
      { brew_flow_preset: brewFlow },
      { brew_template: lastBrew },
      { bean_preset: bean },
      { brew_template: lastBrew },
      { loadSpecificLastPreparation: preparation },
    ]);
  });

  it('goes through the brews before it builds the form, a step apart', async () => {
    const steps: string[] = [];
    prefill.and.callFake(() => {
      steps.push('index');
      setTimeout(() => steps.push('frame'));
      return prefillIndex([]);
    });
    modalController.prepareNextModal = () => steps.push('form');

    void helper.addBrew();
    await settle();
    await settle();

    expect(steps).toEqual(['index', 'frame', 'form']);
  });

  it('keeps the open brew form when a quick action, NFC tag or link asks for another one', async () => {
    void helper.addBrew();
    await settle();

    void helper.addBrew();
    void helper.addBrewWithPresetBean(bean);
    void helper.addBrewFromVisualizerWithGraph(brewFlow);
    void helper.repeatBrew(lastBrew);
    void helper.startBrewForBeanByInternalShareCode('BEAN01');
    void helper.repeatLastBrewForBeanByInternalShareCode('BEAN01');
    await settle();

    expect(modalController.brewForms().length).toBe(1);
    expect(modalController.brewForms()[0].dismissed).toBeFalse();
    expect(modalController.dismiss).not.toHaveBeenCalled();
  });

  it('reports whether the brew form was opened, so a caller only navigates after its own form', async () => {
    const first = helper.addBrew();
    await settle();

    await expectAsync(helper.addBrew()).toBeResolvedTo(false);

    modalController.brewForms()[0].dismiss();
    await expectAsync(first).toBeResolvedTo(true);
  });

  it('says so and frees the form when its code cannot be loaded', async () => {
    const failure = new TypeError(
      'Failed to fetch dynamically imported module',
    );
    (helper.loadBrewForm as jasmine.Spy).and.rejectWith(failure);

    await expectAsync(helper.addBrew()).toBeResolvedTo(false);

    const uiAlert = TestBed.inject(UIAlert) as jasmine.SpyObj<UIAlert>;
    expect(uiAlert.showMessageWithDetails.calls.allArgs()).toEqual([
      ['ERROR_OCCURED', failure],
    ]);
    (helper.loadBrewForm as jasmine.Spy).and.resolveTo(BrewAddComponent);
    void helper.addBrew();
    await settle();
    expect(modalController.brewForms().length).toBe(1);
  });

  it('tells the user that a brew form is already open', async () => {
    void helper.addBrew();
    await settle();

    void helper.startBrewForBeanByInternalShareCode('BEAN01');
    await settle();

    expect(showNoteToast).toHaveBeenCalledOnceWith('TOAST_BREW_ALREADY_OPEN');
  });

  describe('while a brew is recorded', () => {
    /** The brew form, the edit form or the barista mode. */
    const recording = {};
    const ways: Record<string, () => unknown> = {
      'a quick action or the widget': () => helper.addBrew(),
      'a bean code that starts a brew': () =>
        helper.startBrewForBeanByInternalShareCode('BEAN01'),
      'a bean code that repeats the last brew': () =>
        helper.repeatLastBrewForBeanByInternalShareCode('BEAN01'),
      'a bean code that asks for the method': () =>
        helper.startBrewAndChoosePreparationMethodForBeanByInternalShareCode(
          'BEAN01',
        ),
      'a link from Visualizer': () =>
        helper.addBrewFromVisualizerWithGraph(brewFlow),
    };

    beforeEach(() => recordings.note(recording, true));

    for (const [name, open] of Object.entries(ways)) {
      it(`opens no second brew form and says why: ${name}`, async () => {
        void open();
        await settle();

        expect(modalController.modals).toEqual([]);
        expect(showNoteToast).toHaveBeenCalledOnceWith('TOAST_BREW_RECORDING');
      });
    }

    it('names the recording also when the brew form itself records', async () => {
      recordings.note(recording, false);
      void helper.addBrew();
      await settle();
      recordings.note(recording, true);

      await expectAsync(helper.addBrew()).toBeResolvedTo(false);

      expect(showNoteToast).toHaveBeenCalledOnceWith('TOAST_BREW_RECORDING');
    });

    it('opens the brew form again once the recording has ended', async () => {
      expect(helper.canOpenBrewFormIfNotShowMessage()).toBeFalse();

      recordings.note(recording, false);
      void helper.addBrew();
      await settle();

      expect(modalController.brewForms().length).toBe(1);
    });
  });

  describe('while the brew before still asks something', () => {
    let answer: () => void;
    const ways: Record<string, () => unknown> = {
      '"+"': () => helper.addBrew(),
      'a bean': () => helper.addBrewWithPresetBean(bean),
      'a preparation': () => helper.addBrewWithPreparation(preparation),
      'a link from Visualizer': () =>
        helper.addBrewFromVisualizerWithGraph(brewFlow),
      '"Repeat"': () => helper.repeatBrew(lastBrew),
      'a bean code that repeats the last brew': () =>
        helper.repeatLastBrewForBeanByInternalShareCode('BEAN01'),
      'a bean code that asks for the method': () =>
        helper.startBrewAndChoosePreparationMethodForBeanByInternalShareCode(
          'BEAN01',
        ),
      'a long press on "+"': () => helper.longPressAddBrew(),
    };

    beforeEach(() =>
      TestBed.inject(OpenQuestions).hold(
        new Promise<void>((resolve) => (answer = resolve)),
      ),
    );

    for (const [name, open] of Object.entries(ways)) {
      it(`opens nothing before that is answered, and then what was asked for: ${name}`, async () => {
        void open();
        await settle();
        expect(modalController.modals).toEqual([]);

        answer();
        await settle();

        expect(modalController.modals.length).toBe(1);
        expect(showNoteToast).not.toHaveBeenCalled();
      });
    }

    it('says what is missing where the last bean went to the archive with the answer', async () => {
      const ask = spyOn(TestBed.inject(BrewSetup), 'ask');
      const opened = helper.addBrew();
      spyOn(TestBed.inject(UIBeanStorage), 'getAllEntries').and.returnValue([]);
      answer();

      await expectAsync(opened).toBeResolvedTo(false);
      expect(ask).toHaveBeenCalledOnceWith(['bean']);
      expect(modalController.modals).toEqual([]);
    });

    it('says at once that a form is open', async () => {
      answer();
      void helper.addBrew();
      await settle();
      TestBed.inject(OpenQuestions).hold(new Promise(() => undefined));

      await expectAsync(helper.addBrew()).toBeResolvedTo(false);
      expect(showNoteToast).toHaveBeenCalledOnceWith('TOAST_BREW_ALREADY_OPEN');
    });
  });

  it('opens one brew form when two entry points are used at the same time', async () => {
    void helper.addBrew();
    void helper.addBrewWithPresetBean(bean);
    await settle();

    expect(modalController.brewForms().length).toBe(1);
  });

  it('does not offer the preparation chooser while a brew form is open', async () => {
    void helper.addBrew();
    await settle();

    void helper.longPressAddBrew();
    void helper.startBrewAndChoosePreparationMethodForBeanByInternalShareCode(
      'BEAN01',
    );
    await settle();

    expect(modalController.preparationChoosers().length).toBe(0);
    expect(modalController.brewForms().length).toBe(1);
  });

  describe('after a long press on "+"', () => {
    it(
      'keeps the preparation chooser for three seconds, as lifting the finger is a tap beside it',
      withMockClock(async () => {
        void helper.longPressAddBrew();
        await advance();
        const [chooser] = modalController.preparationChoosers();
        expect(chooser.presented).toBeTrue();
        expect(chooser.backdropDismiss).withContext('at once').toBeFalse();

        await advance(2999);
        expect(chooser.backdropDismiss).withContext('just before').toBeFalse();
        await advance(1);
        expect(chooser.backdropDismiss).withContext('after that').toBeTrue();
      }),
    );

    it('counts it as one, but not where the chooser does not open', async () => {
      void helper.longPressAddBrew();
      await settle();
      void helper.longPressAddBrew();
      await settle();

      expect(trackEvent).toHaveBeenCalledOnceWith('BREW', 'LONG_PRESS_ADD');
    });
  });

  it('opens the brew form with the preparation picked in the chooser', async () => {
    void helper.startBrewAndChoosePreparationMethodForBeanByInternalShareCode(
      'BEAN01',
    );
    await settle();
    modalController
      .preparationChoosers()[0]
      .dismiss({ dismissed: true, preparation });
    await settle();

    expect(modalController.brewForms().length).toBe(1);
    expect(modalController.brewForms()[0].options.componentProps).toEqual({
      loadSpecificLastPreparation: preparation,
      bean_preset: bean,
    });
  });

  it('turns down a brew form while the chooser is open and opens the one of the chooser', async () => {
    void helper.longPressAddBrew();
    await settle();
    await expectAsync(helper.addBrew()).toBeResolvedTo(false);
    expect(showNoteToast).toHaveBeenCalledOnceWith('TOAST_BREW_ALREADY_OPEN');

    modalController
      .preparationChoosers()[0]
      .dismiss({ dismissed: true, preparation });
    await settle();

    expect(modalController.brewForms().length).toBe(1);
    expect(modalController.brewForms()[0].options.componentProps).toEqual({
      loadSpecificLastPreparation: preparation,
    });
  });

  it('opens one preparation chooser when two NFC tags or links ask for it at the same time', async () => {
    void helper.startBrewAndChoosePreparationMethodForBeanByInternalShareCode(
      'BEAN01',
    );
    void helper.startBrewAndChoosePreparationMethodForBeanByInternalShareCode(
      'BEAN01',
    );
    await settle();
    void helper.longPressAddBrew();
    await settle();

    expect(modalController.preparationChoosers().length).toBe(1);
    expect(showNoteToast).toHaveBeenCalledTimes(2);
  });

  it('offers the chooser again after it was closed without a choice', async () => {
    void helper.longPressAddBrew();
    await settle();
    modalController.preparationChoosers()[0].dismiss();
    await settle();

    void helper.longPressAddBrew();
    await settle();

    expect(modalController.preparationChoosers().length).toBe(2);
    expect(modalController.brewForms().length).toBe(0);
    expect(showNoteToast).not.toHaveBeenCalled();
  });

  it('offers the chooser again after the brew form it opened was closed', async () => {
    void helper.longPressAddBrew();
    await settle();
    modalController.preparationChoosers()[0].dismiss({ preparation });
    await settle();
    modalController.brewForms()[0].dismiss();
    await settle();

    void helper.longPressAddBrew();
    await settle();

    expect(modalController.preparationChoosers().length).toBe(2);
  });

  it('offers the chooser again after it was closed while it was still opening', async () => {
    modalController.prepareNextModal = (modal) => {
      modal.present = () => {
        modal.dismiss();
        return Promise.resolve();
      };
    };
    void helper.longPressAddBrew();
    await settle();

    void helper.longPressAddBrew();
    await settle();

    expect(modalController.preparationChoosers().length).toBe(2);
  });

  it('offers the chooser again after creating or presenting the previous one failed', async () => {
    const create = spyOn(modalController, 'create').and.rejectWith(
      new Error('create failed'),
    );
    await expectAsync(helper.longPressAddBrew()).toBeRejectedWithError(
      'create failed',
    );
    create.and.callThrough();
    modalController.prepareNextModal = (modal) => {
      modal.present = () => Promise.reject(new Error('present failed'));
    };
    await expectAsync(helper.longPressAddBrew()).toBeRejectedWithError(
      'present failed',
    );

    void helper.longPressAddBrew();
    await settle();

    expect(modalController.preparationChoosers().length).toBe(2);
    expect(modalController.preparationChoosers()[1].presented).toBeTrue();
  });

  it('opens a brew form again after the previous one was closed', async () => {
    void helper.addBrew();
    await settle();
    modalController.brewForms()[0].dismiss({ dismissed: true });
    await settle();
    void helper.repeatBrew(lastBrew);
    await settle();
    modalController.brewForms()[1].dismiss();
    await settle();

    void helper.addBrew();
    await settle();

    expect(modalController.brewForms().length).toBe(3);
    expect(showNoteToast).not.toHaveBeenCalled();
  });

  it('opens a brew form again after one was closed while it was still opening', async () => {
    modalController.prepareNextModal = (modal) => {
      modal.present = () => {
        modal.presented = true;
        modal.dismiss();
        return Promise.resolve();
      };
    };
    let firstFinished = false;
    void helper.addBrew().then(() => (firstFinished = true));
    await settle();

    void helper.addBrew();
    await settle();

    expect(firstFinished).toBeTrue();
    expect(modalController.brewForms().length).toBe(2);
  });

  it('opens a brew form again after creating the previous one failed', async () => {
    const create = spyOn(modalController, 'create').and.rejectWith(
      new Error('create failed'),
    );
    await expectAsync(helper.addBrew()).toBeRejectedWithError('create failed');
    create.and.callThrough();

    void helper.addBrew();
    await settle();

    expect(modalController.brewForms().length).toBe(1);
  });

  it('opens a brew form again after presenting the previous one failed', async () => {
    modalController.prepareNextModal = (modal) => {
      modal.present = () => Promise.reject(new Error('present failed'));
    };
    await expectAsync(helper.addBrew()).toBeRejectedWithError('present failed');

    void helper.addBrew();
    await settle();

    expect(modalController.brewForms().length).toBe(2);
    expect(modalController.brewForms()[1].presented).toBeTrue();
  });
});
