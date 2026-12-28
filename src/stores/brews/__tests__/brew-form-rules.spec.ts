import { Brew } from '../../../classes/brew/brew';
import { PreparationDeviceType } from '../../../classes/preparationDevice';
import {
  brewFormChanged,
  brewFormState,
  machineForMethod,
  recordedOnXenia,
} from '../brew-form-rules';

const IDLE = { timerRunning: false, enteredWhileLoading: false };
const TIMER = { timerRunning: true, enteredWhileLoading: false };

describe('brew form rules', () => {
  const loaded = () => {
    const brew = new Brew();
    brew.grind_weight = 18;
    return brew;
  };

  it('counts nothing as input before the form has loaded', () => {
    const brew = loaded();
    brew.grind_weight = 17;

    expect(brewFormChanged(undefined, brewFormState(brew), IDLE)).toBeFalse();
  });

  it('counts the values the form filled in itself as no input', () => {
    const brew = loaded();
    const start = brewFormState(brew);

    expect(brewFormChanged(start, brewFormState(brew), IDLE)).toBeFalse();
  });

  it('counts a changed value as input', () => {
    const brew = loaded();
    const start = brewFormState(brew);
    brew.grind_weight = 17;

    expect(brewFormChanged(start, brewFormState(brew), IDLE)).toBeTrue();
  });

  it('ignores coordinates that arrive after loading', () => {
    const brew = loaded();
    const start = brewFormState(brew);
    brew.coordinates = { ...brew.coordinates, latitude: 52.5 };

    expect(brewFormChanged(start, brewFormState(brew), IDLE)).toBeFalse();
  });

  it('counts a running timer as input, also before the form has loaded', () => {
    const brew = loaded();
    const start = brewFormState(brew);

    expect(brewFormChanged(start, brewFormState(brew), TIMER)).toBeTrue();
    expect(brewFormChanged(undefined, brewFormState(brew), TIMER)).toBeTrue();
  });

  it('counts input made before the form had loaded', () => {
    const brew = loaded();
    const start = brewFormState(brew);

    expect(
      brewFormChanged(start, brewFormState(brew), {
        timerRunning: false,
        enteredWhileLoading: true,
      }),
    ).toBeTrue();
  });

  it('counts new points of the flow profile as input', () => {
    const brew = loaded();
    const flow = { weight: [], pressureFlow: [], temperatureFlow: [] };
    const start = brewFormState(brew, flow);

    flow.pressureFlow.push({ value: 9 });

    expect(brewFormChanged(start, brewFormState(brew, flow), IDLE)).toBeTrue();
  });

  it('counts a flow profile that was there on loading as no input', () => {
    const brew = loaded();
    const flow = { weight: [{ value: 1 }], temperatureFlow: [{ value: 93 }] };

    expect(
      brewFormChanged(
        brewFormState(brew, flow),
        brewFormState(brew, flow),
        IDLE,
      ),
    ).toBeFalse();
  });
});

describe('machine data of a brew form', () => {
  const sanremo = {
    type: PreparationDeviceType.SANREMO_YOU,
    params: { stopAtWeight: 36 },
  };
  const meticulous = {
    type: PreparationDeviceType.METICULOUS,
    params: { chosenProfileId: 'p1' },
  };

  it('keeps the data of the machine the method has', () => {
    expect(
      machineForMethod(sanremo, undefined, PreparationDeviceType.SANREMO_YOU),
    ).toEqual({ data: sanremo, aside: undefined });
  });

  it('sets the data aside for a method without that machine', () => {
    const { data, aside } = machineForMethod(
      sanremo,
      undefined,
      PreparationDeviceType.NONE,
    );

    expect(data.type).toBe(PreparationDeviceType.NONE);
    expect(data.params).toBeUndefined();
    expect(aside).toBe(sanremo);
  });

  it('gives a fresh object to another machine, so the set aside data stays', () => {
    const { data, aside } = machineForMethod(
      sanremo,
      undefined,
      PreparationDeviceType.METICULOUS,
    );

    expect(data).not.toBe(sanremo);
    expect(data.type).toBe(PreparationDeviceType.NONE);
    expect(aside).toBe(sanremo);
  });

  it('brings the set aside data back with its machine', () => {
    const none = machineForMethod(sanremo, undefined, undefined).data;

    expect(
      machineForMethod(none, sanremo, PreparationDeviceType.SANREMO_YOU),
    ).toEqual({ data: sanremo, aside: undefined });
  });

  it('swaps the data of two machines', () => {
    expect(
      machineForMethod(meticulous, sanremo, PreparationDeviceType.SANREMO_YOU),
    ).toEqual({ data: sanremo, aside: meticulous });
  });

  it('keeps what is set aside when the form holds no machine data', () => {
    const { data, aside } = machineForMethod(
      undefined,
      sanremo,
      PreparationDeviceType.NONE,
    );

    expect(data.type).toBe(PreparationDeviceType.NONE);
    expect(aside).toBe(sanremo);
  });

  it('leaves of a machine before only what was chosen for the Xenia on which a brew is recorded anew', () => {
    const params = {
      selectedMode: 'LISTENING',
      stopAtWeight: 40,
      residualLagTime: 0.9,
      scriptStartId: 3,
      scriptAtWeightReachedNumber: 36,
      brew_by_weight_active: true,
    };
    expect(
      recordedOnXenia({ type: PreparationDeviceType.SANREMO_YOU, params }),
    ).toEqual({
      type: PreparationDeviceType.XENIA,
      params: {
        scriptStartId: 3,
        scriptAtFirstDripId: 0,
        scriptAtWeightReachedId: 0,
        scriptAtWeightReachedNumber: 36,
        residualLagTime: 0,
        brew_by_weight_active: true,
      },
    });
  });
});
