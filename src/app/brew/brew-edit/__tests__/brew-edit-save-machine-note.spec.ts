import { XeniaStub } from '../../../../brew-session/__tests__/xenia-stub';
import { BrewSaveHarness } from '../../../../test-utils/brew-save-harness';

describe('An edited brew that is recorded with a Xenia', () => {
  let world: BrewSaveHarness;

  beforeEach(() => {
    world = new BrewSaveHarness();
    world.connect(new XeniaStub());
  });

  afterEach(() => world.close());

  const brew = async () => {
    await world.start();
    await world.openEdit();
    await world.brew();
  };
  const noted = [
    'Sweet',
    '0: Start script - Bloom (3)',
    '5: Stop script (Pause button) - PREPARATION_DEVICE.TYPE_XENIA.SCRIPT_LIST_GENERAL_STOP (0)',
  ].join('\r\n');

  it('has below its note what the machine was told, and so has what follows', async () => {
    await brew();
    await world.save();

    expect(world.brews()[0].note).toBe(noted);
    expect(world.uploadedNotes).toEqual([noted]);
  });

  it('has it there once after a try in vain', async () => {
    await brew();
    world.db.failingWrites.add('BREWS');
    await world.save();
    expect(world.brews()[0].note).toBe('Sweet');
    world.db.failingWrites.clear();
    await world.save();

    expect(world.brews()[0].note).toBe(noted);
  });

  it('keeps its note as it was where the form shows none', async () => {
    world.settings.manage_parameters.note = false;
    await brew();
    await world.save();

    expect(world.brews()[0].note).toBe('Sweet');
    expect(world.uploadedNotes).toEqual(['Sweet']);
  });
});
