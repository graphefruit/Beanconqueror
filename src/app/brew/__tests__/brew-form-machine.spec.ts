import {
  MachineStub,
  MeticulousStub,
  SanremoStub,
} from '../../../brew-session/__tests__/machine-stubs';
import { RecordedScale } from '../../../brew-session/__tests__/recorded-devices';
import { XeniaStub } from '../../../brew-session/__tests__/xenia-stub';
import { SanremoYOUMode } from '../../../enums/preparationDevice/sanremo/sanremoYOUMode';
import {
  connectMachine,
  kitchen,
  madeWith,
  withBrew,
} from '../../../test-utils/brew-form-data';
import { BrewFormFields } from '../../../test-utils/brew-form-fields';
import {
  BrewFormHarness,
  StoredForBrewing,
} from '../../../test-utils/brew-form-harness';

const RUNS_THROUGH =
  'You did not define a target weight, the chosen profile will be fully executed';
const STOP_BY_HAND =
  'You did not define a target weight, please stop extraction manually';

/**
 * What a new brew takes over from the last one of its machine, what the form
 * and the live view say of it, and what the brew keeps of what is chosen there.
 */
describe('The machine of a brew', () => {
  let form: BrewFormHarness;
  let stored: StoredForBrewing;

  beforeEach(() => {
    form = new BrewFormHarness();
    stored = kitchen();
  });

  afterEach(() => form.close());

  /** Opens a new brew on a machine, by default an espresso, with what was chosen there last. */
  async function brewOn(
    machine: MachineStub,
    preparation = 'Lever',
  ): Promise<BrewFormFields> {
    connectMachine(stored, preparation, machine);
    const last = { ...madeWith(machine), method_of_preparation: preparation };
    await form.store(withBrew(stored, last));
    machine.install();
    await form.connect(new RecordedScale());
    await form.open({ preparation });
    return form.fields;
  }

  /** What is stored of the machine with the brew. */
  async function saved(): Promise<Record<string, unknown>> {
    const { preparationDeviceBrew } = await form.save();
    return preparationDeviceBrew.params as Record<string, unknown>;
  }

  describe('a Sanremo YOU', () => {
    for (const [program, mode, sentence] of [
      ['P1', SanremoYOUMode.PROFILE_P1_CONTROLLING, RUNS_THROUGH],
      ['P2', SanremoYOUMode.PROFILE_P2_CONTROLLING, RUNS_THROUGH],
      ['P3', SanremoYOUMode.PROFILE_P3_CONTROLLING, RUNS_THROUGH],
      ['Manual', SanremoYOUMode.MANUAL_CONTROLLING, STOP_BY_HAND],
    ] as const) {
      it(`says what ends ${program} as long as it stops at no weight`, async () => {
        const fields = await brewOn(new SanremoStub({ mode }));
        expect(fields.machine()).toContain(sentence);

        await fields.type('Stop at weight', '36,5');

        expect(fields.machine()).not.toContain('target weight');
        expect((await saved()).stopAtWeight).toBe(36.5);
      });
    }

    it('says nothing of a weight when the app only records', async () => {
      const fields = await brewOn(
        new SanremoStub({ mode: SanremoYOUMode.LISTENING }),
      );

      expect(fields.machine()).toContain('Record only');
      expect(fields.machine()).not.toContain('target weight');
      expect(await fields.names()).not.toContain('Stop at weight');
    });

    it('shows its pressure also while a filter brew runs on it, as it is recorded', async () => {
      await brewOn(new SanremoStub(), 'V60');

      await form.tap('Start, P1');
      await form.wait(2000);

      expect(form.liveValues()).toEqual([
        'Weight',
        'Flow',
        'Pressure',
        'Temperature',
      ]);
    });
  });

  describe('a Meticulous', () => {
    const profiles = { classic: 'Classic', bloom: 'Long bloom' };

    it('offers its profiles and "No Profile", and starts with the one of the last brew', async () => {
      const fields = await brewOn(
        new MeticulousStub({ profiles, chosen: 'bloom' }),
      );

      expect(await fields.offered('Choose profile')).toEqual([
        'No Profile',
        'Classic',
        'Long bloom',
      ]);
      expect(await fields.shown('Choose profile')).toBe('Long bloom');
    });

    for (const [profile, id] of [
      ['Classic', 'classic'],
      ['No Profile', ''],
    ]) {
      it(`gives the brew the profile that is chosen: ${profile}`, async () => {
        const fields = await brewOn(
          new MeticulousStub({ profiles, chosen: 'bloom' }),
        );

        await fields.choose('Choose profile', profile);

        expect(await fields.shown('Choose profile')).toBe(profile);
        expect((await saved()).chosenProfileId).toBe(id);
      });
    }
  });

  describe('a Xenia', () => {
    const START = 'Start script on start';
    const FIRST_DRIP = 'Start script on first drip';

    it('shows the version of its interface', async () => {
      const fields = await brewOn(
        new XeniaStub({ stored: { apiVersion: 'V2' } }),
      );

      expect(fields.machine()).toContain('Xenia Machine - Api Version: V2');
    });

    it('offers the scripts it came with beside those of its owner', async () => {
      const fields = await brewOn(new XeniaStub());

      for (const script of [START, FIRST_DRIP]) {
        expect(await fields.offered(script)).toEqual([
          'Nothing',
          'Espresso, 25 seconds',
          'Espresso, endless',
          'Bloom',
          'Long pull',
          'Ramp down',
        ]);
      }
    });

    for (const [script, id] of [
      ['Nothing', 0],
      ['Espresso, 25 seconds', 1],
      ['Espresso, endless', 2],
      ['Long pull', 4],
    ] as const) {
      it(`gives the brew the script for the start that is chosen: ${script}`, async () => {
        const fields = await brewOn(new XeniaStub());

        await fields.choose(START, script);

        expect(await fields.shown(START)).toBe(script);
        expect((await saved()).scriptStartId).toBe(id);
      });
    }

    for (const [script, id] of [
      ['Nothing', 0],
      ['Ramp down', 5],
    ] as const) {
      it(`gives the brew the script for the first drip that is chosen: ${script}`, async () => {
        const fields = await brewOn(new XeniaStub({ firstDrip: 4 }));

        await fields.choose(FIRST_DRIP, script);

        expect(await fields.shown(FIRST_DRIP)).toBe(script);
        expect(await saved()).toEqual(
          jasmine.objectContaining({
            scriptStartId: 3,
            scriptAtFirstDripId: id,
          }),
        );
      });
    }

    it('takes no script for the first drip without one for the start', async () => {
      const fields = await brewOn(new XeniaStub({ firstDrip: 5 }));
      expect(await fields.locked(FIRST_DRIP)).toBeFalse();

      await fields.choose(START, 'Nothing');

      expect(await fields.locked(FIRST_DRIP)).toBeTrue();
      expect((await saved()).scriptAtFirstDripId).toBe(0);
    });

    it('takes no script for the first drip where the brew has no field for its time', async () => {
      stored.settings.manage_parameters.coffee_first_drip_time = false;

      const fields = await brewOn(new XeniaStub());

      expect(await fields.names()).not.toContain('First drip time');
      expect(await fields.locked(FIRST_DRIP)).toBeTrue();
    });
  });
});
