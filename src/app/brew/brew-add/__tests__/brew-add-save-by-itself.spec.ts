import { BrewSaveHarness } from '../../../../test-utils/brew-save-harness';
import { BrewForm } from '../../../../test-utils/brew-screen-drivers';

describe('A new brew that saves itself after its stop', () => {
  let world: BrewSaveHarness;

  beforeEach(async () => {
    world = new BrewSaveHarness();
    world.settings.brew_save_automatic_active = true;
    await world.start();
    await world.openNew();
    world.record();
  });

  afterEach(() => world.close());

  it('is told to all that a new brew is told to, but asks nothing', async () => {
    await world.brewUntilItSavesItself();

    const uuid = world.brews()[1].config.uuid;
    expect(world.followUps()).toEqual({
      machine: [uuid],
      visualizer: [uuid],
      caffeine: [0.144],
      opened: ['Kenya', 'Brazil'],
      roaster: [{ brew_id: uuid, bean: 'Kenya' }],
      asked: [],
      statistics: [
        'ADD',
        'CUSTOM_PARAMETERS',
        'PARAMETER_USED_Lever',
        'ADD_FINISH',
        'ADD_FINISH_PREPARATION_TYPE',
        'ADD_FINISH_PREPARATION_STYLE',
        'BREW_TRACKED_Roaster_Kenya',
      ],
      toasts: BrewForm.told({ isNew: true, isUploaded: true }),
      messages: [],
    });
    expect(world.db.writes('BREWS')).toBe(1);
    expect(world.formClosed()).toBeTrue();
  });

  it('can be saved by hand once it could not be stored by itself', async () => {
    world.db.failingWrites.add('BREWS');
    await world.brewUntilItSavesItself();
    expect(world.brews().length).toBe(1);
    expect(world.formClosed()).toBeFalse();

    world.db.failingWrites.clear();
    await world.save();

    expect(world.brews().length).toBe(2);
    expect(world.formClosed()).toBeTrue();
  });
});
