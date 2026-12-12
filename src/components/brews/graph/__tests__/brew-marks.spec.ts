import { PreparationDeviceType } from '../../../../classes/preparationDevice';
import { SanremoYOUMode } from '../../../../enums/preparationDevice/sanremo/sanremoYOUMode';
import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import {
  brewMarks,
  brewMarksIn,
  brewTargetWeight,
  firstDripReached,
  markExtent,
  marksOnAxis,
  type MarkedBrew,
} from '../brew-marks';

const TEXTS: Record<string, string> = {
  BREW_DATA_COFFEE_BLOOMING_TIME: 'Bloom time',
  BREW_DATA_COFFEE_FIRST_DRIP_TIME: 'First drip time',
  GRAPH_MARK_STOP_AT_WEIGHT: 'Stop at weight {{weight}} g',
  GRAPH_MARK_STOP_SHORT: 'Stop {{weight}} g',
  GRAPH_MARK_BLOOM_SHORT: 'Bloom',
  GRAPH_MARK_PREINFUSION_SHORT: 'Pre-infusion',
};

function t(key: string, params: Record<string, string> = {}): string {
  return (TEXTS[key] ?? key).replace(/{{(\w+)}}/g, (_, name) => params[name]);
}

function brew(values: Partial<MarkedBrew> = {}): MarkedBrew {
  return {
    coffee_blooming_time: 0,
    coffee_blooming_time_milliseconds: 0,
    coffee_first_drip_time: 0,
    coffee_first_drip_time_milliseconds: 0,
    preparationDeviceBrew: undefined,
    ...values,
  };
}

const ESPRESSO = PREPARATION_STYLE_TYPE.ESPRESSO;
const POUR_OVER = PREPARATION_STYLE_TYPE.POUR_OVER;

describe('brew marks', () => {
  it('places blooming and first drip after a timer pause on the axis, the stop weight stays', () => {
    const marks = brewMarks(
      brew({ coffee_blooming_time: 30, coffee_first_drip_time: 8 }),
      ESPRESSO,
      t,
      'en',
      { programTarget: 36 },
    );
    const pauses = [{ start: 10, duration: 5 }];
    expect(marksOnAxis(marks, pauses)).toEqual([
      jasmine.objectContaining({ id: 'bloom', t: 0, t2: 35 }),
      jasmine.objectContaining({ id: 'firstDrip', t: 8 }),
      marks[2],
    ]);
    expect(marksOnAxis(marks, [])).toBe(marks);
  });

  it('marks nothing on a brew without blooming, first drip and stop weight', () => {
    expect(brewMarks(brew(), ESPRESSO, t, 'en')).toEqual([]);
  });

  it('marks the pre-infusion of an espresso as a range from the start', () => {
    expect(
      brewMarks(
        brew({
          coffee_blooming_time: 6,
          coffee_blooming_time_milliseconds: 500,
        }),
        ESPRESSO,
        t,
        'en',
      ),
    ).toEqual([
      {
        id: 'bloom',
        kind: 'range',
        t: 0,
        t2: 6.5,
        label: 'Bloom time',
        short: 'Pre-infusion',
      },
    ]);
  });

  it('marks the blooming of a filter brew as a moment', () => {
    expect(
      brewMarks(brew({ coffee_blooming_time: 40 }), POUR_OVER, t, 'en'),
    ).toEqual([
      {
        id: 'bloom',
        kind: 'vline',
        t: 40,
        label: 'Bloom time',
        short: 'Bloom',
      },
    ]);
  });

  it('marks the first drip, tappable only where it can be changed', () => {
    const dripped = brew({
      coffee_first_drip_time: 7,
      coffee_first_drip_time_milliseconds: 250,
    });

    expect(brewMarks(dripped, ESPRESSO, t, 'en')).toEqual([
      {
        id: 'firstDrip',
        kind: 'vline',
        t: 7.25,
        label: 'First drip time',
        symbol: 'drop',
      },
    ]);
    expect(
      brewMarks(dripped, ESPRESSO, t, 'en', { firstDripTappable: true }),
    ).toEqual([
      {
        id: 'firstDrip',
        kind: 'vline',
        t: 7.25,
        label: 'First drip time',
        symbol: 'drop',
        tappable: true,
      },
    ]);
  });

  it('marks the stop weight as a line on the weight axis, in the language, with one decimal', () => {
    expect(
      brewMarks(brew(), ESPRESSO, t, 'de', {
        machineConnected: false,
        webhookTarget: 36,
      }),
    ).toEqual([
      {
        id: 'target',
        kind: 'hline',
        y: 36,
        axisId: 'weight',
        label: 'Stop at weight 36,0 g',
        short: 'Stop 36,0 g',
      },
    ]);
  });

  it('reads the method and language of the app', () => {
    const translate = {
      instant: (key: string, params?: Record<string, string>) => t(key, params),
      getCurrentLang: (): string | undefined => undefined,
    };
    const marks = brewMarksIn(
      translate,
      {
        ...brew({ coffee_blooming_time: 5 }),
        getPreparation: () => ({ style_type: ESPRESSO }),
      },
      { machineConnected: false, webhookTarget: 36.5 },
    );
    expect(marks.map((m) => m.kind)).toEqual(['range', 'hline']);
    expect(marks[1].label).toBe('Stop at weight 36.5 g');
  });

  it('marks no stop weight a brew kept from a machine its method does not have', () => {
    const translate = {
      instant: (key: string, params?: Record<string, string>) => t(key, params),
      getCurrentLang: () => 'en',
    };
    const kept = brew({
      preparationDeviceBrew: {
        type: PreparationDeviceType.SANREMO_YOU,
        params: { stopAtWeight: 36 },
      },
    });
    const method = (type: PreparationDeviceType) => ({
      ...kept,
      getPreparation: () => ({
        style_type: POUR_OVER,
        connectedPreparationDevice: { type },
      }),
    });

    expect(brewMarksIn(translate, method(PreparationDeviceType.NONE))).toEqual(
      [],
    );
    expect(
      brewMarksIn(translate, method(PreparationDeviceType.SANREMO_YOU)).map(
        (m) => m.y,
      ),
    ).toEqual([36]);
  });

  it('keeps at most one mark of each kind, so a brew has three at most', () => {
    const marks = brewMarks(
      brew({ coffee_blooming_time: 5, coffee_first_drip_time: 8 }),
      ESPRESSO,
      t,
      'en',
      { machineConnected: false, webhookTarget: 36 },
    );
    expect(marks.map((m) => m.id)).toEqual(['bloom', 'firstDrip', 'target']);
  });

  describe('stop weight', () => {
    it('is the stop weight of a Sanremo YOU or Move 2', () => {
      for (const type of [
        PreparationDeviceType.SANREMO_YOU,
        PreparationDeviceType.MOVE2,
      ]) {
        expect(brewTargetWeight({ type, params: { stopAtWeight: 36 } })).toBe(
          36,
        );
      }
    });

    it('is the weight of the Xenia script at weight', () => {
      expect(
        brewTargetWeight({
          type: PreparationDeviceType.XENIA,
          params: { scriptStartId: 2, scriptAtWeightReachedNumber: 40 },
        }),
      ).toBe(40);
    });

    it('is none where the Xenia starts a script of its own at weight, as that need not stop', () => {
      expect(
        brewTargetWeight({
          type: PreparationDeviceType.XENIA,
          params: {
            scriptStartId: 2,
            scriptAtWeightReachedId: 5,
            scriptAtWeightReachedNumber: 40,
          },
        }),
      ).toBeUndefined();
    });

    it('is none where the machine stops nothing at that weight', () => {
      expect(
        brewTargetWeight({
          type: PreparationDeviceType.SANREMO_YOU,
          params: { stopAtWeight: 36, selectedMode: SanremoYOUMode.LISTENING },
        }),
      ).toBeUndefined();
      expect(
        brewTargetWeight({
          type: PreparationDeviceType.SANREMO_YOU,
          params: {
            stopAtWeight: 36,
            selectedMode: SanremoYOUMode.LISTENING_AND_CONTROLLING,
          },
        }),
      ).toBe(36);
      expect(
        brewTargetWeight({
          type: PreparationDeviceType.XENIA,
          params: { scriptStartId: 0, scriptAtWeightReachedNumber: 40 },
        }),
      ).toBeUndefined();
    });

    const sanremo = {
      type: PreparationDeviceType.SANREMO_YOU,
      params: { stopAtWeight: 36 },
    };

    it('is the weight of the running barista program before the one the machine kept', () => {
      expect(brewTargetWeight(sanremo, { programTarget: 38 })).toBe(38);
      expect(brewTargetWeight(sanremo, { programTarget: 0 })).toBeUndefined();
    });

    it('is none of the machine while it is not connected and stops nothing', () => {
      expect(
        brewTargetWeight(sanremo, { machineConnected: false }),
      ).toBeUndefined();
      expect(
        brewTargetWeight(sanremo, {
          machineConnected: false,
          webhookTarget: 40,
        }),
      ).toBe(40);
      expect(brewTargetWeight(sanremo, { machineConnected: true })).toBe(36);
    });

    it('ignores the webhook while a machine the app controls is connected', () => {
      const connected = { machineConnected: true, webhookTarget: 30 };
      expect(brewTargetWeight(sanremo, connected)).toBe(36);
      expect(
        brewTargetWeight(sanremo, { ...connected, programTarget: 38 }),
      ).toBe(38);
      expect(
        brewTargetWeight(sanremo, { ...connected, programTarget: 0 }),
      ).toBeUndefined();
      expect(
        brewTargetWeight(
          {
            type: PreparationDeviceType.XENIA,
            params: {
              scriptStartId: 2,
              scriptAtWeightReachedId: 5,
              scriptAtWeightReachedNumber: 40,
            },
          },
          connected,
        ),
      ).toBeUndefined();
    });

    it('is the webhook weight without a connected machine, none where the webhook takes no part', () => {
      expect(
        brewTargetWeight(undefined, {
          machineConnected: false,
          webhookTarget: 40,
        }),
      ).toBe(40);
      expect(
        brewTargetWeight(sanremo, {
          machineConnected: false,
          programTarget: 38,
          webhookTarget: 0,
        }),
      ).toBeUndefined();
    });

    it('is only the machine stop on a saved brew, as the webhook weight is not kept', () => {
      expect(brewTargetWeight(sanremo, { webhookTarget: 30 })).toBe(36);
      expect(
        brewTargetWeight(undefined, { webhookTarget: 40 }),
      ).toBeUndefined();
    });

    it('is none without a machine weight or with zero', () => {
      expect(brewTargetWeight(undefined)).toBeUndefined();
      expect(
        brewTargetWeight({ type: PreparationDeviceType.NONE, params: {} }),
      ).toBeUndefined();
      expect(
        brewTargetWeight({
          type: PreparationDeviceType.SANREMO_YOU,
          params: { stopAtWeight: 0 },
        }),
      ).toBeUndefined();
      expect(
        brewTargetWeight({
          type: PreparationDeviceType.METICULOUS,
          params: undefined,
        }),
      ).toBeUndefined();
    });
  });

  it('gives the extent of the lines on an axis, so the axis reaches them', () => {
    const marks = brewMarks(
      brew({ coffee_first_drip_time: 8 }),
      ESPRESSO,
      t,
      'en',
      { machineConnected: false, webhookTarget: 36 },
    );
    expect(markExtent(marks, 'weight')).toEqual({ min: 36, max: 36 });
    expect(markExtent(marks, 'pressure')).toBeNull();
    expect(markExtent([], 'weight')).toBeNull();
  });
});

describe('first drip', () => {
  describe('reached', () => {
    const due = {
      style: ESPRESSO,
      weight: 0.5,
      threshold: 0.5,
      firstDripSec: 0,
      fieldShown: () => true,
      baristamode: false,
    };

    it('once an espresso weighs the threshold and has no first drip yet', () => {
      expect(firstDripReached(due)).toBeTrue();
      expect(firstDripReached({ ...due, weight: 0.4 })).toBeFalse();
    });

    it('never again once there is a first drip, so a detected one stays', () => {
      expect(firstDripReached({ ...due, firstDripSec: 4 })).toBeFalse();
    });

    it('not for a filter brew, a hidden field or in barista mode', () => {
      expect(firstDripReached({ ...due, style: POUR_OVER })).toBeFalse();
      expect(firstDripReached({ ...due, fieldShown: () => false })).toBeFalse();
      expect(firstDripReached({ ...due, baristamode: true })).toBeFalse();
    });
  });
});
