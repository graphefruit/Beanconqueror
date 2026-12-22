import { TestBed } from '@angular/core/testing';

import { AppClock } from '../../../../stores/core/app-clock';
import {
  BrewSaveHarness,
  recordedFlow,
} from '../../../../test-utils/brew-save-harness';

describe('A new brew saved by hand', () => {
  let world: BrewSaveHarness;

  beforeEach(() => {
    world = new BrewSaveHarness();
  });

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
        'CUSTOM_PARAMETERS',
        'PARAMETER_USED_Lever',
        'ADD_FINISH',
        'ADD_FINISH_PREPARATION_TYPE',
        'ADD_FINISH_PREPARATION_STYLE',
        'BREW_TRACKED_Roaster_Kenya',
      ],
      toasts: ['TOAST_BREW_ADDED_SUCCESSFULLY'],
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
    expect(world.followUps().toasts).toEqual(['TOAST_BREW_ADDED_SUCCESSFULLY']);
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
      statistics: [],
      toasts: [],
      // The general text would ask to close the app, and the brew with it.
      messages: ['BREW_STORAGE_SAVE_FAILED'],
    });

    world.db.failingWrites.clear();
    await world.save();

    expect(world.brews().length).toBe(2);
    expect(world.formClosed()).toBeTrue();
    expect(world.followUps().toasts).toEqual(['TOAST_BREW_ADDED_SUCCESSFULLY']);
  });

  describe('has as its time', () => {
    const openedAt = Date.parse('2026-04-01T08:00:00Z');
    const minutes = 60_000;
    let now: number;

    beforeEach(async () => {
      now = openedAt;
      spyOn(Date, 'now').and.callFake(() => now);
      await world.start();
      await world.openNew();
    });

    const storedAt = () => world.brews()[1].config.unix_timestamp * 1000;

    it('when its timer was started', async () => {
      now = openedAt + 5 * minutes;
      await world.startTimer();
      now = openedAt + 9 * minutes;
      await world.save();

      expect(storedAt()).toBe(openedAt + 5 * minutes);
    });

    it('when it was saved, where no timer ran', async () => {
      now = openedAt + 9 * minutes;
      await world.save();

      expect(storedAt()).toBe(openedAt + 9 * minutes);
    });

    it('the same as its caffeine and the packages it opened', async () => {
      now = openedAt + 5 * minutes;
      await world.startTimer();
      now = openedAt + 9 * minutes;
      await world.save();

      const startedAt = new Date(openedAt + 5 * minutes);
      expect(world.caffeineAt).toEqual([startedAt]);
      expect(world.beans().map(({ openDate }) => openDate)).toEqual([
        startedAt.toISOString(),
        startedAt.toISOString(),
      ]);
    });

    it('what its field shows: now, and the start once the timer runs', async () => {
      const later = async (minute: number) => {
        now = openedAt + minute * minutes;
        TestBed.inject(AppClock).tick();
        return Date.parse(await world.shownTime()) - openedAt;
      };
      expect(await later(3)).toBe(3 * minutes);

      now = openedAt + 5 * minutes;
      await world.startTimer();

      expect(await later(7)).toBe(5 * minutes);
    });
  });

  describe('with a Xenia that keeps a log', () => {
    const log = [{ line: 'shot' }];
    const save = async (answer: () => Promise<Response>) => {
      world.connectXenia(answer);
      await world.start();
      await world.openNew();
      world.record();
      await world.save();
    };

    it('has the log of the machine in its note', async () => {
      await save(() => Promise.resolve(Response.json(log)));

      expect(world.brews()[1].note).toBe('\r\n' + JSON.stringify(log));
      expect(world.followUps().toasts).toEqual([
        'TOAST_BREW_ADDED_SUCCESSFULLY',
      ]);
    });

    it('is stored without the log when the machine does not answer, and says so', async () => {
      await save(() => Promise.reject(new Error('switched off')));

      expect(world.brews()[1].note).toBe('');
      expect(world.followUps().toasts).toEqual([
        'TOAST_BREW_ADDED_SUCCESSFULLY',
        'PREPARATION_DEVICE.TYPE_XENIA.LOGS_COULD_NOT_BE_LOADED',
      ]);
      expect(world.formClosed()).toBeTrue();
    });

    it('is uploaded without the log', async () => {
      await save(() => Promise.resolve(Response.json(log)));

      expect(world.uploadedNotes).toEqual(['']);
    });

    it('is stored once', async () => {
      await save(() => Promise.resolve(Response.json(log)));

      expect(world.db.writes('BREWS')).toBe(1);
    });
  });
});
