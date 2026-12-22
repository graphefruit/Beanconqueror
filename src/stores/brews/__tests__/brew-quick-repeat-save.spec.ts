import { itKnownWrong } from '../../../test-utils';
import { BrewSaveHarness } from '../../../test-utils/brew-save-harness';

describe('A brew repeated without its form', () => {
  let world: BrewSaveHarness;

  beforeEach(async () => {
    world = new BrewSaveHarness();
    await world.start();
  });

  it('is stored once and told to Apple Health and roaster, and asks about the package it emptied', async () => {
    await world.quickRepeat();

    expect(world.db.writes('BREWS')).toBe(1);
    expect(world.brews()[1].note).toBe('Sweet');
    const { caffeine, roaster, asked, statistics, toasts, messages } =
      world.followUps();
    expect(caffeine).toEqual([0.144]);
    expect(roaster.map(({ bean }) => bean)).toEqual(['Kenya']);
    expect(asked).toEqual(['Kenya']);
    expect(statistics).toEqual(['FAST_REPEAT']);
    expect(toasts).toEqual(['TOAST_BREW_REPEATED_SUCCESSFULLY']);
    expect(messages).toEqual([]);
  });

  it('has no graph, so none is uploaded', async () => {
    await world.quickRepeat();

    expect(world.brews()[1].flow_profile).toBe('');
    expect(world.followUps().visualizer).toEqual([]);
  });

  itKnownWrong(
    'opens the packages of its beans',
    'their opening date stays empty',
    async () => {
      await world.quickRepeat();

      expect(world.followUps().opened).toEqual(['Kenya', 'Brazil']);
    },
  );

  itKnownWrong(
    'is told to the machine',
    'the machine hears nothing',
    async () => {
      await world.quickRepeat();

      expect(world.followUps().machine).toEqual([world.brews()[1].config.uuid]);
    },
  );

  itKnownWrong(
    'is told to the roaster under its own id',
    'the id is empty',
    async () => {
      await world.quickRepeat();

      expect(world.followUps().roaster).toEqual([
        { brew_id: world.brews()[1].config.uuid, bean: 'Kenya' },
      ]);
    },
  );

  it('is told to nobody when it could not be stored', async () => {
    world.db.failingWrites.add('BREWS');

    await world.quickRepeat();

    expect(world.brews().length).toBe(1);
    expect(world.followUps()).toEqual({
      machine: [],
      visualizer: [],
      caffeine: [],
      opened: [],
      roaster: [],
      asked: [],
      // The tap, not a save.
      statistics: ['FAST_REPEAT'],
      toasts: [],
      messages: ['STORAGE_SAVE_FAILED'],
    });
  });
});
