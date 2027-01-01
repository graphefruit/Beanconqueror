import { PreparationDeviceType } from '../../../../enums/preparationDevice/preparationDeviceType';
import type { MachineFace, MachineFacts } from '../../machines/machine-face';
import { machineSheetView } from '../machine-sheet-view';
import type { ShownMachine } from '../shown-machine';

const WORDS = { t: (key: string) => key, language: 'en' };
const PARAMS = { program: 'P1' };

const FACE: Partial<MachineFace<unknown>> = {
  parts: (params, { phase }) => [
    { name: 'Program', value: `${(params as typeof PARAMS).program} ${phase}` },
  ],
  sheet: () => Promise.reject(new Error('A rule loads no sheet')),
};
const AWAY = { state: 'unreachable', warn: true };

function viewOf(
  changes: Partial<Omit<ShownMachine, 'facts'>> = {},
  facts: Partial<MachineFacts> = {},
) {
  const at: MachineFacts = {
    method: 'lever',
    connected: true,
    phase: 'before',
    isGone: false,
    isWeighed: true,
    hasFirstDrip: true,
    ...facts,
  };
  return machineSheetView(
    {
      chosen: { type: PreparationDeviceType.SANREMO_YOU, params: PARAMS },
      name: 'Sanremo YOU',
      face: FACE,
      stands: { state: 'on', warn: false },
      methodName: 'Lever',
      isAsStored: false,
      ...changes,
      facts: at,
    },
    WORDS,
  );
}

describe('the sheet of a machine', () => {
  it('is what can be chosen there before the shot, also while the machine is looked for', () => {
    const view = viewOf();
    expect(view?.title).toBe('Sanremo YOU');
    expect(view?.choice?.params).toBe(PARAMS);
    expect(view?.choice?.at.method).toBe('lever');
    expect(view?.parts).toEqual([]);
    expect(view?.away).toBeUndefined();

    const searched = viewOf(
      { stands: { state: 'searching …', warn: false } },
      { connected: undefined },
    );
    expect(searched?.choice).toBeDefined();
  });

  for (const phase of ['waiting', 'running', 'done'] as const) {
    it(`only says what is chosen once the brew is "${phase}"`, () => {
      const view = viewOf({}, { phase });

      expect(view?.choice).toBeUndefined();
      expect(view?.parts).toEqual([{ name: 'Program', value: `P1 ${phase}` }]);
    });
  }

  it('says what to look at while the machine cannot be reached, and what is chosen', () => {
    expect(viewOf({ stands: AWAY }, { connected: false })).toEqual({
      title: 'Sanremo YOU',
      away: [{ strong: 'BREW_MACHINE.AWAY.' }, ' BREW_MACHINE.AWAY_CHECK'],
      parts: [{ name: 'Program', value: 'P1 before' }],
    });
  });

  it('has the words of the machine for that where it is reached in another way', () => {
    const face = { ...FACE, awayCheck: 'IS_BLUETOOTH_ON' };

    expect(viewOf({ stands: AWAY, face })?.away).toEqual([
      { strong: 'BREW_MACHINE.AWAY.' },
      ' IS_BLUETOOTH_ON',
    ]);
  });

  it('says in the shot that it is stopped by hand, and nothing once nobody needs the machine', () => {
    for (const phase of ['waiting', 'running'] as const) {
      expect(viewOf({ stands: AWAY }, { phase })?.away).toEqual([
        { strong: 'BREW_MACHINE.AWAY.' },
        ' BREW_MACHINE.BY_HAND',
      ]);
    }
    expect(viewOf({ stands: AWAY }, { phase: 'done' })?.away).toBeUndefined();
  });

  it('lets the choice of a stored brew be put right, until that is recorded anew', () => {
    const stored = { stands: undefined, isAsStored: true };
    expect(viewOf(stored, { phase: 'done' })?.choice).toBeDefined();

    const anew = { ...stored, isAsStored: false };
    expect(viewOf(anew, { phase: 'done' })?.choice).toBeUndefined();
  });

  it('lets the weight of a stored brew be put right without a scale, on which nothing depends any more', () => {
    const facts = { phase: 'done', isWeighed: false } as const;

    expect(
      viewOf({ isAsStored: true }, facts)?.choice?.at.isWeighed,
    ).toBeTrue();
    expect(viewOf({}, { isWeighed: false })?.choice?.at.isWeighed).toBeFalse();
  });

  it('is none where there is nothing to choose and nothing to say', () => {
    expect(viewOf({ name: '', face: undefined })).toBeUndefined();
    expect(viewOf({ chosen: undefined })).toBeUndefined();
    expect(viewOf({ face: {} })).toBeUndefined();
    expect(viewOf({ face: {}, stands: AWAY })?.away).toBeDefined();
  });
});
