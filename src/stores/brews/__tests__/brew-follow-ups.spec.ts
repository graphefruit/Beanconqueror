import { TestBed } from '@angular/core/testing';

import { Brew } from '../../../classes/brew/brew';
import { BrewTrackingService } from '../../../services/brewTracking/brew-tracking.service';
import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIBrewHelper } from '../../../services/uiBrewHelper';
import { UIHealthKit } from '../../../services/uiHealthKit';
import { UIImage } from '../../../services/uiImage';
import { UILog } from '../../../services/uiLog';
import { UIPreparationHelper } from '../../../services/uiPreparationHelper';
import { UIToast } from '../../../services/uiToast';
import { VisualizerService } from '../../../services/visualizerService/visualizer-service.service';
import { drainMicrotasks } from '../../../test-utils/fake-clock';
import { BeanCommands } from '../../beans/bean-commands';
import { SettingsStore } from '../../settings/settings.store';
import {
  afterSaving,
  BREW_SAVED,
  BrewFollowUps,
  SaveWay,
} from '../brew-follow-ups';
import { OpenQuestions } from '../open-questions';

describe('afterSaving', () => {
  const failure = new Error('no connection');
  let log: { error: jasmine.Spy };

  beforeEach(() => (log = { error: jasmine.createSpy('error') }));

  it('waits for the step and says nothing when it worked', async () => {
    const done: string[] = [];

    await afterSaving(log, 'the upload', async () => {
      await Promise.resolve();
      done.push('uploaded');
    });

    expect(done).toEqual(['uploaded']);
    expect(log.error).not.toHaveBeenCalled();
  });

  it('starts the step at once, so one nobody waits for is under way', () => {
    const run = jasmine.createSpy('run').and.resolveTo();

    void afterSaving(log, 'the upload', run);

    expect(run).toHaveBeenCalledTimes(1);
  });

  for (const [name, run] of Object.entries({
    'at once': () => {
      throw failure;
    },
    later: () => Promise.reject(failure),
  })) {
    it(`only logs a step that fails ${name}`, async () => {
      await expectAsync(afterSaving(log, 'the upload', run)).toBeResolved();

      expect(log.error).toHaveBeenCalledOnceWith(
        'Brew saved, but the upload failed',
        failure,
      );
    });
  }
});

/** The ways of saving have specs of their own, with the real forms. */
describe('BrewFollowUps', () => {
  let settings: Record<string, unknown>;
  let services: Record<
    | 'askAboutEmptiedBags'
    | 'deleteRemovedPhotos'
    | 'detailBrew'
    | 'doMachineSpecificSyncs'
    | 'logUsedBrewParameters'
    | 'showActionToast'
    | 'showInfoToast'
    | 'trackBrew'
    | 'uploadToVisualizer'
    | 'error',
    jasmine.Spy
  >;

  beforeEach(() => {
    settings = {
      visualizer_active: true,
      visualizer_upload_automatic: true,
      track_caffeine_consumption: true,
      bean_manage_parameters: { openDate: true },
    };
    services = jasmine.createSpyObj('services', [
      'askAboutEmptiedBags',
      'deleteRemovedPhotos',
      'detailBrew',
      'doMachineSpecificSyncs',
      'logUsedBrewParameters',
      'showActionToast',
      'showInfoToast',
      'trackBrew',
      'uploadToVisualizer',
      'error',
    ]);
    TestBed.configureTestingModule({
      providers: [
        { provide: SettingsStore, useValue: { settings: () => settings } },
        { provide: UIAlert, useValue: { isLoadingSpinnerShown: () => false } },
        ...[
          BrewTrackingService,
          UIBrewHelper,
          UIImage,
          UILog,
          UIPreparationHelper,
          UIToast,
          VisualizerService,
        ].map((provide) => ({ provide, useValue: services })),
        ...[BeanCommands, UIAnalytics, UIHealthKit].map((provide) => ({
          provide,
          useValue: {},
        })),
      ],
    });
  });

  const followUp = (brew: Brew, way: SaveWay) =>
    TestBed.inject(BrewFollowUps).run({ brew, flowProfileLost: false }, way);

  it('runs its steps at once and tells the user only once the form is gone', async () => {
    let close: () => void;
    const closed = new Promise<void>((resolve) => (close = resolve));

    const done = TestBed.inject(BrewFollowUps).run(
      { brew: new Brew(), flowProfileLost: false },
      'edit',
      closed,
    );
    await drainMicrotasks();
    expect(services.trackBrew).toHaveBeenCalledTimes(1);
    expect(services.showInfoToast).not.toHaveBeenCalled();

    close();
    await done;

    expect(services.showInfoToast).toHaveBeenCalledOnceWith(
      'BREW_AFTER.CHANGES_SAVED',
      true,
      undefined,
      { key: BREW_SAVED },
    );
  });

  describe('of a form that closes first', () => {
    let brew: Brew;
    const follow = (way: SaveWay = 'byHand') =>
      TestBed.inject(BrewFollowUps).run(
        { brew, flowProfileLost: false },
        way,
        Promise.resolve(),
      );

    beforeEach(() => {
      brew = new Brew();
      spyOn(brew, 'getBeans').and.returnValue([]);
      services.askAboutEmptiedBags.and.resolveTo(false);
      services.showActionToast.and.resolveTo(false);
    });

    it('say that the brew is stored, and lead to it', async () => {
      services.showActionToast.and.resolveTo(true);
      await follow();
      await drainMicrotasks();

      expect(services.showActionToast).toHaveBeenCalledOnceWith(
        'BREW_AFTER.SAVED',
        'BREW_AFTER.LOOK',
        { key: BREW_SAVED, icon: 'checkmark-circle-outline' },
      );
      expect(services.detailBrew).toHaveBeenCalledOnceWith(brew);
      expect(services.showInfoToast).not.toHaveBeenCalled();
    });

    it('say as well that it is uploaded, and stay with the list', async () => {
      brew.flow_profile = 'brews/one.json';
      await follow('automatic');
      await drainMicrotasks();

      expect(services.showActionToast).toHaveBeenCalledOnceWith(
        'BREW_AFTER.SAVED_UPLOADS',
        'BREW_AFTER.LOOK',
        { key: BREW_SAVED, icon: 'checkmark-circle-outline' },
      );
      expect(services.detailBrew).not.toHaveBeenCalled();
    });

    it('say nothing of it where they have asked about an empty package', async () => {
      services.askAboutEmptiedBags.and.resolveTo(true);
      await follow();

      expect(services.showActionToast).not.toHaveBeenCalled();
      expect(services.showInfoToast).not.toHaveBeenCalled();
    });

    it('say it all the same where the question fails', async () => {
      services.askAboutEmptiedBags.and.rejectWith(new Error('broken'));
      await follow();

      expect(services.showActionToast).toHaveBeenCalledTimes(1);
    });
  });

  describe('keeps the next brew waiting', () => {
    beforeEach(() => spyOn(Brew.prototype, 'getBeans').and.returnValue([]));

    const waits = async () => {
      let isWaiting = true;
      void TestBed.inject(OpenQuestions)
        .answered()
        .then(() => (isWaiting = false));
      await drainMicrotasks();
      return isWaiting;
    };

    for (const way of ['byHand', 'quickRepeat'] as const) {
      it(`until the question about its packages is answered, ${way}`, async () => {
        let answer: () => void;
        services.askAboutEmptiedBags.and.returnValue(
          new Promise<void>((resolve) => (answer = resolve)),
        );
        const done = followUp(new Brew(), way);
        expect(await waits()).toBeTrue();

        answer();
        await done;

        expect(await waits()).toBeFalse();
      });
    }

    it('not where nothing is asked', async () => {
      const never = new Promise<void>(() => undefined);
      for (const way of ['automatic', 'edit'] as const) {
        void TestBed.inject(BrewFollowUps).run(
          { brew: new Brew(), flowProfileLost: false },
          way,
          never,
        );
        expect(await waits())
          .withContext(way)
          .toBeFalse();
      }
      expect(services.askAboutEmptiedBags).not.toHaveBeenCalled();
    });
  });

  describe('deletes the files of the photos that were taken off', () => {
    const brew = new Brew();
    const photos = { config: { uuid: 'a' }, attachments: [] };

    it('of the brew itself, which its form has changed', async () => {
      await followUp(brew, 'edit');

      expect(services.deleteRemovedPhotos).toHaveBeenCalledOnceWith(brew);
    });

    it('of whoever has had the photos in the form', async () => {
      await TestBed.inject(BrewFollowUps).run(
        { brew, flowProfileLost: false, photos },
        'edit',
      );

      expect(services.deleteRemovedPhotos).toHaveBeenCalledOnceWith(photos);
    });
  });

  describe('goes on though every step after the save fails, and says that the brew is saved', () => {
    const afterANewBrew = [
      'telling the machine',
      'uploading to Visualizer',
      'tracking the caffeine',
      'setting the opening dates',
      'telling the roaster',
      'counting the fields used',
      'counting the new brew',
    ];
    const steps: Record<SaveWay, string[]> = {
      byHand: [...afterANewBrew, 'asking about empty packages'],
      automatic: afterANewBrew,
      quickRepeat: [
        'telling the machine',
        'tracking the caffeine',
        'setting the opening dates',
        'telling the roaster',
        'asking about empty packages',
      ],
      edit: [
        'deleting the removed photos',
        'telling the machine',
        'uploading to Visualizer',
        'telling the roaster',
        'counting the edited brew',
      ],
    };

    for (const [way, names] of Object.entries(steps)) {
      it(way, async () => {
        const fails = () => {
          throw new Error('no connection');
        };
        for (const [name, service] of Object.entries(services)) {
          if (name !== 'error' && name !== 'showInfoToast') {
            service.and.callFake(fails);
          }
        }
        const brew = {
          flow_profile: 'brews/a_flow_profile.json',
          getBeans: fails,
          getCaffeinatedAmount: fails,
          getPreparation: fails,
        } as unknown as Brew;

        await followUp(brew, way as SaveWay);

        const logged = services.error.calls
          .allArgs()
          .map(([message]) => message as string);
        expect(logged).toEqual(
          jasmine.arrayWithExactContents(
            names.map((name) => `Brew saved, but ${name} failed`),
          ),
        );
        expect(services.showInfoToast).toHaveBeenCalledTimes(1);
      });
    }
  });

  describe('uploads to Visualizer', () => {
    it('a brew with a graph', async () => {
      const brew = new Brew();
      brew.flow_profile = 'brews/b_flow_profile.json';

      await followUp(brew, 'byHand');

      expect(services.uploadToVisualizer).toHaveBeenCalledOnceWith(brew);
    });

    it('nothing for a brew without a graph', async () => {
      await followUp(new Brew(), 'byHand');

      expect(services.uploadToVisualizer).not.toHaveBeenCalled();
    });

    it('nothing while automatic upload is off', async () => {
      settings.visualizer_upload_automatic = false;
      const brew = new Brew();
      brew.flow_profile = 'brews/b_flow_profile.json';

      await followUp(brew, 'byHand');

      expect(services.uploadToVisualizer).not.toHaveBeenCalled();
    });
  });
});
