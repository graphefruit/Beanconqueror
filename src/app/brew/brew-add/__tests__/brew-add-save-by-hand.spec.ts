import {
  BrewSaveHarness,
  recordedFlow,
} from '../../../../test-utils/brew-save-harness';
import { BrewForm } from '../../../../test-utils/brew-screen-drivers';
import { suspendFor } from '../../../../test-utils/fake-clock';

describe('A new brew saved by hand', () => {
  let world: BrewSaveHarness;

  beforeEach(() => {
    world = new BrewSaveHarness();
  });

  afterEach(() => world.close());

  it('is told to machine, Visualizer, Apple Health, roaster and statistics, and opens and empties packages', async () => {
    await world.start();
    await world.openNew();
    world.record();

    await world.save();

    const uuid = world.brews()[1].config.uuid;
    expect(world.followUps()).toEqual({
      machine: [uuid],
      visualizer: [uuid],
      caffeine: [0.144],
      opened: ['Kenya', 'Brazil'],
      roaster: [{ brew_id: uuid, bean: 'Kenya' }],
      asked: ['Kenya'],
      statistics: [
        'ADD',
        'CUSTOM_PARAMETERS',
        'PARAMETER_USED_Lever',
        'ADD_FINISH',
        'ADD_FINISH_PREPARATION_TYPE',
        'ADD_FINISH_PREPARATION_STYLE',
        'BREW_TRACKED_Roaster_Kenya',
      ],
      toasts: BrewForm.told({ isNew: true, isAsked: true }),
      messages: [],
    });
    expect(world.formClosed()).toBeTrue();
  });

  it('is stored once, with its graph beside it', async () => {
    await world.start();
    await world.openNew();
    world.record();

    await world.save();

    const brew = world.brews()[1];
    expect(world.db.writes('BREWS')).toBe(1);
    expect(brew.flow_profile).toBe(
      `brews/${brew.config.uuid}_flow_profile.json`,
    );
    expect([...world.disk.files]).toEqual([
      [brew.flow_profile, JSON.stringify(recordedFlow())],
    ]);
  });

  it('is stored once when "Save" in the bar is tapped twice', async () => {
    await world.start();
    await world.openNew();

    await world.saveInBarTwice();

    expect(world.db.writes('BREWS')).toBe(1);
    expect(world.followUps().toasts).toEqual(
      BrewForm.told({ isNew: true, isAsked: true }),
    );
  });

  it('is told to nobody while it could not be stored, and to all once it is', async () => {
    await world.start();
    await world.openNew();
    world.db.failingWrites.add('BREWS');

    await world.save();

    expect(world.brews().length).toBe(1);
    expect(world.formClosed()).toBeFalse();
    expect(world.followUps()).toEqual({
      machine: [],
      visualizer: [],
      caffeine: [],
      opened: [],
      roaster: [],
      asked: [],
      // The opened form, not a save.
      statistics: ['ADD'],
      toasts: [],
      // The general text would ask to close the app, and the brew with it.
      messages: ['BREW_STORAGE_SAVE_FAILED'],
    });

    world.db.failingWrites.clear();
    await world.save();

    expect(world.brews().length).toBe(2);
    expect(world.formClosed()).toBeTrue();
    expect(world.followUps().toasts).toEqual(
      BrewForm.told({ isNew: true, isAsked: true }),
    );
  });

  describe('has as its time', () => {
    const minutes = 60_000;
    let openedAt: number;

    beforeEach(async () => {
      await world.start();
      openedAt = Date.now();
      await world.openNew();
    });

    /** It is so many minutes after the form was opened, and nothing happened meanwhile. */
    const goTo = (minute: number) =>
      suspendFor(openedAt + minute * minutes - Date.now());
    const storedAt = () => world.brews()[1].config.unix_timestamp * 1000;

    it('when its timer was started', async () => {
      goTo(5);
      await world.startTimer();
      goTo(9);
      await world.save();

      expect(storedAt()).toBe(openedAt + 5 * minutes);
    });

    it('when it was saved, where no timer ran', async () => {
      goTo(9);
      await world.save();

      expect(storedAt()).toBe(openedAt + 9 * minutes);
    });

    it('the same as its caffeine and the packages it opened', async () => {
      goTo(5);
      await world.startTimer();
      goTo(9);
      await world.save();

      const startedAt = new Date(openedAt + 5 * minutes);
      expect(world.caffeineAt).toEqual([startedAt]);
      expect(world.beans().map(({ openDate }) => openDate)).toEqual([
        startedAt.toISOString(),
        startedAt.toISOString(),
      ]);
    });
  });
});
