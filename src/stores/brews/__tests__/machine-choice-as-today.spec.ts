import type { MachineParams } from '../../../app/brew/machines/machine-face';
import { PreparationDeviceType } from '../../../enums/preparationDevice/preparationDeviceType';
import { SanremoYOUMode } from '../../../enums/preparationDevice/sanremo/sanremoYOUMode';
import { jsonCopy } from '../../core/read-only';
import { storedBrew } from '../../preparations/__tests__/preparation-fixtures';
import { Kitchen, MachineForm, Opening } from './machine-form';
import { TodaysMachineForm } from './todays-machine-form';

const { SANREMO_YOU, METICULOUS, XENIA, MOVE2, GAGGIUINO, GAGGIMATE, NONE } =
  PreparationDeviceType;
const {
  LISTENING,
  PROFILE_P1_CONTROLLING: P1,
  PROFILE_P2_CONTROLLING: P2,
  SLOT_CONTROLLING: PLACE,
} = SanremoYOUMode;

type Kind = keyof MachineParams;

/** What was chosen for three brews at each machine, the last of them for a method of its own. */
const CHOSEN: Readonly<Record<Kind, readonly object[]>> = {
  [SANREMO_YOU]: [
    { selectedMode: P1, stopAtWeight: 36 },
    { selectedMode: P2, stopAtWeight: 42 },
    { selectedMode: LISTENING, stopAtWeight: 0 },
  ],
  [METICULOUS]: [
    { chosenProfileId: 'classic', shotId: 'a1', shotTimestamp: 100 },
    { chosenProfileId: '' },
    { chosenProfileId: 'gone' },
  ],
  [XENIA]: [
    {
      scriptStartId: 3,
      scriptAtFirstDripId: 7,
      scriptAtWeightReachedId: 0,
      scriptAtWeightReachedNumber: 36,
      brew_by_weight_active: true,
    },
    {
      scriptStartId: 1,
      scriptAtFirstDripId: 0,
      scriptAtWeightReachedId: 3,
      scriptAtWeightReachedNumber: 42,
    },
    { scriptStartId: 0, scriptAtWeightReachedNumber: 40 },
  ],
  [MOVE2]: [
    { stopAtWeight: 36, remotePreinfusionEnable: true },
    { stopAtWeight: 42 },
    { stopAtWeight: 0 },
  ],
  [GAGGIUINO]: [{ shotId: 1 }, { shotId: 2 }, { shotId: 3 }],
  [GAGGIMATE]: [{ shotId: 1 }, { shotId: 2 }, { shotId: 3 }],
};
const NAMES = new Map<string | number, string>([
  ['classic', 'Classic'],
  [3, 'Bloom'],
]);

const PAGES: readonly Readonly<Record<string, unknown>>[] = [
  {},
  { stopWeightStart: 'bean', brewStopAtWeightP2: 45, brewStopAtWeight: 33 },
  {
    stopWeightStart: 'fixed',
    brewStopAtWeightP1: 34,
    brewStopAtWeight: 34,
    brewByWeightActive: true,
  },
  { stopWeightStart: 'last', brewStopAtWeightP1: 0, brewStopAtWeight: 0 },
];

function brewsAt(type: Kind): Record<string, unknown>[] {
  return CHOSEN[type].map((params, i) =>
    storedBrew(`${type} ${i}`, 100 + i, {
      bean: ['kenya', 'brazil', 'kenya'][i],
      method_of_preparation: ['espresso', 'espresso', 'other'][i],
      preparationDeviceBrew: { type, params },
    }),
  );
}

/** A brew at another machine, or at none, that is newer than all of them. */
const ELSEWHERE = [NONE, SANREMO_YOU, MOVE2].map((type, i) =>
  storedBrew(`elsewhere ${i}`, 200, {
    method_of_preparation: 'elsewhere',
    preparationDeviceBrew: { type, params: CHOSEN[type as Kind]?.[0] },
  }),
);

/**
 * The form of today and the new rules, side by side. Where the new ones differ on purpose,
 * `machine-choice-rules.spec.ts` says so. This goes with the form of today.
 */
describe('the choice at the machine in the form of today and by the new rules', () => {
  /** What both have of the machine now, as a brew stores it. */
  function sideBySide(today: TodaysMachineForm, form: MachineForm) {
    const { type, params } = today.brew.preparationDeviceBrew;
    const { machine } = form.entry;
    return {
      today: jsonCopy({ type, params }),
      now: jsonCopy({
        type: machine?.type ?? NONE,
        params: machine?.params as unknown,
      }),
    };
  }

  async function open(kitchen: Kitchen, opening: Opening, isThere: boolean) {
    const today = new TodaysMachineForm(kitchen, isThere, NAMES);
    await today.opens('espresso', opening);
    const form = new MachineForm(kitchen).opens('espresso', opening);
    return {
      today,
      form: isThere ? form.answers(NAMES) : form.staysAway(),
    };
  }

  for (const type of Object.keys(CHOSEN) as Kind[]) {
    for (const isThere of [true, false]) {
      it(`begins with the same: ${type}, ${isThere ? 'which answers' : 'which is away'}`, async () => {
        const brews = [...brewsAt(type), ...ELSEWHERE];
        const openings: Opening[] = [
          {},
          ...brews.flatMap((brew) => [{ from: brew }, { repeats: brew }]),
          // A profile that is gone was taken out of a stored brew, too.
          ...brewsAt(type)
            .slice(0, type === METICULOUS ? 1 : 3)
            .map((brew) => ({ edits: brew })),
        ];
        for (const customParams of PAGES) {
          const methods = { espresso: { type, customParams } };
          for (const opening of openings) {
            for (const kitchen of [{ methods }, { methods, brews }]) {
              const both = await open(kitchen, opening, isThere);

              const { today, now } = sideBySide(both.today, both.form);
              expect(now)
                .withContext(JSON.stringify({ customParams, opening }))
                .toEqual(today);
            }
          }
        }
      });
    }
  }

  for (const type of [SANREMO_YOU, XENIA, MOVE2] as const) {
    it(`stops at the same weight with another bean and once one was typed: ${type}`, async () => {
      const brews = brewsAt(type);
      const [first] = brews;
      const weight =
        type === XENIA ? 'scriptAtWeightReachedNumber' : 'stopAtWeight';
      for (const customParams of PAGES) {
        for (const opening of [
          { from: first },
          { repeats: first },
          { edits: first },
        ]) {
          const methods = { espresso: { type, customParams } };
          const { today, form } = await open({ methods, brews }, opening, true);
          const compare = (what: string) => {
            const both = sideBySide(today, form);
            expect(both.now)
              .withContext(JSON.stringify({ what, customParams, opening }))
              .toEqual(both.today);
          };

          for (const bean of ['brazil', 'java', '', 'kenya']) {
            today.choosesBean(bean);
            form.choosesBean(bean);
            compare(`with ${bean}`);
          }
          today.sets({ [weight]: 38 });
          form.types(38);
          compare('typed');
          today.choosesBean('brazil');
          form.choosesBean('brazil');
          compare('typed, with another bean');
        }
      }
    });
  }

  it('has what was chosen at each machine back with its method', async () => {
    const types = Object.keys(CHOSEN) as Kind[];
    const brews = types.flatMap(brewsAt);
    const methods = {
      v60: undefined,
      espresso: { type: SANREMO_YOU },
      ...Object.fromEntries(types.map((type) => [type, { type }])),
    };
    const { today, form } = await open(
      { methods, brews },
      { from: brews[0] },
      true,
    );
    await today.choosesMode(P2);
    form.choosesMode(P2);

    // Every other machine between two times at the first one, and none.
    for (const other of ['v60', ...types]) {
      for (const method of [other, 'espresso', other, 'v60', 'espresso']) {
        await today.choosesMethod(method);
        form.choosesMethod(method).answers(NAMES);

        const both = sideBySide(today, form);
        expect(both.now)
          .withContext(`${method}, with ${other}`)
          .toEqual(both.today);
      }
    }
  });

  it('stops a Sanremo YOU at the same weight with each program', async () => {
    const brews = brewsAt(SANREMO_YOU);
    const [first] = brews;
    for (const customParams of PAGES) {
      for (const opening of [{ from: first }, { edits: first }]) {
        const methods = { espresso: { type: SANREMO_YOU, customParams } };
        const { today, form } = await open({ methods, brews }, opening, true);
        for (const mode of [P2, LISTENING, P2, P1, PLACE, P1, LISTENING, P1]) {
          await today.choosesMode(mode);
          form.choosesMode(mode);
          if (mode === PLACE) {
            // Asked for with the first place that is chosen.
            const { machine } = form.entry;
            form.sets({
              ...(machine.params as MachineParams[typeof SANREMO_YOU]),
              slot: 12,
            });
          }

          const both = sideBySide(today, form);
          expect(both.now)
            .withContext(JSON.stringify({ mode, customParams, opening }))
            .toEqual(both.today);
        }
      }
    }
  });
});
