import { PreparationDeviceType } from '../../../../enums/preparationDevice/preparationDeviceType';
import type { MachineFace, MachineFacts } from '../../machines/machine-face';
import { machineView } from '../machine-view';
import type { ShownMachine } from '../shown-machine';

const WORDS = {
  t: (key: string, params: Record<string, unknown> = {}) =>
    [key, ...(Object.values(params) as string[])].join(' '),
  language: 'en',
};

interface Choice {
  readonly program: string;
  readonly grams: string;
}
const programOf = (params: unknown) => (params as Choice).program;

/** A machine as each of them has a face of its own. */
const FACE: Partial<MachineFace<unknown>> = {
  line: (params) => ({
    title: `Control · ${programOf(params)}`,
    below: ['Stops at ', { number: (params as Choice).grams, unit: 'g' }],
  }),
  program: programOf,
  startWord: (params) => ({
    key: 'START',
    spokenKey: 'START_SPOKEN',
    params: { program: programOf(params) },
  }),
};

function atMachine(
  changes: Partial<Omit<ShownMachine, 'facts'>> = {},
  facts: Partial<MachineFacts> = {},
): ShownMachine {
  return {
    chosen: {
      type: PreparationDeviceType.SANREMO_YOU,
      params: { program: 'P1', grams: '36' },
    },
    name: 'Sanremo YOU',
    face: FACE,
    stands: { state: 'on', warn: false },
    methodName: 'Lever',
    isAsStored: false,
    ...changes,
    facts: {
      method: 'lever',
      connected: true,
      phase: 'before',
      isGone: false,
      isWeighed: true,
      hasFirstDrip: true,
      ...facts,
    },
  };
}
const AWAY = { stands: { state: 'unreachable', warn: true } };

const viewOf = (...at: Parameters<typeof atMachine>) =>
  machineView(atMachine(...at), WORDS);

describe('what the machine of a brew shows in the form', () => {
  it('is nothing for a brew without one, and for one that this app does not know', () => {
    const none = { name: '', face: undefined, stands: undefined };

    expect(viewOf({ ...none, chosen: undefined })).toEqual({});
    expect(viewOf(none)).toEqual({});
  });

  it('is what is chosen, what that does and how the machine stands', () => {
    const { line } = viewOf();

    expect(line).toEqual({
      title: 'Control · P1',
      below: ['Stops at ', { number: '36', unit: 'g' }],
      state: 'on',
      warn: false,
      said: 'Control, P1, Stops at 36 g, BREW_DEVICE.NAME_AND_STATE Sanremo YOU on',
    });
  });

  it('is its program in the title of the live view, and on "Start"', () => {
    const { title, startLabel } = viewOf();

    expect(title).toBe('Lever · P1');
    expect(startLabel?.params).toEqual({ program: 'P1' });
  });

  it('is its name while it is looked for and nothing is chosen there yet', () => {
    const { line, ...others } = viewOf(
      { chosen: undefined, stands: { state: 'searching …', warn: false } },
      { connected: undefined },
    );

    expect(line).toEqual({
      title: 'Sanremo YOU',
      below: '',
      state: 'searching …',
      warn: false,
      said: 'Sanremo YOU, searching …',
    });
    expect(others).toEqual({});
  });

  it('is what is chosen also while it is looked for, but starts nothing yet', () => {
    const { line, title, startLabel } = viewOf(
      { stands: { state: 'searching …', warn: false } },
      { connected: undefined },
    );

    expect(line?.title).toBe('Control · P1');
    expect(title).toBe('Lever · P1');
    expect(startLabel).toBeUndefined();
  });

  it('is what to do without it while it cannot be reached', () => {
    expect(viewOf(AWAY, { connected: false })).toEqual({
      line: {
        title: 'Sanremo YOU',
        below: 'BREW_MACHINE.BY_HAND',
        state: 'unreachable',
        warn: true,
        said: 'Sanremo YOU, BREW_MACHINE.BY_HAND, unreachable',
      },
    });
  });

  it('is what the shot was made with once that is over, also where it is gone by then', () => {
    const { line } = viewOf(AWAY, { connected: false, phase: 'done' });

    expect(line?.title).toBe('Control · P1');
    expect(line?.state).toBe('unreachable');
    // Nothing depends on it any more.
    expect(line?.warn).toBeFalse();
  });

  it('says nothing of how the machine stands in a stored brew, for which nobody looks for it', () => {
    const { line } = viewOf(
      { stands: undefined },
      { connected: undefined, phase: 'done' },
    );

    expect(line?.state).toBe('');
    expect(line?.warn).toBeFalse();
    expect(line?.said).toBe('Control, P1, Stops at 36 g');
  });

  it('is its name for a machine whose choice has no words', () => {
    const { line } = viewOf({ face: {} });

    expect(line?.title).toBe('Sanremo YOU');
    expect(line?.said).toBe('Sanremo YOU, on');
  });
});
