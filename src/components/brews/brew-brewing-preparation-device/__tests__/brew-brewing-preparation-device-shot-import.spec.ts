import { signal } from '@angular/core';

import { SessionByHand } from '../../../../brew-session/__tests__/session-by-hand';
import { Brew } from '../../../../classes/brew/brew';
import { BrewFlow } from '../../../../classes/brew/brewFlow';
import { GaggimateDevice } from '../../../../classes/preparationDevice/gaggimate/gaggimateDevice';
import { MeticulousDevice } from '../../../../classes/preparationDevice/meticulous/meticulousDevice';
import { ShotImport } from '../../../../stores/brews/shot-import-rules';
import { BrewBrewingComponent } from '../../brew-brewing/brew-brewing.component';
import { BrewBrewingPreparationDeviceComponent } from '../brew-brewing-preparation-device.component';

const SHOT: ShotImport = {
  source: 'GAGGIMATE',
  id: 7,
  timestamp: 1_796_541_120,
  profile: 'Classic 9 bar',
  profileId: 'p1',
  flow: new BrewFlow(),
  ms: 31_250,
  firstDripMs: 6_000,
  beverageQuantity: 36.2,
  temperature: 92.6,
  grindSize: '14.5',
  grindWeight: 18,
  notes: 'Sour',
  rating: 4,
  beanName: 'Kenya',
};

/**
 * "Import brew": the sheet hands back a shot, the form takes it
 * over, names its origin and takes it back with "Undo".
 */
describe('BrewBrewingPreparationDeviceComponent - importing a shot', () => {
  let component: BrewBrewingPreparationDeviceComponent;
  let form: BrewBrewingComponent;
  let formBrew: Brew;
  let choice: unknown;
  let sheetProps: Record<string, unknown> | undefined;
  let hand: SessionByHand;
  let addAndConfirm: jasmine.Spy;
  let checkChanges: jasmine.Spy;

  function create(device: object | undefined, params: object = {}) {
    sheetProps = undefined;
    formBrew = new Brew();
    formBrew.grind_size = '15';
    formBrew.note = 'Old';
    formBrew.bean = 'A';
    formBrew.preparationDeviceBrew.params = { ...params } as never;
    hand?.run.dispose();
    hand = new SessionByHand();
    const { clock } = hand.run;
    checkChanges = jasmine.createSpy('checkChanges');
    // The rules of the form are its own; it is made without its constructor.
    form = Object.assign(Object.create(BrewBrewingComponent.prototype), {
      data: formBrew,
      session: () => hand.run,
      measured: new Map(),
      takenOver: {},
      settings: { brew_milliseconds: true },
      shotImport: signal(undefined),
      makesRoom: { emit: () => undefined },
      creationDate: signal(''),
      uiLog: { log: () => undefined },
      changeDetectorRef: { markForCheck: () => undefined },
      checkChanges,
      changedRating: jasmine.createSpy('changedRating'),
      timer: {
        getSeconds: () => clock.now().seconds,
        getMilliseconds: () => clock.now().milliseconds,
        beganAt: () => clock.beganAt(),
        isTimerRunning: () => clock.status().running,
        setTime: (seconds: number, milliseconds: number) =>
          clock.show({ seconds, milliseconds }),
        showClockTime: () => undefined,
      },
      timerSeconds: signal(0),
      brewStartedAt: signal(undefined),
      timeTicked: { next: () => undefined },
      brewFirstDripTime: jasmine.createSpyObj('drip', [
        'setTime',
        'changeEvent',
        'initTimer',
      ]),
      beverageNote: signal(''),
      beverageInput: () => undefined,
      brewBrewingGraphEl: {
        moveTimeAxis: () => undefined,
        shotLoaded: () => undefined,
      },
    }) as BrewBrewingComponent;
    addAndConfirm = jasmine
      .createSpy('addAndConfirm')
      .and.resolveTo({ saved: true, entry: { config: { uuid: 'NEW' } } });
    component = Object.assign(
      Object.create(BrewBrewingPreparationDeviceComponent.prototype),
      {
        brewComponent: form,
        brew: signal(formBrew),
        targetsVersion: signal(0),
        device: signal(device),
        // Class fields: the component is made without its constructor.
        gaggimate: () =>
          device instanceof GaggimateDevice ? device : undefined,
        gaggiuino: () => undefined,
        meticulous: () =>
          device instanceof MeticulousDevice ? device : undefined,
        preparation: {
          connectedPreparationDevice: {
            customParams: {
              confirmBeanAdd: true,
              confirmDuplicateImport: false,
            },
          },
        },
        settings: {
          manage_parameters: { pressure_profile: true },
          bluetooth_scale_first_drip_threshold: 0.1,
          brew_rating: 5,
          brew_rating_steps: 1,
        },
        uiPreparationStorage: { getByUUID: () => undefined },
        uiBrewStorage: { getAllEntries: () => [] },
        uiBeanStorage: {
          getAllEntries: () => [
            { name: 'Kenya', finished: false, config: { uuid: 'K' } },
            { name: 'Old', finished: true, config: { uuid: 'F' } },
          ],
          getEntryByUUID: (_uuid: string) =>
            ({ A: { name: 'Daterra' }, K: { name: 'Kenya' } })[_uuid],
          addAndConfirm,
        },
        uiAlert: {
          showLoadingSpinner: () => Promise.resolve(),
          hideLoadingSpinner: () => Promise.resolve(),
        },
        uiLog: { error: () => undefined },
        injector: { get: () => ({ getCurrentLang: () => 'en' }) },
        openSheet: (_component: unknown, props: Record<string, unknown>) => {
          sheetProps = props;
          return Promise.resolve(choice);
        },
      },
    );
  }

  const brewTime = () => [formBrew.brew_time, formBrew.brew_time_milliseconds];

  beforeEach(() => {
    create(Object.create(GaggimateDevice.prototype));
    choice = { shot: SHOT, bean: { uuid: 'K' } };
  });

  afterEach(() => hand.run.dispose());

  it('opens the sheet with what the brew has and what it may take', async () => {
    await component.importShot();

    expect(sheetProps['currentBean']).toBe('Daterra');
    expect(sheetProps['beans']).toEqual([{ uuid: 'K', name: 'Kenya' }]);
    expect(sheetProps['beanTaken']).toBeTrue();
    expect(sheetProps['askBeanAdd']).toBeTrue();
    // "Ask for duplicates" is off on this machine.
    expect(sheetProps['askDuplicates']).toBeFalse();
    expect(sheetProps['brew']).toEqual(
      jasmine.objectContaining({ grind_size: '15', note: 'Old' }),
    );
  });

  it('marks the shot this brew imported already, also before it is saved', async () => {
    create(Object.create(GaggimateDevice.prototype), {
      shotId: 7,
      shotTimestamp: 100,
    });
    formBrew.preparationDeviceBrew.type = 'GAGGIMATE' as never;
    choice = undefined;

    await component.importShot();

    const importedBefore = sheetProps['importedBefore'] as (entry: {
      id: number;
      timestamp: number;
    }) => boolean;
    expect(importedBefore({ id: 7, timestamp: 100 })).toBeTrue();
    expect(importedBefore({ id: 8, timestamp: 100 })).toBeFalse();
  });

  it('takes the shot over and names it in the form', async () => {
    await component.importShot();

    expect(formBrew.brew_beverage_quantity).toBe(36.2);
    expect(formBrew.pressure_profile).toBe('Classic 9 bar');
    expect(formBrew.brew_temperature).toBe(92.6);
    expect(formBrew.grind_size).toBe('14.5');
    expect(formBrew.grind_weight).toBe(18);
    expect(formBrew.note).toBe('Sour');
    expect(formBrew.bean).toBe('K');
    expect(formBrew.rating).toBe(4);
    expect(form.customCreationDate).toBe('2026-12-06T07:12:00.000Z');
    expect(brewTime()).toEqual([31, 250]);
    expect(hand.run.shotSoFar()).toEqual(
      jasmine.objectContaining({
        measured: {
          time: { seconds: 31, milliseconds: 250 },
          firstDrip: { seconds: 6, milliseconds: 0 },
          beverage: 36.2,
          temperature: 92.6,
          profile: 'Classic 9 bar',
        },
        flow: SHOT.flow,
      }),
    );
    // Kept on saving, also when their fields are off.
    expect([...form.measured.keys()]).toEqual([
      'brew_time',
      'brew_beverage_quantity',
    ]);
    expect(formBrew.preparationDeviceBrew.params).toEqual(
      jasmine.objectContaining({
        chosenProfileName: 'Classic 9 bar',
        chosenProfileId: 'p1',
        shotId: 7,
        shotTimestamp: 1_796_541_120,
      }),
    );
    const imported = form.shotImport();
    expect(imported.machine).toBe('GaggiMate');
    expect(imported.time).not.toBe('');
    const grind = imported.rows.find((row) => row.field === 'grind_size');
    expect(grind.before).toBe('15');
    // The bean the machine set is named at its field as well.
    expect(imported.rows.find((row) => row.field === 'bean_type')).toEqual(
      jasmine.objectContaining({ value: 'Kenya', before: 'Daterra' }),
    );
    expect(checkChanges).toHaveBeenCalled();
  });

  it('leaves out what the machine does not tell, and a profile that the form does not show', async () => {
    component.settings.manage_parameters.pressure_profile = false;
    formBrew.brew_temperature = 91;
    formBrew.pressure_profile = 'Mine';
    choice = { shot: { ...SHOT, temperature: undefined } };

    await component.importShot();

    expect(hand.run.shotSoFar().measured).toEqual({
      time: { seconds: 31, milliseconds: 250 },
      firstDrip: { seconds: 6, milliseconds: 0 },
      beverage: 36.2,
    });
    expect([formBrew.brew_temperature, formBrew.pressure_profile]).toEqual([
      91,
      'Mine',
    ]);
    const fields = form.shotImport().rows.map((row) => row.field);
    expect(fields).not.toContain('brew_temperature');
    expect(fields).not.toContain('pressure_profile');
  });

  it('adds a missing bean when "Add" was chosen', async () => {
    choice = { shot: SHOT, bean: { add: 'Kenya' } };

    await component.importShot();

    expect(addAndConfirm).toHaveBeenCalled();
    expect(formBrew.bean).toBe('NEW');
  });

  it('keeps the bean when adding it fails', async () => {
    choice = { shot: SHOT, bean: { add: 'Kenya' } };
    addAndConfirm.and.rejectWith(new Error('storage'));

    await component.importShot();

    expect(formBrew.bean).toBe('A');
    expect(formBrew.note).toBe('Sour');
  });

  it('keeps the beans and their doses of a brew with several beans', async () => {
    formBrew.grind_weight = 18.5;
    formBrew.bean_parts = [
      { bean: 'A', grind_weight: 9 },
      { bean: 'B', grind_weight: 9.5 },
    ];

    await component.importShot();

    expect(sheetProps['beanTaken']).toBeFalse();
    expect(formBrew.bean).toBe('A');
    expect(formBrew.grind_weight).toBe(18.5);
    expect(form.shotImport().rows.map((row) => row.field)).not.toContain(
      'grind_weight',
    );
  });

  it('leaves the form alone when no shot was chosen', async () => {
    choice = undefined;

    await component.importShot();

    expect(checkChanges).not.toHaveBeenCalled();
    expect(form.shotImport()).toBeUndefined();
  });

  it('takes the import back with "Undo", also after a second import', async () => {
    await component.importShot();
    choice = { shot: { ...SHOT, id: 8, notes: 'Second' } };
    await component.importShot();

    component.undoShotImport();

    expect(formBrew.grind_size).toBe('15');
    expect(formBrew.note).toBe('Old');
    expect(formBrew.bean).toBe('A');
    expect(formBrew.brew_beverage_quantity).toBe(0);
    expect(form.customCreationDate).toBe('');
    expect(formBrew.preparationDeviceBrew.params).toEqual({});
    expect(form.measured.size).toBe(0);
    expect(form.shotImport()).toBeUndefined();
    expect(brewTime()).toEqual([0, 0]);
    expect(hand.run.state()).toEqual({ phase: 'before' });
  });

  describe('while a start gets ready, whose place it takes', () => {
    /** Counts down to the start for longer than this lasts. */
    const start = () => {
      hand.set({
        brew_timer_start_delay_active: true,
        brew_timer_start_delay_time: 600,
      });
      void hand.run.start('button');
      expect(hand.run.progress.phase()).toBe('starting');
    };

    it('goes into the form, and nothing begins', async () => {
      start();
      await component.importShot();

      expect(formBrew.note).toBe('Sour');
      expect(form.shotImport()).toBeDefined();
      expect(hand.run.state().phase).toBe('done');
    });

    it('is taken back as well', async () => {
      await component.importShot();
      start();
      expect(component.undoShotImport()).toBeTrue();
      expect(formBrew.note).toBe('Old');
      expect(hand.run.state().phase).toBe('before');
    });
  });

  it('keeps nothing of the first shot that the second does not give', async () => {
    await component.importShot();
    choice = {
      shot: {
        ...SHOT,
        id: 8,
        grindSize: undefined,
        grindWeight: undefined,
        notes: undefined,
        rating: undefined,
        firstDripMs: undefined,
        beanName: undefined,
      },
    };

    await component.importShot();

    expect(formBrew.grind_size).toBe('15');
    expect(formBrew.note).toBe('Old');
    expect(formBrew.bean).toBe('A');
    expect(formBrew.rating).toBe(new Brew().rating);
    const drip = form.brewFirstDripTime as unknown as { setTime: jasmine.Spy };
    expect(drip.setTime).toHaveBeenCalledWith(0, 0);
    expect(form.shotImport().rows.map((row) => row.field)).not.toContain(
      'note',
    );
  });

  describe('into a brew whose quantity was entered', () => {
    beforeEach(() => (formBrew.brew_beverage_quantity = 40));

    // What a reset gives back is in the specs of the form.
    const forReset = () => form.measured.get('brew_beverage_quantity');

    it('keeps that for a reset to give back, also after a second import', async () => {
      await component.importShot();
      choice = { shot: { ...SHOT, id: 8, beverageQuantity: 38 } };
      await component.importShot();

      expect(formBrew.brew_beverage_quantity).toBe(38);
      expect(forReset()).toBe(40);
      expect(form.measured.has('brew_time')).toBeTrue();
    });

    it('keeps it for that also where the scale had weighed another one before an import that was taken back', async () => {
      form.takeWeighed('beverage', 35);
      await component.importShot();
      component.undoShotImport();

      expect(formBrew.brew_beverage_quantity).toBe(35);
      expect(forReset()).toBe(40);
    });

    it('leaves it as entered when the shot has none', async () => {
      choice = { shot: { ...SHOT, beverageQuantity: 0 } };
      await component.importShot();

      expect(formBrew.brew_beverage_quantity).toBe(40);
      expect(form.measured.has('brew_beverage_quantity')).toBeFalse();
    });
  });

  it('shows the rating of before after "Undo"', async () => {
    await component.importShot();
    const changedRating = (form as unknown as { changedRating: jasmine.Spy })
      .changedRating;
    changedRating.calls.reset();

    component.undoShotImport();

    expect(formBrew.rating).toBe(new Brew().rating);
    expect(changedRating).toHaveBeenCalled();
  });

  it('keeps the profile the Meticulous starts', async () => {
    create(Object.create(MeticulousDevice.prototype), {
      chosenProfileId: 'start',
    });
    choice = { shot: { ...SHOT, source: 'METICULOUS', id: 'm1' } };

    await component.importShot();

    expect(formBrew.preparationDeviceBrew.params).toEqual(
      jasmine.objectContaining({ chosenProfileId: 'start', shotId: 'm1' }),
    );
    expect(form.shotImport().machine).toBe('Meticulous');
  });

  it('does nothing without a machine whose shots are imported', async () => {
    create(undefined);

    await component.importShot();

    expect(sheetProps).toBeUndefined();
  });
});
