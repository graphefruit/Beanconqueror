import {
  MachineStub,
  MeticulousStub,
  SanremoStub,
} from '../../../brew-session/__tests__/machine-stubs';
import { Move2Stub } from '../../../brew-session/__tests__/move2-stub';
import { RecordedScale } from '../../../brew-session/__tests__/recorded-devices';
import { importedMachineStub } from '../../../brew-session/__tests__/silent-machine-stubs';
import { XeniaStub } from '../../../brew-session/__tests__/xenia-stub';
import { BrewFlow } from '../../../classes/brew/brewFlow';
import { SanremoYOUMode } from '../../../enums/preparationDevice/sanremo/sanremoYOUMode';
import type { ShotImport } from '../../../stores/brews/shot-import-rules';
import { jsonCopy } from '../../../stores/core/read-only';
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
import { STORED_BREW } from '../../../test-utils/stored-entries';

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
  let connected: MachineStub | undefined;

  beforeEach(() => {
    form = new BrewFormHarness();
    stored = kitchen();
    connected = undefined;
  });

  afterEach(async () => {
    try {
      await form.close();
    } finally {
      connected?.uninstall?.();
    }
  });

  /** Stores a brew on a machine and connects that and a scale. */
  async function connect(machine: MachineStub, brew: object): Promise<void> {
    connectMachine(stored, 'Lever', machine);
    connectMachine(stored, 'V60', machine);
    await form.store(withBrew(stored, { ...madeWith(machine), ...brew }));
    machine.install();
    connected = machine;
    await form.connect(new RecordedScale());
  }

  /** Opens a new brew on a machine, by default an espresso, with what was chosen there last. */
  async function brewOn(
    machine: MachineStub,
    preparation = 'Lever',
  ): Promise<BrewFormFields> {
    await connect(machine, { method_of_preparation: preparation });
    await form.open({ preparation });
    return form.fields;
  }

  /** Opens the espresso that is stored already, which was made with the machine. */
  async function editOn(
    machine: MachineStub,
    brew: object = {},
  ): Promise<BrewFormFields> {
    await connect(machine, brew);
    await form.open({ edit: STORED_BREW });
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

  describe('a Move 2', () => {
    it('leaves the form open with what was entered when it goes out of reach before the start', async () => {
      const machine = new Move2Stub();
      const fields = await brewOn(machine);
      await fields.type('Dose (g)', '18,5');
      await fields.type('Notes', 'Written before the shot');

      machine.goAway();
      // The driver looks for it meanwhile, and gives up.
      await form.wait(30_000);

      expect(fields.machine()).toContain('Not reachable');
      expect(form.opened).toEqual(['brew-add']);
      expect(await fields.shown('Dose (g)')).toBe('18.5');
      expect(await fields.shown('Notes')).toBe('Written before the shot');
      const { grind_weight, note } = await form.save();
      expect([grind_weight, note]).toEqual([18.5, 'Written before the shot']);
    });
  });

  describe('of a brew that is stored already', () => {
    const profiles = { classic: 'Classic', bloom: 'Long bloom' };

    for (const { machine, chooses, stores } of [
      {
        machine: () => new SanremoStub({ stopAtWeight: 36 }),
        chooses: async (fields: BrewFormFields) => {
          await form.tap('Program, P1');
          await form.chooseInSheet(SanremoYOUMode.PROFILE_P3_CONTROLLING);
          await fields.type('Stop at weight', '38,5');
        },
        stores: {
          selectedMode: SanremoYOUMode.PROFILE_P3_CONTROLLING,
          stopAtWeight: 38.5,
        },
      },
      {
        machine: () => new SanremoStub(),
        chooses: (fields: BrewFormFields) => fields.tick('Record only'),
        stores: { selectedMode: SanremoYOUMode.LISTENING },
      },
      {
        machine: () => new MeticulousStub({ profiles, chosen: 'bloom' }),
        chooses: (fields: BrewFormFields) =>
          fields.choose('Choose profile', 'Classic'),
        stores: { chosenProfileId: 'classic' },
      },
      {
        machine: () => new XeniaStub(),
        chooses: async (fields: BrewFormFields) => {
          await fields.choose('Start script on start', 'Long pull');
          await fields.choose('Start script on first drip', 'Ramp down');
          await fields.type('Weight for script execution', '34');
          await fields.choose('Choose script for weight reached', 'Bloom');
          await fields.tick('Brew by weight active');
        },
        stores: {
          scriptStartId: 4,
          scriptAtFirstDripId: 5,
          scriptAtWeightReachedNumber: 34,
          scriptAtWeightReachedId: 3,
          brew_by_weight_active: true,
        },
      },
      {
        machine: () => new Move2Stub(),
        chooses: async (fields: BrewFormFields) => {
          await fields.tick('Enable Preinfusion');
          await fields.type('Preinfusion Pause Start (s.s)', '2,5');
          await fields.type('Preinfusion Pause Time (s.s)', '4');
          await fields.type('Stop at weight', '40');
        },
        stores: {
          remotePreinfusionEnable: true,
          preinfusionPauseStart: 2.5,
          preinfusionPauseTime: 4,
          stopAtWeight: 40,
        },
      },
    ]) {
      const { type, brewParams } = machine();
      it(`can be chosen anew: ${Object.keys(stores).join(', ')} of ${type}`, async () => {
        const fields = await editOn(machine());

        await chooses(fields);

        // As it is stored, which leaves out what has no value.
        expect(await saved()).toEqual(jsonCopy({ ...brewParams, ...stores }));
      });
    }

    for (const [source, machine] of [
      ['GAGGIMATE', () => importedMachineStub('GAGGIMATE')],
      ['GAGGIUINO', () => importedMachineStub('GAGGIUINO')],
      ['METICULOUS', () => new MeticulousStub({ profiles })],
    ] as const) {
      it(`gives it the shot that is chosen from its list: ${source}`, async () => {
        const shot: ShotImport = {
          source,
          id: 7,
          timestamp: 1_767_420_000,
          profile: 'Turbo',
          profileId: 3,
          flow: Object.assign(new BrewFlow(), {
            weight: [{ timestamp: '00:00:28.350', actual_weight: 36.2 }],
          }),
          ms: 28_350,
          beverageQuantity: 36.2,
        };
        await editOn(machine(), {
          brew_time: 45,
          brew_beverage_quantity: 20,
          grind_weight: 17.5,
        });

        await form.tap('Import brew');
        await form.chooseInSheet({ shot });

        const brew = await form.save();
        expect(brew).toEqual(
          jasmine.objectContaining({
            brew_time: 28,
            brew_beverage_quantity: 36.2,
            grind_weight: 17.5,
          }),
        );
        expect(brew.config.unix_timestamp).toBe(shot.timestamp);
        expect(brew.preparationDeviceBrew.params).toEqual(
          jasmine.objectContaining({ shotId: 7 }),
        );
        const { weight } = form.file(brew.flow_profile) as BrewFlow;
        expect(weight).toEqual(shot.flow.weight);
      });
    }
  });
});
