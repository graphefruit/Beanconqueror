import { GrinderType } from '../../../classes/devices/types';
import { Mill } from '../../../classes/mill/mill';
import { MILL_ACTION } from '../../../enums/mills/millActions';
import { IMill } from '../../../interfaces/mill/iMill';
import { brewFieldListed } from '../../brews/brew-field-summary-rules';
import {
  grinderOffer,
  grinderWizardSteps,
  MODEL_OF_GRINDER,
  neutralNote,
  noteTarget,
  syncNotes,
} from '../grinder-view-rules';
import { modelPreset } from '../mill-models';

const MICRON = { kind: 'micron', step: 1, min: 0, max: 1000 } as const;

function mill(fields: Partial<IMill> = {}): IMill {
  return Object.assign(new Mill(), { has_adjustable_speed: false }, fields);
}

describe('grinder-view-rules', () => {
  it('knows the model of each grinder that can be connected', () => {
    for (const model of Object.values(MODEL_OF_GRINDER)) {
      expect(modelPreset(model)).toBeDefined();
    }
  });

  it('asks for the kind of grinder unless the model tells it', () => {
    expect(grinderWizardSteps(mill({ model: 'bookoo-motto-80' }))).toEqual([
      'connect',
      'done',
    ]);
    for (const model of [undefined, '', 'comandante-c40']) {
      expect(grinderWizardSteps(mill({ model }))).toEqual([
        'type',
        'connect',
        'done',
      ]);
    }
  });

  it('offers the settings of a grinder stored with a mill of any model', () => {
    const connectedMillDevice = {
      type: GrinderType.BOOKOO_MOTTO,
      bluetoothId: 'AA',
      bluetoothName: '',
      label: '',
      stayConnected: true,
    };
    for (const model of [undefined, 'comandante-c40', 'bookoo-motto-80']) {
      for (const standing of ['away', 'searching', 'unreachable'] as const) {
        expect(
          grinderOffer(mill({ model, connectedMillDevice }), standing),
        ).toEqual({
          isTold: true,
          key: MILL_ACTION.RECONNECT_GRINDER,
          menu: [MILL_ACTION.RECONNECT_GRINDER, MILL_ACTION.GRINDER_SETTINGS],
          row: 'device',
        });
      }
    }
  });

  it('offers nothing for an archived mill without a grinder, also where its entry is damaged', () => {
    for (const fields of [
      {},
      { model: 'bookoo-motto-80' },
      { connectedMillDevice: 'AA' } as unknown as Partial<IMill>,
    ]) {
      expect(
        grinderOffer(mill({ ...fields, finished: true }), 'never'),
      ).toEqual({ isTold: false, menu: [] });
    }
  });

  it('leads from a value that takes no part to where it can be made to', () => {
    const { grind, speed, feed } = syncNotes(mill(), {});
    expect([
      noteTarget('grind', grind),
      noteTarget('speed', speed),
      noteTarget('feed', feed),
      noteTarget('grind', 'GRINDER.OFF_IN_TEMPLATE'),
      noteTarget('speed', 'GRINDER.GOES_THERE'),
      noteTarget('grind', 'GRINDER.GRIND_BY_HAND'),
    ]).toEqual(['scale', 'speed', 'feed', 'template', undefined, undefined]);
  });

  it('leads to the template only for a field that can be switched on there', () => {
    for (const [field, key] of [
      ['grind', 'grind_size'],
      ['speed', 'mill_speed'],
      ['feed', 'mill_feed'],
    ] as const) {
      expect(noteTarget(field, 'GRINDER.OFF_IN_TEMPLATE'))
        .withContext(field)
        .toBe(
          brewFieldListed({ manage_parameters: {} }, key)
            ? 'template'
            : undefined,
        );
    }
  });

  it('takes the first reason why a value is not synced', () => {
    const on = { grind_size: true, mill_speed: true, mill_feed: true };
    expect(syncNotes(mill(), {})).toEqual({
      grind: 'GRINDER.SCALE_NOT_MICRON',
      speed: 'GRINDER.OFF_AT_MILL',
      feed: 'GRINDER.OFF_AT_MILL',
    });
    const able = mill({
      grind_scale: MICRON,
      has_adjustable_speed: true,
      has_adjustable_feed: true,
    });
    expect(syncNotes(able, { ...on, mill_speed: undefined })).toEqual({
      grind: 'GRINDER.GRIND_BY_HAND',
      speed: 'GRINDER.OFF_IN_TEMPLATE',
      feed: 'GRINDER.GOES_THERE',
    });
  });

  for (const { speed, feed, key } of [
    { speed: true, feed: true, key: 'BOTH' },
    { speed: true, feed: false, key: 'SPEED' },
    { speed: false, feed: true, key: 'FEED' },
  ]) {
    it(`names what goes to the grinder on N alone: ${key}`, () => {
      const able = mill({
        has_adjustable_speed: speed,
        has_adjustable_feed: feed,
      });
      for (const takesValues of [true, undefined]) {
        expect(neutralNote(able, takesValues)).toEqual({
          key: `GRINDER.ONLY_ON_N_${key}`,
          isWaiting: false,
        });
      }
      expect(neutralNote(able, false)).toEqual({
        key: `GRINDER_SYNC.WAITS_FOR_N_${key}`,
        isWaiting: true,
      });
    });
  }

  it('says nothing of N where neither goes there', () => {
    expect(neutralNote(mill(), true)).toBeUndefined();
    expect(neutralNote(mill(), false)).toBeUndefined();
  });
});
