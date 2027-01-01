import { BrewSaveHarness } from '../../../../test-utils/brew-save-harness';
import { BrewForm } from '../../../../test-utils/brew-screen-drivers';

describe('A brew repeated in its form and saved', () => {
  let world: BrewSaveHarness;

  beforeEach(() => {
    world = new BrewSaveHarness();
  });

  afterEach(() => world.close());

  it('is told to all that a new brew is told to', async () => {
    await world.start();
    await world.openNew('repeat');
    world.record();

    await world.save();

    const { config, note } = world.brews()[1];
    expect(note).toBe('Sweet');
    expect(world.followUps()).toEqual({
      machine: [config.uuid],
      visualizer: [config.uuid],
      caffeine: [0.144],
      opened: ['Kenya', 'Brazil'],
      roaster: [{ brew_id: config.uuid, bean: 'Kenya' }],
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
    expect(world.db.writes('BREWS')).toBe(1);
    expect(world.formClosed()).toBeTrue();
  });
});
