import { pick } from 'lodash';

import type { MachineParams } from '../../../app/brew/machines/machine-face';
import { MACHINE_FACES } from '../../../app/brew/machines/machine-faces';
import { withStartScript } from '../../../app/brew/machines/xenia/xenia-face';
import type { XeniaChoice } from '../../../brew-session/machines/xenia';
import { PreparationDeviceType } from '../../../enums/preparationDevice/preparationDeviceType';
import { SanremoYOUMode } from '../../../enums/preparationDevice/sanremo/sanremoYOUMode';
import type { IPreparationDeviceBrew } from '../../../interfaces/brew/iPreparationDeviceBrew';
import { freezeInDev } from '../../core/read-only';
import { storedBrew } from '../../preparations/__tests__/preparation-fixtures';
import { asOpened, isBegun } from '../brew-entry-rules';
import { thrownAway } from '../brew-entry-undo-rules';
import {
  machineChoice,
  machineOf,
  stepWithMachine,
} from '../machine-choice-rules';
import { Kitchen, MachineForm } from './machine-form';
import { shotWith } from './played-brew';

const { SANREMO_YOU, METICULOUS, XENIA, MOVE2, GAGGIUINO, GAGGIMATE, NONE } =
  PreparationDeviceType;
const {
  LISTENING,
  PROFILE_P1_CONTROLLING: P1,
  PROFILE_P2_CONTROLLING: P2,
  PROFILE_P3_CONTROLLING: P3,
  SLOT_CONTROLLING: PLACE,
} = SanremoYOUMode;

type Kind = keyof MachineParams;

/** What a brew had chosen at a machine; `which` tells one brew from another. */
const CHOSEN: Partial<
  Record<Kind, (which: number, weight?: number) => Record<string, unknown>>
> = {
  [SANREMO_YOU]: (which, weight = 36) => ({
    selectedMode: P1,
    slot: which,
    stopAtWeight: weight,
  }),
  [METICULOUS]: (which) => ({ chosenProfileId: `profile ${which}` }),
  [XENIA]: (which, weight = 36) => ({
    scriptStartId: which,
    scriptAtWeightReachedNumber: weight,
    brew_by_weight_active: true,
  }),
  [MOVE2]: (which, weight = 36) => ({
    remotePreinfusionEnable: true,
    preinfusionPauseTime: which,
    stopAtWeight: weight,
  }),
};
const CHOSEN_AT = Object.keys(CHOSEN) as Kind[];
const IMPORTED_FROM = [GAGGIUINO, GAGGIMATE] as const;

function newAt(type: Kind): IPreparationDeviceBrew {
  const params = MACHINE_FACES[type].first(undefined, { connected: true });
  return { type, params };
}

function brewAt(
  type: PreparationDeviceType,
  params: object | null | undefined,
  { uuid = 'brew', at = 10, bean = 'kenya', method = 'espresso' } = {},
): Record<string, unknown> {
  return storedBrew(uuid, at, {
    bean,
    method_of_preparation: method,
    preparationDeviceBrew: { type, params },
  });
}

/** One method with a machine, on whose page nothing was ever set. */
function kitchen(type: Kind, brews: Kitchen['brews'] = []): Kitchen {
  return { methods: { espresso: { type }, v60: undefined }, brews };
}

/** The names of all that `CHOSEN` can choose. */
const EVERYTHING = new Map<string | number, string>(
  [30, 36, 38, 40, 42, 45].flatMap((which) => [
    [`profile ${which}`, `Profile ${which}`],
    [which, `Script ${which}`],
  ]),
);

describe('what a brew begins with at its machine', () => {
  for (const type of CHOSEN_AT) {
    const chosen = CHOSEN[type];

    it(`is what the brew had that it starts from: ${type}`, () => {
      const from = brewAt(type, chosen(36));
      const later = brewAt(type, chosen(40), { uuid: 'later', at: 20 });

      const form = new MachineForm(kitchen(type, [from, later]));

      for (const opening of [{ from }, { repeats: from }]) {
        expect(form.opens('espresso', opening).answers().entry.machine).toEqual(
          { type, params: chosen(36) },
        );
      }
    });

    it(`is what the last brew there had where the one it starts from was made elsewhere, or there is none: ${type}`, () => {
      const elsewhere = brewAt(NONE, undefined, { uuid: 'other', at: 30 });
      const another = CHOSEN_AT.find((other) => other !== type);
      const form = new MachineForm(
        kitchen(type, [
          brewAt(type, chosen(36), { uuid: 'first' }),
          brewAt(type, chosen(40), { uuid: 'last', at: 20, method: 'other' }),
          elsewhere,
        ]),
      );

      for (const opening of [
        {},
        { from: elsewhere },
        { repeats: elsewhere },
        { from: brewAt(another, CHOSEN[another](36)) },
        { from: { ...elsewhere, preparationDeviceBrew: null } },
        { from: brewAt(type, null) },
      ]) {
        expect(form.opens('espresso', opening).answers().entry.machine).toEqual(
          { type, params: chosen(40) },
        );
      }
    });

    it(`is new where no brew was made there: ${type}`, () => {
      const form = new MachineForm(kitchen(type, [brewAt(NONE, undefined)]));

      expect(form.opens('espresso').answers().entry.machine).toEqual(
        newAt(type),
      );
    });
  }

  for (const type of IMPORTED_FROM) {
    it(`is always new at a machine whose shots are imported: ${type}`, () => {
      const from = brewAt(type, { ...newAt(type).params, shotId: 7 });

      const form = new MachineForm(kitchen(type, [from]));

      for (const opening of [{}, { from }, { repeats: from }]) {
        expect(form.opens('espresso', opening).answers().entry.machine).toEqual(
          newAt(type),
        );
      }
    });
  }

  it('is not the shot that was imported into the brew before', () => {
    const profile = { chosenProfileId: 'profile 36' };
    const imported = brewAt(METICULOUS, {
      ...profile,
      shotId: 'a1',
      shotTimestamp: 1_790_000_000,
    });
    const form = new MachineForm(kitchen(METICULOUS, [imported]));

    for (const opening of [{}, { from: imported }, { repeats: imported }]) {
      expect(form.opens('espresso', opening).params).toEqual(profile);
    }
  });

  it('leaves the brews alone that are stored', () => {
    const from = freezeInDev(brewAt(SANREMO_YOU, CHOSEN[SANREMO_YOU](36)));
    const form = new MachineForm(kitchen(SANREMO_YOU, [from]));

    form.opens('espresso', { from }).answers().types(40).choosesMode(LISTENING);

    expect(form.params).toEqual({
      ...CHOSEN[SANREMO_YOU](36),
      selectedMode: LISTENING,
      stopAtWeight: 0,
    });
    expect(machineOf(from).params).toEqual(CHOSEN[SANREMO_YOU](36));
  });

  it('is nothing for a brew that was made without one, whatever was left of its settings', () => {
    for (const params of [undefined, null, {}, { stopAtWeight: 36 }]) {
      expect(machineOf(brewAt(NONE, params))).toBeUndefined();
    }
    expect(machineOf({})).toBeUndefined();
  });

  it('is nothing with a method that has no machine, or one that this version does not know', () => {
    const methods = {
      v60: undefined,
      none: { type: NONE },
      unknown: { type: 'LATER' as PreparationDeviceType },
    };
    const brews = [brewAt('LATER' as PreparationDeviceType, { some: 'thing' })];

    for (const method of Object.keys(methods)) {
      const { entry } = new MachineForm({ methods, brews })
        .opens(method)
        .answers();

      expect(Object.keys(entry)).not.toContain('machine');
      expect(Object.keys(entry)).not.toContain('stopFrom');
    }
  });

  describe('while that is away', () => {
    for (const type of [SANREMO_YOU, METICULOUS, MOVE2] as const) {
      it(`is there as well: ${type}`, () => {
        const from = brewAt(type, CHOSEN[type](36));
        const form = new MachineForm(kitchen(type, [from]));

        expect(form.opens('espresso', { from }).entry.machine).toEqual({
          type,
          params: CHOSEN[type](36),
        });
        expect(form.staysAway().entry.machine).toEqual({
          type,
          params: CHOSEN[type](36),
        });
      });
    }

    for (const type of IMPORTED_FROM) {
      it(`says which machine it is as well: ${type}`, () => {
        const form = new MachineForm(kitchen(type)).opens('espresso');

        expect(form.staysAway().entry.machine).toEqual(newAt(type));
      });
    }

    it('is nothing of a Xenia, whose scripts only the machine itself knows', () => {
      const from = brewAt(XENIA, CHOSEN[XENIA](36));
      const form = new MachineForm(kitchen(XENIA, [from]));

      form.opens('espresso', { from });
      expect(form.entry.machine).toBeUndefined();
      expect(form.staysAway().entry.machine).toBeUndefined();
    });

    it('comes with the answer of a Xenia, as if it had been there from the opening on', () => {
      const repeated = brewAt(XENIA, CHOSEN[XENIA](36));
      const later = brewAt(XENIA, CHOSEN[XENIA](40), { uuid: 'l', at: 20 });
      const brews = [repeated, later];
      const form = new MachineForm(kitchen(XENIA, brews));

      form.opens('espresso', { repeats: repeated }).answers(EVERYTHING);

      expect(form.params).toEqual(CHOSEN[XENIA](36));
      expect(form.stop).toEqual([36, 'form']);
    });

    it('comes with it also into a brew that runs already, as the app stops the machine there', () => {
      const last = brewAt(XENIA, CHOSEN[XENIA](36));
      const form = new MachineForm(kitchen(XENIA, [last]));

      form.opens('espresso').starts().answers(EVERYTHING);

      expect(form.params).toEqual(CHOSEN[XENIA](36));
      expect(form.stop).toEqual([36, 'last']);
    });
  });
});

describe('what the machine does not have any more', () => {
  const SCRIPTS = {
    scriptStartId: 3,
    scriptAtFirstDripId: 4,
    scriptAtWeightReachedId: 5,
    scriptAtWeightReachedNumber: 36,
    brew_by_weight_active: true,
  };

  it('goes as soon as it has answered, and is said once', () => {
    const last = brewAt(METICULOUS, { chosenProfileId: 'gone' });
    const form = new MachineForm(kitchen(METICULOUS, [last]));

    form.opens('espresso');
    expect(form.params).toEqual({ chosenProfileId: 'gone' });
    form.answers(EVERYTHING);

    expect(form.params).toEqual({ chosenProfileId: '' });
    expect(form.isGone).toBeTrue();
    expect(form.answers(EVERYTHING).isGone).toBeFalse();
  });

  it('goes out of what a Xenia brings along with its answer, script by script', () => {
    const last = brewAt(XENIA, SCRIPTS);
    const form = new MachineForm(kitchen(XENIA, [last]));

    form.opens('espresso').answers(new Map([[3, 'Bloom']]));

    expect(form.params).toEqual({
      ...SCRIPTS,
      scriptAtFirstDripId: 0,
      scriptAtWeightReachedId: 0,
    });
    expect(form.isGone).toBeTrue();
  });

  it('is nothing where all of it is there, nobody knows it, or nothing was chosen', () => {
    for (const [type, params, names] of [
      [METICULOUS, { chosenProfileId: 'profile 36' }, EVERYTHING],
      [METICULOUS, { chosenProfileId: 'gone' }, undefined],
      [METICULOUS, { chosenProfileId: '' }, EVERYTHING],
      [METICULOUS, {}, EVERYTHING],
      [XENIA, { ...SCRIPTS, scriptStartId: 1 }, undefined],
      [
        XENIA,
        SCRIPTS,
        new Map([3, 4, 5].map((id): [number, string] => [id, `Script ${id}`])),
      ],
      [SANREMO_YOU, CHOSEN[SANREMO_YOU](36), new Map([[1, 'Damian']])],
    ] as const) {
      const last = brewAt(type, params);
      const form = new MachineForm(kitchen(type, [last]));

      expect(form.opens('espresso').answers(names).isGone)
        .withContext(JSON.stringify(params))
        .toBeFalse();
      expect(form.params).toEqual(
        jasmine.objectContaining<Record<string, unknown>>(params),
      );
    }
  });

  it('is not said as long as a machine that is away has told nothing', () => {
    const last = brewAt(XENIA, SCRIPTS);
    const form = new MachineForm(kitchen(XENIA, [last])).opens('espresso');

    expect(form.staysAway().isGone).toBeFalse();
  });

  it('stays while the machine is away, though it has told before what it has', () => {
    const last = brewAt(METICULOUS, { chosenProfileId: 'gone' });
    const form = new MachineForm(kitchen(METICULOUS, [last])).opens('espresso');

    form.staysAway(EVERYTHING);
    expect(form.params).toEqual({ chosenProfileId: 'gone' });
    expect(form.isGone).toBeFalse();

    expect(form.answers(EVERYTHING).isGone).toBeTrue();
  });

  it('is not said where a brew of an older version names no profile at all', () => {
    const last = brewAt(METICULOUS, { chosenProfileId: null });
    const form = new MachineForm(kitchen(METICULOUS, [last]));

    form.opens('espresso').answers(EVERYTHING);

    expect(form.params).toEqual({ chosenProfileId: '' });
    expect(form.isGone).toBeFalse();
  });
});

describe('a stored brew', () => {
  const later = (type: Kind) =>
    brewAt(type, CHOSEN[type]?.(45) ?? { shotId: 9 }, { uuid: 'l', at: 99 });
  const KINDS = Object.keys(MACHINE_FACES) as Kind[];
  const WITHOUT = brewAt(NONE, undefined);
  const AT_P1 = brewAt(SANREMO_YOU, CHOSEN[SANREMO_YOU](38));
  /** At a machine that this version does not know. */
  const LATER = 'LATER' as Kind;
  const AT_LATER = brewAt(LATER, { some: 'thing' });
  const STORED = [
    WITHOUT,
    AT_LATER,
    ...CHOSEN_AT.map((type) => brewAt(type, CHOSEN[type](38))),
    ...[METICULOUS, ...IMPORTED_FROM].map((type) =>
      brewAt(type, { chosenProfileId: 'gone', shotId: 7, shotTimestamp: 5 }),
    ),
  ];
  const typeOf = (brew: object) => machineOf(brew)?.type ?? NONE;

  /** What the entry has of any machine. */
  const atMachine = ({ entry }: MachineForm) =>
    pick(entry, ['machine', 'stopFrom', 'aside', 'asideStopFrom']);

  /** Its method has this machine by now, and other brews were made at each since. */
  function opens(
    edits: object,
    type: Kind | undefined,
    other?: Kind,
  ): MachineForm {
    const connected = (kind: Kind | undefined) =>
      kind && {
        type: kind,
        customParams: { stopWeightStart: 'bean', brewStopAtWeight: 33 },
      };
    return new MachineForm({
      methods: {
        espresso: connected(type),
        other: connected(other),
        'same kind': connected(machineOf(edits)?.type as Kind),
        v60: undefined,
      },
      brews: [edits, ...KINDS.map(later)],
    }).opens('espresso', { edits });
  }

  describe('with the shot that it was stored with', () => {
    for (const type of [undefined, ...KINDS]) {
      it(`keeps what it was made with, while its method has by now: ${type ?? 'no machine'}`, () => {
        for (const edits of STORED) {
          const form = opens(edits, type);
          const made = atMachine(form);

          for (const [what, does] of Object.entries({
            asked: () => form.asks(),
            answered: () => form.answers(EVERYTHING),
            away: () => form.staysAway(),
            'another bean': () => form.choosesBean('brazil'),
            'another grinder': () => form.choosesGrinder('df64'),
          })) {
            does();

            expect(atMachine(form))
              .withContext(`${what}, made at ${typeOf(edits)}`)
              .toEqual(made);
            expect(form.isGone).toBeFalse();
          }
        }
      });
    }

    it('has nothing at the machine of another method, as nobody has asked that', () => {
      for (const method of ['other', 'v60']) {
        const form = opens(AT_P1, SANREMO_YOU, MOVE2).choosesMethod(method);
        form.answers(EVERYTHING).choosesBean('brazil');
        expect(atMachine(form)).toEqual({
          aside: machineOf(AT_P1),
          asideStopFrom: 'form',
        });

        const none = opens(WITHOUT, SANREMO_YOU, MOVE2).choosesMethod(method);
        expect(none.answers(EVERYTHING).entry.machine).toBeUndefined();
      }
    });

    it('takes what it was made with along to a method with the same kind of machine', () => {
      for (const type of [SANREMO_YOU, MOVE2, undefined] as const) {
        const form = opens(AT_P1, type, SANREMO_YOU);
        const made = atMachine(form);

        form.choosesMethod('other').answers(EVERYTHING);
        expect(atMachine(form)).toEqual(made);
        form.choosesMethod('v60', 'other').choosesBean('brazil');
        expect(atMachine(form)).toEqual(made);
      }
    });

    it('has it back once its own method is chosen again, whatever that has by now', () => {
      for (const type of [SANREMO_YOU, MOVE2, undefined] as const) {
        for (const other of ['v60', 'other']) {
          const form = opens(AT_P1, type, METICULOUS);
          const made = atMachine(form);

          form.choosesMethod(other, 'espresso').answers(EVERYTHING);

          expect(atMachine(form))
            .withContext(`${type}, after ${other}`)
            .toEqual(made);
        }
      }
    });

    it('has the machine of its method once somebody enters a choice there', () => {
      for (const type of CHOSEN_AT) {
        const params = CHOSEN[type](42) as object;
        const form = opens(WITHOUT, type);

        form.sets(params as MachineParams[Kind]);
        expect(form.entry.machine).toEqual({ type, params });
        expect(form.choosesBean('brazil').entry.machine).toEqual({
          type,
          params,
        });
      }
    });
  });

  describe('that is recorded anew', () => {
    for (const type of KINDS) {
      it(`has new settings of the machine that is connected where it was made at another, or without: ${type}`, () => {
        const made = STORED.filter((brew) => typeOf(brew) !== type);
        for (const edits of [...made, brewAt(type, undefined)]) {
          const form = opens(edits, type).recordsAnew().answers(EVERYTHING);

          expect(form.entry.machine)
            .withContext(`made at ${typeOf(edits)}`)
            .toEqual(newAt(type));
          expect(form.isGone).toBeFalse();
        }
      });
    }

    it('keeps its settings for the same kind of machine, but not its old shot', () => {
      for (const type of CHOSEN_AT) {
        const params = CHOSEN[type](38);
        const edits = brewAt(type, { ...params, shotId: 7, shotTimestamp: 5 });
        const form = opens(edits, type).recordsAnew().answers(EVERYTHING);

        expect(form.entry.machine).toEqual({ type, params });
        expect(form.entry.stopFrom).toBe('form');
        expect(form.choosesBean('brazil').params).toEqual(params);
        expect(form.isGone).toBeFalse();
      }
    });

    it('loses a profile or a script that the machine does not have any more, and says so', () => {
      const scripts = {
        scriptStartId: 38,
        scriptAtFirstDripId: 99,
        scriptAtWeightReachedNumber: 36,
      };
      for (const [type, params, left] of [
        [METICULOUS, { chosenProfileId: 'gone' }, { chosenProfileId: '' }],
        [XENIA, scripts, { ...scripts, scriptAtFirstDripId: 0 }],
      ] as const) {
        const form = opens(brewAt(type, params), type).recordsAnew();
        expect(form.params).toEqual({ ...params });

        expect(form.answers(EVERYTHING).isGone).toBeTrue();
        expect(form.params).toEqual({ ...left });
        expect(form.answers(EVERYTHING).isGone).toBeFalse();
      }
    });

    it('has nothing where its method has no machine by now, or one that this version does not know', () => {
      for (const type of [undefined, LATER] as const) {
        for (const edits of STORED.filter((brew) => typeOf(brew) !== type)) {
          const form = opens(edits, type).recordsAnew().answers(EVERYTHING);

          expect(form.entry.machine)
            .withContext(`made at ${typeOf(edits)}`)
            .toBeUndefined();
        }
      }
      const unknown = opens(AT_LATER, LATER).recordsAnew();
      expect(unknown.answers(EVERYTHING).entry.machine).toEqual(
        machineOf(AT_LATER),
      );
    });

    it('has new settings of the machine of another method, and its own back with its own', () => {
      const form = opens(AT_P1, SANREMO_YOU, MOVE2).recordsAnew();
      form.choosesMethod('other').answers(EVERYTHING);
      expect(form.entry.machine).toEqual(newAt(MOVE2));

      form.choosesMethod('espresso').answers(EVERYTHING);
      expect(form.entry.machine).toEqual(machineOf(AT_P1));
    });

    it('is as it was stored with "Undo", whatever the machine has told meanwhile', () => {
      for (const type of [undefined, ...KINDS]) {
        for (const edits of STORED) {
          const form = opens(edits, type);
          const { entry } = form;

          form.recordsAnew().answers(EVERYTHING).hasItsShotBack();

          expect(form.entry)
            .withContext(`${type}, made at ${typeOf(edits)}`)
            .toEqual(entry);
        }
      }
    });

    it('has what it was made with back with its shot, whatever method was chosen for the next one', () => {
      const machine = machineOf(AT_P1);
      for (const [method, made] of [
        ['espresso', { machine, stopFrom: 'form' }],
        ['same kind', { machine, stopFrom: 'form' }],
        ['other', { aside: machine, asideStopFrom: 'form' }],
        ['v60', { aside: machine, asideStopFrom: 'form' }],
      ] as const) {
        for (const by of [MOVE2, SANREMO_YOU] as const) {
          for (const first of ['espresso', 'v60', 'other']) {
            const context = `${method} after ${first}, at ${by} by now`;
            const form = opens(AT_P1, by, MOVE2).choosesMethod(first);
            form.recordsAnew().answers(EVERYTHING);
            form.choosesMethod('other').answers(EVERYTHING);
            form.choosesMethod(method).answers(EVERYTHING);

            form.hasItsShotBack();

            if (first === 'espresso') {
              expect(atMachine(form)).withContext(context).toEqual(made);
            }
            // It was set aside then, and only its method says whether it stays so.
            expect(atMachine(form.asks())).withContext(context).toEqual(made);
          }
        }
      }
    });

    it('has the program and the weight of its shot back with that, not those for the next one', () => {
      const form = opens(AT_P1, SANREMO_YOU).recordsAnew().answers(EVERYTHING);
      form.choosesMode(P2).types(42);
      expect(form.stop).toEqual([42, 'own']);

      form.hasItsShotBack();

      expect(form.entry).toEqual(opens(AT_P1, SANREMO_YOU).entry);
    });

    it('has the settings of its own method back with the undo of another one that was chosen before', () => {
      const chooses = () =>
        opens(AT_P1, SANREMO_YOU, MOVE2).choosesMethod('other');
      const anew = chooses().recordsAnew().answers(EVERYTHING);
      expect(anew.entry.machine).toEqual(newAt(MOVE2));

      anew.undoes().answers(EVERYTHING);
      expect(anew.entry.machine).toEqual(machineOf(AT_P1));

      const back = chooses().recordsAnew().answers(EVERYTHING);
      back.hasItsShotBack().undoes();
      expect(back.entry).toEqual(opens(AT_P1, SANREMO_YOU).entry);
    });
  });
});

describe('once the shot of a new brew is over', () => {
  const METHODS = {
    lever: { type: SANREMO_YOU },
    other: { type: SANREMO_YOU },
    move2: { type: MOVE2 },
    xenia: { type: XENIA },
    v60: undefined,
  };
  const BREWS = [
    brewAt(SANREMO_YOU, CHOSEN[SANREMO_YOU](36), { method: 'lever' }),
    brewAt(MOVE2, CHOSEN[MOVE2](5, 33), { method: 'move2', at: 20 }),
    brewAt(XENIA, CHOSEN[XENIA](36, 30), { method: 'xenia', at: 30 }),
  ];
  const brewedWith = (method: string) =>
    new MachineForm({ methods: METHODS, brews: BREWS })
      .opens(method)
      .answers(EVERYTHING)
      .starts()
      .stops();

  it('what it was made with is laid aside with another method, and is back with its own', () => {
    for (const method of ['v60', 'move2', 'xenia']) {
      const form = brewedWith('lever');
      const { machine, stopFrom } = form.entry;

      form.choosesMethod(method).answers(EVERYTHING);

      expect(form.entry.machine).withContext(method).toBeUndefined();
      expect(form.entry.aside).withContext(method).toEqual(machine);
      expect(form.isGone).withContext(method).toBeFalse();

      form.choosesMethod('lever').answers(EVERYTHING);

      expect(form.entry.machine).withContext(method).toEqual(machine);
      expect(form.entry.stopFrom).withContext(method).toBe(stopFrom);
    }
  });

  it('it stays with a method that has the same kind of machine', () => {
    const form = brewedWith('lever');
    const { machine } = form.entry;

    expect(form.choosesMethod('other').answers().entry.machine).toEqual(
      machine,
    );
  });

  it('a machine that answers only then brings nothing, nor takes anything out', () => {
    const late = new MachineForm({ methods: METHODS, brews: BREWS })
      .opens('xenia')
      .starts()
      .stops();
    expect(late.answers(EVERYTHING).entry.machine).toBeUndefined();

    const form = brewedWith('xenia');
    const { machine } = form.entry;

    form.answers(new Map());

    expect(form.entry.machine).toEqual(machine);
    expect(form.isGone).toBeFalse();
  });

  it('a machine that answers after a reset leaves the shot alone that can be had back', () => {
    const late = new MachineForm({ methods: METHODS, brews: BREWS })
      .opens('xenia')
      .starts()
      .stops();
    const step = thrownAway(late.entry, shotWith({}));

    const { before, after } = stepWithMachine(
      step,
      late.resumes().answers(EVERYTHING).sources(),
    );

    expect(before.machine).toBeUndefined();
    expect(after.machine.params).toEqual(CHOSEN[XENIA](36, 30));
  });

  it('the choice is made anew for the next shot, with "Reset" and with "Resume"', () => {
    const form = brewedWith('lever').choosesMethod('move2').answers();

    expect(form.throwsAway().params).toEqual(CHOSEN[MOVE2](5, 33));
    // Whatever was set there meanwhile lies with the other method.
    expect(form.entry.aside.type).toBe(SANREMO_YOU);

    const late = new MachineForm({ methods: METHODS, brews: BREWS })
      .opens('xenia')
      .starts()
      .stops();

    expect(late.resumes().answers(EVERYTHING).params).toEqual(
      CHOSEN[XENIA](36, 30),
    );
  });
});

describe('the machine that is set aside', () => {
  const methods = {
    espresso: { type: SANREMO_YOU },
    move: { type: MOVE2 },
    profile: { type: METICULOUS },
    v60: undefined,
  };

  it('comes back as it was with its method, whether the other has a machine or none', () => {
    for (const other of ['move', 'v60']) {
      const form = new MachineForm({ methods });
      form.opens('espresso').choosesMode(P2);
      const { machine } = form.entry;

      expect(form.choosesMethod(other).entry.aside).toEqual(machine);
      expect(form.choosesMethod('espresso').entry.machine).toEqual(machine);
    }
  });

  it('is the one before alone, so a third machine takes the place of the first', () => {
    const form = new MachineForm({ methods }).opens('espresso').choosesMode(P2);

    form.choosesMethod('move', 'profile');
    expect(form.entry.aside).toEqual(newAt(MOVE2));

    form.choosesMethod('espresso');
    expect(form.entry.machine).toEqual(newAt(SANREMO_YOU));
  });
});

describe('the weight that the app stops the machine at', () => {
  /** On the page of the machine: per bean, and 45 g for another program without one. */
  const PER_BEAN = { stopWeightStart: 'bean', brewStopAtWeightP2: 45 };
  /** With a script that every one of these machines has. */
  const stoppedAt = (type: Kind, weight: number) => CHOSEN[type](30, weight);
  /**
   * With both methods a brew with one bean was stopped at 36 g and one with another at 42 g;
   * the last brew at the machine, with a third method, at 40 g.
   */
  const at = (type: Kind) => [
    brewAt(type, stoppedAt(type, 40), {
      uuid: 'last',
      at: 300,
      method: 'a bar',
    }),
    ...['espresso', 'same machine'].flatMap((method) => [
      brewAt(type, stoppedAt(type, 36), {
        uuid: `k ${method}`,
        at: 100,
        method,
      }),
      brewAt(type, stoppedAt(type, 42), {
        uuid: `b ${method}`,
        at: 200,
        bean: 'brazil',
        method,
      }),
    ]),
  ];
  const [last, , brazil] = at(SANREMO_YOU);

  function sanremo(
    customParams: Record<string, unknown> = PER_BEAN,
    brews: Kitchen['brews'] = at(SANREMO_YOU),
  ): MachineForm {
    return new MachineForm({
      methods: {
        espresso: { type: SANREMO_YOU, customParams },
        'same machine': { type: SANREMO_YOU, customParams },
        'other machine': { type: MOVE2 },
        v60: undefined,
      },
      brews,
    });
  }

  /** Chosen until the Sanremo YOU is there again. */
  const OTHER_METHODS = [
    ['another method with the machine', ['same machine']],
    ['a method without a machine and back', ['v60', 'espresso']],
    ['one with another machine and back', ['other machine', 'espresso']],
  ] as const;

  describe('of a new brew', () => {
    it('is that of the last brew with the bean on the program, while all else is that of the last brew', () => {
      const p3 = { selectedMode: P3, stopAtWeight: 33 };
      const brews = [
        ...at(SANREMO_YOU),
        brewAt(SANREMO_YOU, p3, { uuid: 'p3', at: 250 }),
        brewAt(SANREMO_YOU, CHOSEN[SANREMO_YOU](3, 50), {
          uuid: 'other',
          at: 400,
          method: 'a bar',
        }),
      ];

      const form = sanremo(PER_BEAN, brews).opens('espresso');

      expect(form.stop).toEqual([36, 'bean']);
      expect(form.params).toEqual(CHOSEN[SANREMO_YOU](3, 36));
    });

    it('is that of the bean that is brewed, not of the brew that it starts from', () => {
      const form = sanremo().opens('espresso', {
        from: brazil,
        bean: 'kenya',
      });

      expect(form.stop).toEqual([36, 'bean']);
    });

    it('is the fixed one of the program where that is set, or where the bean has none', () => {
      const fixed = { stopWeightStart: 'fixed', brewStopAtWeightP1: 34 };

      expect(sanremo(fixed).opens('espresso').stop).toEqual([34, 'fixed']);
      expect(
        sanremo({ ...fixed, stopWeightStart: 'bean' }).opens('espresso', {
          bean: 'ethiopia',
        }).stop,
      ).toEqual([34, 'fixed']);
    });

    it('is that of the last brew on the program where nobody has set anything', () => {
      expect(sanremo({}).opens('espresso').stop).toEqual([42, 'last']);
    });

    it('stays the one of the brew that it starts from where the program has none', () => {
      const form = sanremo({}, [last]).opens('espresso');
      expect(form.stop).toEqual([40, 'last']);

      expect(form.choosesMode(P3).stop).toEqual([40, 'last']);
      // Once a fixed one is set, also "off", that counts.
      expect(
        sanremo({ brewStopAtWeightP1: 0 }, [last]).opens('espresso').stop,
      ).toEqual([0, 'fixed']);
    });

    it('is that of the bean that is chosen later', () => {
      const form = sanremo().opens('espresso', { bean: '' });
      expect(form.stop).toEqual([0, 'fixed']);

      expect(form.choosesBean('brazil').stop).toEqual([42, 'bean']);
      expect(form.choosesBean('kenya').stop).toEqual([36, 'bean']);
    });

    it('is there at a Move 2, and at a Xenia with "Brew by weight" of the same brew', () => {
      const fixed = {
        stopWeightStart: 'fixed',
        brewStopAtWeight: 34,
        brewByWeightActive: true,
      };
      for (const type of [MOVE2, XENIA] as const) {
        const form = new MachineForm({
          methods: { espresso: { type, customParams: fixed } },
          brews: at(type),
        });

        expect(form.opens('espresso').answers(EVERYTHING).stop)
          .withContext(type)
          .toEqual([34, 'fixed']);
      }
      const unticked = {
        ...stoppedAt(XENIA, 42),
        brew_by_weight_active: false,
      };
      const xenia = new MachineForm({
        methods: { espresso: { type: XENIA, customParams: PER_BEAN } },
        brews: [
          ...at(XENIA),
          brewAt(XENIA, unticked, { uuid: 'u', at: 250, bean: 'brazil' }),
        ],
      });
      xenia.opens('espresso').answers(EVERYTHING);
      expect(xenia.params.brew_by_weight_active).toBeTrue();

      xenia.choosesBean('brazil');

      expect(xenia.params).toEqual(unticked);
    });
  });

  describe('follows', () => {
    it('program and bean until somebody types one', () => {
      const form = sanremo().opens('espresso').answers();
      expect(form.stop).toEqual([36, 'bean']);
      expect(form.choosesBean('brazil').stop).toEqual([42, 'bean']);
      expect(form.choosesMode(P2).stop).toEqual([45, 'fixed']);

      form.types(38).choosesMode(P1).choosesBean('kenya');

      expect(form.stop).toEqual([38, 'own']);
    });

    for (const type of [MOVE2, XENIA] as const) {
      it(`the bean at a ${type} until somebody types one, also 0 g`, () => {
        const methods = {
          espresso: { type, customParams: PER_BEAN },
          'same machine': { type, customParams: PER_BEAN },
        };
        for (const typed of [38, 0]) {
          const form = new MachineForm({ methods, brews: at(type) });
          form.opens('espresso').answers(EVERYTHING);
          expect(form.stop).toEqual([36, 'bean']);
          expect(form.choosesBean('brazil').stop).toEqual([42, 'bean']);

          form.types(typed).choosesBean('kenya');
          expect(form.stop).toEqual([typed, 'own']);
          form.choosesMethod('same machine').answers(EVERYTHING);
          form.choosesBean('brazil');
          expect(form.stop).toEqual([typed, 'own']);
        }
      });
    }

    it('the program that the app is to start on a machine that it only recorded before', () => {
      const recorded = brewAt(
        SANREMO_YOU,
        { selectedMode: LISTENING, stopAtWeight: 0 },
        { uuid: 'r', at: 400, method: 'a bar' },
      );
      const form = sanremo(PER_BEAN, [...at(SANREMO_YOU), recorded]);

      expect(form.opens('espresso').stop).toEqual([undefined, undefined]);
      expect(form.choosesMode(P1).stop).toEqual([36, 'bean']);
      expect(form.choosesMode(LISTENING).stop).toEqual([undefined, undefined]);
      expect(form.params.stopAtWeight).toBe(0);
      expect(form.choosesMode(P1).stop).toEqual([36, 'bean']);
    });

    it('the program that is chosen after a brew from a place, whose weight belongs to no program', () => {
      for (const weight of [0, 40]) {
        const place = brewAt(
          SANREMO_YOU,
          { selectedMode: PLACE, slot: 12, stopAtWeight: weight },
          { uuid: 'p', at: 400, method: 'a bar' },
        );
        const form = sanremo(PER_BEAN, [...at(SANREMO_YOU), place]);

        expect(form.opens('espresso').stop).toEqual([weight, 'last']);
        expect(form.choosesMode(P1).stop).toEqual([36, 'bean']);
        // A place has none of its own, so it keeps what stood there.
        expect(form.choosesMode(PLACE).stop).toEqual([36, 'last']);
        expect(form.choosesMode(P2).stop).toEqual([45, 'fixed']);
      }
    });

    it('a program that is switched off as well, and the one after it', () => {
      const form = sanremo().opens('espresso').choosesMode(P3);
      expect(form.stop).toEqual([0, 'fixed']);

      form.choosesMethod('same machine').choosesMode(P2);

      expect(form.stop).toEqual([45, 'fixed']);
    });

    for (const [name, methods] of OTHER_METHODS) {
      it(`also after ${name}`, () => {
        const form = sanremo()
          .opens('espresso')
          .choosesMethod(...methods);

        expect(form.choosesBean('brazil').choosesBean('kenya').stop).toEqual([
          36,
          'bean',
        ]);
      });

      it(`also after ${name}, chosen while the app only recorded`, () => {
        const form = sanremo().opens('espresso').choosesMode(LISTENING);

        form.choosesMethod(...methods).choosesMode(P1);

        expect(form.stop).toEqual([36, 'bean']);
      });
    }

    it('the page of the machine that the other method has', () => {
      const form = new MachineForm({
        methods: {
          espresso: { type: SANREMO_YOU, customParams: PER_BEAN },
          other: {
            type: SANREMO_YOU,
            customParams: { stopWeightStart: 'fixed', brewStopAtWeightP1: 33 },
          },
        },
        brews: at(SANREMO_YOU),
      });

      form.opens('espresso').choosesMethod('other');

      expect(form.stop).toEqual([33, 'fixed']);
      expect(form.params.selectedMode).toBe(P1);
    });

    it('nothing but bean, method and program: not a second answer, nor another tick', () => {
      const form = new MachineForm({
        methods: { espresso: { type: XENIA, customParams: PER_BEAN } },
        brews: at(XENIA),
      });
      form.opens('espresso').answers(EVERYTHING);
      const params = {
        ...(form.params as object as XeniaChoice),
        brew_by_weight_active: false,
      };

      form.sets(params).answers(EVERYTHING);
      expect(form.params).toEqual({ ...params });
      expect(form.stop).toEqual([36, 'bean']);

      const { draft } = form.entry;
      const ground = { ...draft, values: { ...draft.values, mill: 'other' } };
      expect(
        machineChoice(form.entry, ground, form.sources()).machine.params,
      ).toEqual(params);
    });

    it('nothing once the brew has started', () => {
      const form = sanremo().opens('espresso').answers().starts();

      expect(form.choosesBean('brazil').stop).toEqual([36, 'bean']);
      expect(form.choosesMethod('same machine').stop).toEqual([36, 'bean']);
    });
  });

  describe('that somebody has typed', () => {
    for (const [name, methods] of OTHER_METHODS) {
      for (const typed of [0, 38]) {
        it(`stays at ${typed} g after ${name}, whatever bean or program follows`, () => {
          const form = sanremo().opens('espresso').types(typed);

          form.choosesMethod(...methods).choosesBean('brazil');
          expect(form.stop).toEqual([typed, 'own']);
          expect(form.choosesMode(P2).stop).toEqual([typed, 'own']);
        });
      }
    }

    it('stays at 0 g also while the app only records, and between two methods', () => {
      const form = sanremo().opens('espresso').types(0);

      form.choosesMode(LISTENING).choosesMethod('same machine');
      expect(form.choosesMode(P1).stop).toEqual([0, 'own']);

      const other = sanremo().opens('espresso').choosesMethod('same machine');
      other.types(0).choosesMethod('same machine').choosesBean('brazil');
      expect(other.stop).toEqual([0, 'own']);
    });

    it('goes with a brew that is only recorded, as in the form of today', () => {
      const form = sanremo().opens('espresso').types(38).choosesMode(LISTENING);

      expect(form.choosesMode(P1).stop).toEqual([36, 'bean']);
    });

    it('counts in the sheet of the machine as on the plate', () => {
      const form = sanremo().opens('espresso');

      form.sets({
        ...(form.entry.machine.params as MachineParams[typeof SANREMO_YOU]),
        stopAtWeight: 38,
      });

      expect(form.choosesBean('brazil').stop).toEqual([38, 'own']);
    });

    it('leaves the rest as it is, the tick of a Xenia, too', () => {
      const form = new MachineForm(kitchen(XENIA, at(XENIA)));
      form.opens('espresso').answers(EVERYTHING);

      form.types(38);

      expect(form.params).toEqual(stoppedAt(XENIA, 38));
    });

    it('is none where the app stops nothing', () => {
      const recorded = sanremo().opens('espresso').choosesMode(LISTENING);
      const meticulous = new MachineForm(kitchen(METICULOUS)).opens('espresso');
      const without = new MachineForm(kitchen(XENIA)).opens('v60');

      for (const form of [recorded, meticulous, without]) {
        const { entry } = form;
        expect(form.types(38).entry).toEqual(entry);
      }
    });

    describe('can be given up', () => {
      it('for the one that the page of the machine has, which goes with the bean again', () => {
        const form = sanremo().opens('espresso').types(38);
        expect(form.choosesBean('brazil').offered).toEqual([42, 'bean']);

        form.takesOffered();

        expect(form.params).toEqual(stoppedAt(SANREMO_YOU, 42));
        expect(form.stop).toEqual([42, 'bean']);
        expect(form.choosesBean('kenya').stop).toEqual([36, 'bean']);
      });

      for (const type of [SANREMO_YOU, MOVE2, XENIA] as const) {
        it(`for that of the last brew where nothing was ever set on the page: ${type}`, () => {
          const [there] = at(type);
          const form = new MachineForm(kitchen(type, [there]));
          form.opens('espresso').answers(EVERYTHING);
          expect(form.stop).toEqual([40, 'last']);

          expect(form.types(38).offered).toEqual([40, 'last']);
          expect(form.choosesBean('brazil').offered).toEqual([40, 'last']);
          expect(form.takesOffered().params).toEqual(stoppedAt(type, 40));
        });
      }

      it('for that of the last brew from the same place', () => {
        const place = { selectedMode: PLACE, slot: 12, stopAtWeight: 40 };
        const form = sanremo(PER_BEAN, [
          ...at(SANREMO_YOU),
          brewAt(SANREMO_YOU, place, { uuid: 'p', at: 400, method: 'a bar' }),
        ]);

        form.opens('espresso').types(38);
        expect(form.offered).toEqual([40, 'last']);

        const params =
          form.params as object as MachineParams[typeof SANREMO_YOU];
        expect(form.sets({ ...params, slot: 3 }).offered).toBeUndefined();
        expect(form.sets({ ...params, slot: 12 }).offered).toBeDefined();
      });

      it('for that of the brew that is repeated, whatever bean or program followed', () => {
        const repeats = brewAt(SANREMO_YOU, stoppedAt(SANREMO_YOU, 33));
        const form = sanremo().opens('espresso', { repeats }).types(38);

        expect(form.offered).toEqual([33, 'form']);
        form.choosesBean('brazil').choosesMode(P2);
        expect(form.offered).toEqual([33, 'form']);
        expect(form.takesOffered().choosesMode(P1).stop).toEqual([33, 'form']);

        // Another method has only its page to go by, as in a new brew.
        form.types(38).choosesMethod('same machine');
        expect(form.offered).toEqual([42, 'bean']);
      });

      it('without a word on the tick of a Xenia, as typing one leaves that, too', () => {
        const form = new MachineForm(kitchen(XENIA, at(XENIA)));
        form.opens('espresso').answers(EVERYTHING).types(38);
        form.sets({
          ...(form.params as object as XeniaChoice),
          brew_by_weight_active: false,
        });

        expect(form.offered).toEqual([42, 'last']);
        expect(form.takesOffered().params).toEqual({
          ...stoppedAt(XENIA, 42),
          brew_by_weight_active: false,
        });
      });

      it('for that of the page in a repeated brew that was only recorded', () => {
        const recorded = { selectedMode: LISTENING, stopAtWeight: 0 };
        const repeats = brewAt(SANREMO_YOU, recorded);
        const form = sanremo().opens('espresso', { repeats }).choosesMode(P1);

        expect(form.types(38).offered).toEqual([36, 'bean']);
      });
    });

    it('alone can be given up, not one that has followed or stayed', () => {
      const place = { selectedMode: PLACE, slot: 12, stopAtWeight: 40 };
      const form = sanremo(PER_BEAN, [
        ...at(SANREMO_YOU),
        brewAt(SANREMO_YOU, place, { uuid: 'p', at: 400, method: 'a bar' }),
      ]);

      for (const does of [
        () => form.opens('espresso'),
        () => form.choosesMode(P1),
        () => form.choosesMode(PLACE),
        () => form.choosesMode(LISTENING),
      ]) {
        expect(does().offered).toBeUndefined();
      }
    });

    it('stays the own one where nobody knows another', () => {
      const at3 = (page: Record<string, unknown>, brews: Kitchen['brews']) =>
        sanremo(page, brews).opens('espresso').choosesMode(P3);
      for (const [form, typed] of [
        // The last brew ran another program, there was none, or the page says "off".
        [at3({}, [last]), 38],
        [at3({}, []), 38],
        [at3({ stopWeightStart: 'fixed' }, at(SANREMO_YOU)), 38],
        // It is the same as the one that was typed.
        [sanremo().opens('espresso'), 36],
      ] as const) {
        const { entry } = form.types(typed);

        expect(form.offered).toBeUndefined();
        expect(form.takesOffered().entry).toBe(entry);
        expect(form.choosesBean('brazil').stop).toEqual([typed, 'own']);
      }
    });

    it('stays where the app stops nothing with it', () => {
      const form = new MachineForm(kitchen(XENIA, at(XENIA)));
      form.opens('espresso').answers(EVERYTHING).types(38);

      form.sets(withStartScript(form.params as object as XeniaChoice, 0));

      expect(form.entry.stopFrom).toBe('own');
      expect(form.offered).toBeUndefined();
    });

    it('stays that of a stored brew', () => {
      const edits = brewAt(SANREMO_YOU, stoppedAt(SANREMO_YOU, 33));
      const form = sanremo().opens('espresso', { edits }).types(38);
      expect(form.offered).toBeUndefined();

      expect(form.recordsAnew().answers().offered).toBeUndefined();
      expect(form.stop).toEqual([38, 'own']);
    });
  });

  describe('that is switched on again', () => {
    it('is the one that a new brew begins with, and follows as that does', () => {
      const form = sanremo().opens('espresso').types(0);
      expect(form.stop).toEqual([0, 'own']);

      expect(form.stopsAgain().stop).toEqual([36, 'bean']);
      expect(form.choosesBean('brazil').stop).toEqual([42, 'bean']);
    });

    it('is that of the brew that is repeated', () => {
      const repeats = brewAt(SANREMO_YOU, stoppedAt(SANREMO_YOU, 33));
      const form = sanremo().opens('espresso', { repeats }).types(0);

      expect(form.stopsAgain().stop).toEqual([33, 'form']);
    });

    for (const type of [SANREMO_YOU, MOVE2, XENIA] as const) {
      it(`is that of a double espresso where nobody knows one: ${type}`, () => {
        const form = new MachineForm(kitchen(type)).opens('espresso');
        form.answers(EVERYTHING);
        // Nothing is stopped that the app does not start.
        form.sets({
          ...(form.params as object as XeniaChoice),
          ...(type === XENIA && { scriptStartId: 3 }),
          ...(type === SANREMO_YOU && { selectedMode: P1 }),
        });

        expect(form.stopsAgain().stop).toEqual([36, undefined]);
      });
    }

    it('gives way to that of the next bean where nobody has typed it', () => {
      const brews = [
        brewAt(SANREMO_YOU, stoppedAt(SANREMO_YOU, 42), {
          uuid: 'b',
          at: 100,
          bean: 'brazil',
        }),
        brewAt(SANREMO_YOU, stoppedAt(SANREMO_YOU, 0), { uuid: 'k', at: 200 }),
      ];
      const form = sanremo(PER_BEAN, brews).opens('espresso').answers();
      expect(form.stopsAgain().stop).toEqual([36, undefined]);

      expect(form.choosesBean('brazil').stop).toEqual([42, 'bean']);
    });

    it('is none where the app stops nothing', () => {
      const recorded = sanremo().opens('espresso').choosesMode(LISTENING);
      const meticulous = new MachineForm(kitchen(METICULOUS)).opens('espresso');
      const without = new MachineForm(kitchen(XENIA)).opens('v60');

      for (const form of [recorded, meticulous, without]) {
        const { entry } = form;
        expect(form.types(38).entry).toEqual(entry);
      }
    });

    describe('can be given up', () => {
      it('for the one that the page of the machine has, which goes with the bean again', () => {
        const form = sanremo().opens('espresso').types(38);
        expect(form.choosesBean('brazil').offered).toEqual([42, 'bean']);

        form.takesOffered();

        expect(form.params).toEqual(stoppedAt(SANREMO_YOU, 42));
        expect(form.stop).toEqual([42, 'bean']);
        expect(form.choosesBean('kenya').stop).toEqual([36, 'bean']);
      });

      for (const type of [SANREMO_YOU, MOVE2, XENIA] as const) {
        it(`for that of the last brew where nothing was ever set on the page: ${type}`, () => {
          const [there] = at(type);
          const form = new MachineForm(kitchen(type, [there]));
          form.opens('espresso').answers(EVERYTHING);
          expect(form.stop).toEqual([40, 'last']);

          expect(form.types(38).offered).toEqual([40, 'last']);
          expect(form.choosesBean('brazil').offered).toEqual([40, 'last']);
          expect(form.takesOffered().params).toEqual(stoppedAt(type, 40));
        });
      }

      it('for that of the last brew from the same place', () => {
        const place = { selectedMode: PLACE, slot: 12, stopAtWeight: 40 };
        const form = sanremo(PER_BEAN, [
          ...at(SANREMO_YOU),
          brewAt(SANREMO_YOU, place, { uuid: 'p', at: 400, method: 'a bar' }),
        ]);

        form.opens('espresso').types(38);
        expect(form.offered).toEqual([40, 'last']);

        const params =
          form.params as object as MachineParams[typeof SANREMO_YOU];
        expect(form.sets({ ...params, slot: 3 }).offered).toBeUndefined();
        expect(form.sets({ ...params, slot: 12 }).offered).toBeDefined();
      });

      it('for that of the brew that is repeated, whatever bean or program followed', () => {
        const repeats = brewAt(SANREMO_YOU, stoppedAt(SANREMO_YOU, 33));
        const form = sanremo().opens('espresso', { repeats }).types(38);

        expect(form.offered).toEqual([33, 'form']);
        form.choosesBean('brazil').choosesMode(P2);
        expect(form.offered).toEqual([33, 'form']);
        expect(form.takesOffered().choosesMode(P1).stop).toEqual([33, 'form']);

        // Another method has only its page to go by, as in a new brew.
        form.types(38).choosesMethod('same machine');
        expect(form.offered).toEqual([42, 'bean']);
      });

      it('without a word on the tick of a Xenia, as typing one leaves that, too', () => {
        const form = new MachineForm(kitchen(XENIA, at(XENIA)));
        form.opens('espresso').answers(EVERYTHING).types(38);
        form.sets({
          ...(form.params as object as XeniaChoice),
          brew_by_weight_active: false,
        });

        expect(form.offered).toEqual([42, 'last']);
        expect(form.takesOffered().params).toEqual({
          ...stoppedAt(XENIA, 42),
          brew_by_weight_active: false,
        });
      });

      it('for that of the page in a repeated brew that was only recorded', () => {
        const recorded = { selectedMode: LISTENING, stopAtWeight: 0 };
        const repeats = brewAt(SANREMO_YOU, recorded);
        const form = sanremo().opens('espresso', { repeats }).choosesMode(P1);

        expect(form.types(38).offered).toEqual([36, 'bean']);
      });
    });

    it('alone can be given up, not one that has followed or stayed', () => {
      const place = { selectedMode: PLACE, slot: 12, stopAtWeight: 40 };
      const form = sanremo(PER_BEAN, [
        ...at(SANREMO_YOU),
        brewAt(SANREMO_YOU, place, { uuid: 'p', at: 400, method: 'a bar' }),
      ]);

      for (const does of [
        () => form.opens('espresso'),
        () => form.choosesMode(P1),
        () => form.choosesMode(PLACE),
        () => form.choosesMode(LISTENING),
      ]) {
        expect(does().offered).toBeUndefined();
      }
    });

    it('stays the own one where nobody knows another', () => {
      const at3 = (page: Record<string, unknown>, brews: Kitchen['brews']) =>
        sanremo(page, brews).opens('espresso').choosesMode(P3);
      for (const [form, typed] of [
        // The last brew ran another program, there was none, or the page says "off".
        [at3({}, [last]), 38],
        [at3({}, []), 38],
        [at3({ stopWeightStart: 'fixed' }, at(SANREMO_YOU)), 38],
        // It is the same as the one that was typed.
        [sanremo().opens('espresso'), 36],
      ] as const) {
        const { entry } = form.types(typed);

        expect(form.offered).toBeUndefined();
        expect(form.takesOffered().entry).toBe(entry);
        expect(form.choosesBean('brazil').stop).toEqual([typed, 'own']);
      }
    });

    it('stays where the app stops nothing with it', () => {
      const form = new MachineForm(kitchen(XENIA, at(XENIA)));
      form.opens('espresso').answers(EVERYTHING).types(38);

      form.sets(withStartScript(form.params as object as XeniaChoice, 0));

      expect(form.entry.stopFrom).toBe('own');
      expect(form.offered).toBeUndefined();
    });

    it('stays that of a stored brew', () => {
      const edits = brewAt(SANREMO_YOU, stoppedAt(SANREMO_YOU, 33));
      const form = sanremo().opens('espresso', { edits }).types(38);
      expect(form.offered).toBeUndefined();

      expect(form.recordsAnew().answers().offered).toBeUndefined();
      expect(form.stop).toEqual([38, 'own']);
    });
  });

  describe('that is switched on again', () => {
    it('is the one that a new brew begins with, and follows as that does', () => {
      const form = sanremo().opens('espresso').types(0);
      expect(form.stop).toEqual([0, 'own']);

      expect(form.stopsAgain().stop).toEqual([36, 'bean']);
      expect(form.choosesBean('brazil').stop).toEqual([42, 'bean']);
    });

    it('is that of the brew that is repeated', () => {
      const repeats = brewAt(SANREMO_YOU, stoppedAt(SANREMO_YOU, 33));
      const form = sanremo().opens('espresso', { repeats }).types(0);

      expect(form.stopsAgain().stop).toEqual([33, 'form']);
    });

    for (const type of [SANREMO_YOU, MOVE2, XENIA] as const) {
      it(`is that of a double espresso where nobody knows one: ${type}`, () => {
        const form = new MachineForm(kitchen(type)).opens('espresso');
        form.answers(EVERYTHING);
        // Nothing is stopped that the app does not start.
        form.sets({
          ...(form.params as object as XeniaChoice),
          ...(type === XENIA && { scriptStartId: 3 }),
          ...(type === SANREMO_YOU && { selectedMode: P1 }),
        });

        expect(form.stopsAgain().stop).toEqual([36, undefined]);
      });
    }

    it('is no weight of somebody where the app has given it, so the next one comes', () => {
      const form = new MachineForm(kitchen(SANREMO_YOU)).opens('espresso');
      form.answers(EVERYTHING).choosesMode(P1).stopsAgain();

      expect(form.types(38).choosesBean('brazil').stop).toEqual([38, 'own']);
    });

    it('is none where the app stops nothing', () => {
      const form = sanremo().opens('espresso').choosesMode(LISTENING);
      const { entry } = form;

      expect(form.stopsAgain().entry).toBe(entry);
    });
  });

  describe('of a repeated brew', () => {
    const opens = (params: object, customParams = PER_BEAN) =>
      sanremo(customParams).opens('espresso', {
        repeats: brewAt(SANREMO_YOU, params, { uuid: 'repeated' }),
      });

    it('stays, whatever bean, program or method of the machine follows', () => {
      for (const weight of [40, 0]) {
        const form = opens(stoppedAt(SANREMO_YOU, weight));
        expect(form.stop).toEqual([weight, 'form']);

        expect(form.choosesBean('brazil').stop).toEqual([weight, 'form']);
        expect(form.choosesMode(P2).stop).toEqual([weight, 'form']);
        form.choosesMethod('same machine').choosesBean('kenya');
        expect(form.stop).toEqual([weight, 'form']);
      }
    });

    it('stays at a Xenia also without a script for the start', () => {
      const methods = { espresso: { type: XENIA, customParams: PER_BEAN } };
      const form = new MachineForm({ methods, brews: at(XENIA) });
      const params = { ...stoppedAt(XENIA, 38), scriptStartId: 0 };

      form.opens('espresso', { repeats: brewAt(XENIA, params) });
      form.answers(EVERYTHING).choosesBean('brazil');

      expect(form.params).toEqual(params);
      expect(form.entry.stopFrom).toBe('form');
    });

    it('is that of the last brew there where it was made elsewhere', () => {
      const form = sanremo().opens('espresso', {
        repeats: brewAt(NONE, undefined),
      });

      expect(form.stop).toEqual([40, 'form']);
      expect(form.choosesBean('brazil').stop).toEqual([40, 'form']);
    });

    it('begins as in a new brew at another machine that is chosen for it', () => {
      const brews = [brewAt(MOVE2, stoppedAt(MOVE2, 30), { method: 'move' })];
      const form = new MachineForm({
        methods: {
          espresso: { type: SANREMO_YOU },
          move: { type: MOVE2, customParams: PER_BEAN },
        },
        brews,
      });
      const repeats = brewAt(SANREMO_YOU, stoppedAt(SANREMO_YOU, 40));

      form.opens('espresso', { repeats }).choosesMethod('move');

      expect(form.stop).toEqual([30, 'bean']);
      expect(form.choosesBean('brazil').stop).toEqual([0, 'fixed']);
    });

    it('begins with a program that is chosen for a brew that was only recorded', () => {
      const recorded = { selectedMode: LISTENING, stopAtWeight: 0 };

      expect(opens(recorded).choosesMode(P1).stop).toEqual([36, 'bean']);
      expect(
        opens(recorded).choosesMethod('same machine').choosesMode(P1).stop,
      ).toEqual([36, 'bean']);
    });
  });

  it('of a stored brew follows nothing', () => {
    const edits = brewAt(SANREMO_YOU, stoppedAt(SANREMO_YOU, 38));
    const form = sanremo().opens('espresso', { edits });

    form.choosesBean('brazil').choosesMode(P2);
    expect(form.stop).toEqual([38, 'form']);
    form.choosesMode(LISTENING).choosesMode(P1);
    expect(form.stop[0]).toBe(0);
  });
});

describe('a choice in the sheet of a machine', () => {
  it('takes the place of the one before, and leaves the weight and its source', () => {
    const form = new MachineForm(
      kitchen(XENIA, [brewAt(XENIA, CHOSEN[XENIA](36))]),
    );
    form.opens('espresso').answers(EVERYTHING);
    const params = form.params as object as XeniaChoice;

    form.sets(withStartScript(params, 0));
    expect(form.params).toEqual({
      ...CHOSEN[XENIA](36),
      scriptStartId: 0,
      scriptAtFirstDripId: 0,
      scriptAtWeightReachedId: 0,
    });
    expect(form.entry.stopFrom).toBe('last');
    // Without a script for the start the app stops nothing, but it keeps the weight.
    expect(form.stop[0]).toBeUndefined();

    form.sets(withStartScript(params, 40));
    expect(form.stop).toEqual([36, 'last']);
  });

  it('is all there is at a machine without a weight', () => {
    const form = new MachineForm(kitchen(METICULOUS)).opens('espresso');

    form.sets({ chosenProfileId: 'profile 40' }).choosesBean('brazil');

    expect(form.params).toEqual({ chosenProfileId: 'profile 40' });
    expect(form.entry.stopFrom).toBeUndefined();
  });
});

describe('the first answer of a machine', () => {
  const METHODS = {
    lever: { type: SANREMO_YOU, customParams: { stopWeightStart: 'bean' } },
    xenia: { type: XENIA, customParams: { stopWeightStart: 'bean' } },
    meticulous: { type: METICULOUS },
  };
  const BREWS = [
    brewAt(SANREMO_YOU, CHOSEN[SANREMO_YOU](36), { method: 'lever' }),
    brewAt(XENIA, CHOSEN[XENIA](36, 30), { method: 'xenia', at: 20 }),
    brewAt(XENIA, CHOSEN[XENIA](40, 42), {
      method: 'xenia',
      at: 30,
      bean: 'brazil',
    }),
    brewAt(METICULOUS, { chosenProfileId: 'gone' }, { method: 'meticulous' }),
  ];
  const opens = (method: string) =>
    new MachineForm({ methods: METHODS, brews: BREWS }).opens(method);

  it('is nothing that somebody has entered', () => {
    for (const method of Object.keys(METHODS)) {
      const form = opens(method);
      const opened = asOpened(form.entry);
      const answered = new MachineForm({ methods: METHODS, brews: BREWS });
      answered.entry = opened;

      form.answers(EVERYTHING);
      answered.answers(EVERYTHING);

      expect(isBegun(form.entry, answered.entry, { measured: {} }))
        .withContext(method)
        .toBeFalse();
    }
  });

  it('does not stand in the way of the undo of the method that has it', () => {
    const lever = opens('lever');
    const { entry } = lever;

    for (const method of ['xenia', 'meticulous']) {
      const form = opens('lever').choosesMethod(method).answers(EVERYTHING);
      expect(form.entry.machine.type).toBe(METHODS[method as 'xenia'].type);

      expect(form.undoes().entry).toEqual(entry);
    }
  });

  it('stays with the undo of a bean, with the weight of the one that comes back', () => {
    const form = opens('xenia').choosesBean('brazil').answers(EVERYTHING);
    expect(form.params).toEqual(CHOSEN[XENIA](40, 42));

    form.undoes();

    expect(form.params).toEqual(CHOSEN[XENIA](40, 30));
    expect(form.stop).toEqual([30, 'bean']);
  });

  it('brings nothing back that is gone', () => {
    const form = opens('meticulous').choosesBean('brazil').answers(EVERYTHING);

    expect(form.undoes().params).toEqual({ chosenProfileId: '' });
  });

  it('goes into what the undo of any other action needs as well', () => {
    const form = opens('xenia').answers(EVERYTHING).types(38);
    const before = form.entry;
    const anew = opens('xenia');

    const given = { before, after: anew.entry };
    const step = stepWithMachine(given, anew.answers(EVERYTHING).sources());

    expect(step.before).toEqual(before);
    expect(step.after).toEqual(anew.entry);
  });
});
