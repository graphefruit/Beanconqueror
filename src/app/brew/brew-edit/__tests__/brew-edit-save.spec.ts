import { TestBed } from '@angular/core/testing';

import { BrewCommands } from '../../../../stores/brews/brew-commands';
import {
  BrewSaveHarness,
  recordedFlow,
} from '../../../../test-utils/brew-save-harness';

describe('An edited brew that is saved', () => {
  let world: BrewSaveHarness;

  beforeEach(async () => {
    world = new BrewSaveHarness();
    await world.start();
    await world.openEdit();
    world.record();
  });

  afterEach(() => world.close());

  it('is told to machine, Visualizer, roaster and statistics; its beans were used up before', async () => {
    await world.save();

    expect(world.followUps()).toEqual({
      machine: ['last'],
      visualizer: ['last'],
      caffeine: [],
      opened: [],
      roaster: [{ brew_id: 'last', bean: 'Kenya' }],
      asked: [],
      statistics: [
        'EDIT',
        'EDIT_FINISH',
        'EDIT_FINISH_PREPARATION_TYPE',
        'EDIT_FINISH_PREPARATION_STYLE',
      ],
      toasts: ['TOAST_BREW_EDITED_SUCCESSFULLY'],
      messages: [],
    });
    expect(world.formClosed()).toBeTrue();
  });

  it('is stored once in its place, with the new graph', async () => {
    await world.save();

    expect(world.db.writes('BREWS')).toBe(1);
    expect(world.db.uuids('BREWS')).toEqual(['last']);
    const [{ flow_profile }] = world.brews();
    expect([...world.disk.files]).toEqual([
      [flow_profile, JSON.stringify(recordedFlow())],
    ]);
  });

  describe('whose machine was told something in the shot', () => {
    beforeEach(() =>
      world.record(recordedFlow(), ['0: started', '30: stopped']),
    );
    const noted = 'Sweet\r\n0: started\r\n30: stopped';

    it('has that below its note, and so has what follows', async () => {
      await world.save();

      expect(world.brews()[0].note).toBe(noted);
      expect(world.uploadedNotes).toEqual([noted]);
    });

    it('has it there once after a try in vain', async () => {
      world.db.failingWrites.add('BREWS');
      await world.save();
      expect(world.brews()[0].note).toBe('Sweet');
      world.db.failingWrites.clear();
      await world.save();

      expect(world.brews()[0].note).toBe(noted);
    });
  });

  // The upload of a new brew goes on after its form has closed.
  it('keeps the id it got from Visualizer meanwhile, and replaces that shot there', async () => {
    await TestBed.inject(BrewCommands).setVisualizerId('last', 'shot-1');

    await world.save();

    expect(world.brews()[0].customInformation.visualizer_id).toBe('shot-1');
    expect(world.replacedShots).toEqual(['shot-1']);
  });

  it('is told to nobody while it could not be stored', async () => {
    world.db.failingWrites.add('BREWS');

    await world.save();

    expect(world.formClosed()).toBeFalse();
    expect(world.followUps()).toEqual({
      machine: [],
      visualizer: [],
      caffeine: [],
      opened: [],
      roaster: [],
      asked: [],
      // The opened form, not a save.
      statistics: ['EDIT'],
      toasts: [],
      messages: ['BREW_STORAGE_SAVE_FAILED'],
    });
  });
});
