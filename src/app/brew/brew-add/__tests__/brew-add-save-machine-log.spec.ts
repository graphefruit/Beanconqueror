import { LOG, XeniaStub } from '../../../../brew-session/__tests__/xenia-stub';
import { BrewSaveHarness } from '../../../../test-utils/brew-save-harness';

describe('A new brew saved by hand with a Xenia that keeps a log', () => {
  let world: BrewSaveHarness;
  const log = [{ line: 'shot' }];
  let machine: XeniaStub;

  beforeEach(() => {
    world = new BrewSaveHarness();
    machine = new XeniaStub({
      log,
      stored: { saveLogfilesFromMachine: true },
    });
  });

  afterEach(() => world.close());

  const save = async () => {
    world.connect(machine);
    await world.start();
    await world.openNew();
    world.record();
    await world.save();
  };

  it('has the log of the machine in its note', async () => {
    await save();

    expect(world.brews()[1].note).toBe('\r\n' + JSON.stringify(log));
    expect(world.followUps().toasts).toEqual(['TOAST_BREW_ADDED_SUCCESSFULLY']);
  });

  it('is stored without the log when the machine does not answer, and says so', async () => {
    machine.silent.add(LOG);
    await save();

    expect(world.brews()[1].note).toBe('');
    expect(world.followUps().toasts).toEqual([
      'TOAST_BREW_ADDED_SUCCESSFULLY',
      'PREPARATION_DEVICE.TYPE_XENIA.LOGS_COULD_NOT_BE_LOADED',
    ]);
    expect(world.formClosed()).toBeTrue();
  });

  it('is uploaded without the log', async () => {
    await save();

    expect(world.uploadedNotes).toEqual(['']);
  });

  it('is stored once', async () => {
    await save();

    expect(world.db.writes('BREWS')).toBe(1);
  });
});
