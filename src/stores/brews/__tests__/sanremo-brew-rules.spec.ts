import { SanremoYOUMode } from '../../../enums/preparationDevice/sanremo/sanremoYOUMode';
import { SanremoSlotRecord } from '../../sanremo/slot-journal-rules';
import {
  sanremoControls,
  sanremoMachineValues,
  sanremoModeFor,
  sanremoPlaceDetailKey,
  sanremoPlaceGroups,
  sanremoPlaceName,
  sanremoPlaceNames,
  sanremoProgramKey,
  sanremoProgramOptions,
  sanremoProgramTarget,
  sanremoShotKey,
  sanremoStartLabel,
  sanremoWeightStopArmed,
} from '../sanremo-brew-rules';

/** A record of the slot journal: slot 0–15 is place 1–16. */
function record(
  slot: number,
  state: SanremoSlotRecord['state'],
  name: string,
): [number, SanremoSlotRecord] {
  return [
    slot,
    {
      config: { uuid: `r${slot}`, unix_timestamp: 1 },
      kind: 'slot',
      machine: 'you',
      slot,
      state,
      profile: 'own',
      name,
      data: 'packed',
      at: 1,
    },
  ];
}

const BUILTIN = [
  'Blooming',
  'Damian LRv3',
  'Gentle',
  '80s Espresso',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
];

describe('sanremoControls', () => {
  it('is false while the app only records', () => {
    expect(sanremoControls(SanremoYOUMode.LISTENING)).toBeFalse();
    expect(sanremoControls(undefined)).toBeFalse();
  });

  it('is true for the programs and a place', () => {
    for (const mode of [
      SanremoYOUMode.PROFILE_P1_CONTROLLING,
      SanremoYOUMode.MANUAL_CONTROLLING,
      SanremoYOUMode.SLOT_CONTROLLING,
    ]) {
      expect(sanremoControls(mode)).withContext(mode).toBeTrue();
    }
  });
});

describe('sanremoModeFor', () => {
  it('records with "record only"', () => {
    expect(sanremoModeFor(false, SanremoYOUMode.PROFILE_P2_CONTROLLING)).toBe(
      SanremoYOUMode.LISTENING,
    );
  });

  it('controls with the program chosen before, else P1', () => {
    expect(sanremoModeFor(true, SanremoYOUMode.PROFILE_P2_CONTROLLING)).toBe(
      SanremoYOUMode.PROFILE_P2_CONTROLLING,
    );
    expect(sanremoModeFor(true, SanremoYOUMode.LISTENING)).toBe(
      SanremoYOUMode.PROFILE_P1_CONTROLLING,
    );
    expect(sanremoModeFor(true, undefined)).toBe(
      SanremoYOUMode.PROFILE_P1_CONTROLLING,
    );
  });
});

describe('sanremoProgramOptions', () => {
  it('offers the keys and manual on the standard firmware', () => {
    expect(sanremoProgramOptions(false).map((option) => option.value)).toEqual([
      SanremoYOUMode.PROFILE_P1_CONTROLLING,
      SanremoYOUMode.PROFILE_P2_CONTROLLING,
      SanremoYOUMode.PROFILE_P3_CONTROLLING,
      SanremoYOUMode.MANUAL_CONTROLLING,
    ]);
  });

  it('adds the place once the custom firmware is known', () => {
    const options = sanremoProgramOptions(true);
    expect(options.at(-1)).toEqual({
      value: SanremoYOUMode.SLOT_CONTROLLING,
      label: 'SANREMO_BREW.PROGRAM_PLACE',
      hint: 'SANREMO_BREW.PROGRAM_PLACE_HINT',
    });
  });

  it('names each program by its own text', () => {
    expect(sanremoProgramKey(SanremoYOUMode.PROFILE_P3_CONTROLLING)).toBe(
      'SANREMO_BREW.PROGRAM_P3',
    );
    expect(sanremoProgramKey(SanremoYOUMode.MANUAL_CONTROLLING)).toBe(
      'SANREMO_BREW.PROGRAM_MANUAL',
    );
    expect(sanremoProgramKey(SanremoYOUMode.LISTENING)).toBe(
      'SANREMO_BREW.PROGRAM_P1',
    );
  });
});

describe('sanremoPlaceGroups', () => {
  it('puts places 1–11 with the built-in names apart from the own places 12–16', () => {
    const groups = sanremoPlaceGroups(BUILTIN);
    expect(groups.builtin.length).toBe(11);
    expect(groups.builtin[1]).toEqual({
      place: 2,
      name: 'Damian LRv3',
      detailKey: 'SANREMO_BREW.PLACE_BUILTIN',
    });
    expect(groups.own.map((row) => row.place)).toEqual([12, 13, 14, 15, 16]);
    expect(groups.own[0]).toEqual({
      place: 12,
      name: undefined,
      detailKey: 'SANREMO_BREW.PLACE_OWN',
    });
  });

  it('lists the places without names while the library is not loaded', () => {
    const groups = sanremoPlaceGroups([]);
    expect(groups.builtin.length).toBe(11);
    expect(groups.builtin[0].name).toBeUndefined();
  });

  it('tells a built-in place from an own one', () => {
    expect(sanremoPlaceDetailKey(11)).toBe('SANREMO_BREW.PLACE_BUILTIN');
    expect(sanremoPlaceDetailKey(12)).toBe('SANREMO_BREW.PLACE_OWN');
  });

  it('names a built-in place and none of the own ones', () => {
    expect(sanremoPlaceName(4, BUILTIN)).toBe('80s Espresso');
    expect(sanremoPlaceName(12, BUILTIN)).toBeUndefined();
    expect(sanremoPlaceName(undefined, BUILTIN)).toBeUndefined();
  });
});

describe('the places after the slot journal', () => {
  const slots = new Map([
    record(1, 'sent', 'Turbo 6 bar'),
    record(11, 'sent', 'Bloom long'),
    record(12, 'unknown', 'Lever'),
  ]);

  it('names what BeanConqueror loaded onto a place, built-in or own', () => {
    const groups = sanremoPlaceGroups(BUILTIN, slots);
    expect(groups.builtin[1]).toEqual({
      place: 2,
      name: 'Turbo 6 bar',
      detailKey: 'SANREMO_BREW.PLACE_SENT',
    });
    expect(groups.builtin[0].detailKey).toBe('SANREMO_BREW.PLACE_BUILTIN');
    expect(groups.own[0]).toEqual({
      place: 12,
      name: 'Bloom long',
      detailKey: 'SANREMO_BREW.PLACE_SENT',
    });
    expect(groups.own[1]).toEqual({
      place: 13,
      name: 'Lever',
      detailKey: 'SANREMO_BREW.PLACE_UNKNOWN',
    });
    expect(groups.own[2].detailKey).toBe('SANREMO_BREW.PLACE_OWN');
    expect(sanremoPlaceName(12, BUILTIN, slots)).toBe('Bloom long');
    const names = sanremoPlaceNames(BUILTIN, slots);
    expect([1, 2, 12, 13].map((place) => names.get(place))).toEqual([
      'Blooming',
      'Turbo 6 bar',
      'Bloom long',
      'Lever',
    ]);
    // Nobody knows what is on the others of the own places.
    expect(names.size).toBe(13);
    expect(sanremoPlaceDetailKey(2, slots)).toBe('SANREMO_BREW.PLACE_SENT');
  });
});

describe('sanremoStartLabel', () => {
  it('starts a place by its number, said with its profile', () => {
    expect(
      sanremoStartLabel(SanremoYOUMode.SLOT_CONTROLLING, 12, 'Turbo 6 bar'),
    ).toEqual({
      key: 'SANREMO_BREW.START_PLACE',
      spokenKey: 'SANREMO_BREW.START_PLACE_NAMED_SPOKEN',
      params: { place: 12, name: 'Turbo 6 bar' },
    });
    expect(
      sanremoStartLabel(SanremoYOUMode.SLOT_CONTROLLING, 13, undefined)
        ?.spokenKey,
    ).toBe('SANREMO_BREW.START_PLACE_SPOKEN');
  });

  it('starts a key by its name, and the manual program in words', () => {
    expect(
      sanremoStartLabel(SanremoYOUMode.PROFILE_P1_CONTROLLING, 12, 'x'),
    ).toEqual({
      key: 'SANREMO_BREW.START_PROGRAM',
      spokenKey: 'SANREMO_BREW.START_PROGRAM_SPOKEN',
      params: { program: 'P1' },
    });
    expect(
      sanremoStartLabel(
        SanremoYOUMode.MANUAL_CONTROLLING,
        undefined,
        undefined,
      ),
    ).toEqual({
      key: 'SANREMO_BREW.START_MANUAL',
      spokenKey: 'SANREMO_BREW.START_MANUAL_SPOKEN',
      params: {},
    });
  });

  it('keeps the plain start for a place not chosen yet and where the app starts nothing', () => {
    for (const mode of [
      SanremoYOUMode.SLOT_CONTROLLING,
      SanremoYOUMode.LISTENING,
      undefined,
    ]) {
      expect(sanremoStartLabel(mode, undefined, undefined)).toBeUndefined();
    }
  });
});

describe('sanremoShotKey', () => {
  it('names each program', () => {
    expect((['P1', 'P2', 'P3', 'M'] as const).map(sanremoShotKey)).toEqual([
      'SANREMO_BREW.PROGRAM_P1',
      'SANREMO_BREW.PROGRAM_P2',
      'SANREMO_BREW.PROGRAM_P3',
      'SANREMO_BREW.PROGRAM_MANUAL',
    ]);
  });

  it('says of a shot without one, as from a place, that it is not known', () => {
    for (const program of ['single', undefined] as const) {
      expect(sanremoShotKey(program)).toBe('SANREMO_BREW.PROGRAM_UNKNOWN');
    }
  });
});

describe('sanremoProgramTarget', () => {
  const params = {
    stopAtWeightP1: 36,
    stopAtWeightP2: 40,
    stopAtWeightP3: 0,
    stopAtWeightM: 50,
  };

  it('takes the target of the program the shot runs', () => {
    expect(
      sanremoProgramTarget({ kind: 'program', program: 2 }, params),
    ).toEqual({ program: 2, targetWeight: 40 });
    expect(
      sanremoProgramTarget({ kind: 'program', program: 4 }, params),
    ).toEqual({ program: 4, targetWeight: 50 });
  });

  it('has no target for a place or an unknown program, so nothing is stopped', () => {
    expect(sanremoProgramTarget({ kind: 'slot', slot: 12 }, params)).toBe(
      undefined,
    );
    expect(sanremoProgramTarget({ kind: 'unknown' }, params)).toBe(undefined);
  });
});

describe('sanremoWeightStopArmed', () => {
  const params = {
    stopAtWeight: 36,
    stopAtWeightP1: 0,
    stopAtWeightP2: 40,
    stopAtWeightP3: 0,
    stopAtWeightM: 0,
  };
  const brew = {
    mode: SanremoYOUMode.PROFILE_P1_CONTROLLING,
    baristaMode: false,
    scaleConnected: true,
    params,
    shot: undefined,
  };

  it('holds the target of a brew that stops at a weight with a scale', () => {
    expect(sanremoWeightStopArmed(brew)).toBeTrue();
    expect(
      sanremoWeightStopArmed({
        ...brew,
        mode: SanremoYOUMode.LISTENING_AND_CONTROLLING,
        shot: { kind: 'slot', slot: 12 },
      }),
    ).toBeTrue();
  });

  it('does not while the app only records, without a scale or without a target', () => {
    expect(
      sanremoWeightStopArmed({ ...brew, mode: SanremoYOUMode.LISTENING }),
    ).toBeFalse();
    expect(sanremoWeightStopArmed({ ...brew, mode: undefined })).toBeFalse();
    expect(
      sanremoWeightStopArmed({ ...brew, scaleConnected: false }),
    ).toBeFalse();
    expect(
      sanremoWeightStopArmed({
        ...brew,
        params: { ...params, stopAtWeight: 0 },
      }),
    ).toBeFalse();
  });

  it('holds it in the barista mode while any program has a target, before the shot shows', () => {
    const barista = {
      ...brew,
      baristaMode: true,
      mode: SanremoYOUMode.LISTENING_AND_CONTROLLING,
    };
    expect(sanremoWeightStopArmed(barista)).toBeTrue();
    expect(
      sanremoWeightStopArmed({
        ...barista,
        params: { ...params, stopAtWeightP2: 0 },
      }),
    ).toBeFalse();
  });

  it('follows the target of the running program in the barista mode', () => {
    const barista = {
      ...brew,
      baristaMode: true,
      mode: SanremoYOUMode.LISTENING_AND_CONTROLLING,
    };
    expect(
      sanremoWeightStopArmed({
        ...barista,
        shot: { kind: 'program', program: 2 },
      }),
    ).toBeTrue();
    // The app does not stop this shot, so the machine keeps its own limit.
    expect(
      sanremoWeightStopArmed({
        ...barista,
        shot: { kind: 'program', program: 1 },
      }),
    ).toBeFalse();
    expect(
      sanremoWeightStopArmed({ ...barista, shot: { kind: 'slot', slot: 12 } }),
    ).toBeFalse();
  });
});

describe('sanremoMachineValues', () => {
  const M = SanremoYOUMode;

  it('names the mode and the weight a controlled shot stopped at', () => {
    expect(
      sanremoMachineValues({
        selectedMode: M.PROFILE_P2_CONTROLLING,
        stopAtWeight: 36,
      }),
    ).toEqual({
      mode: {
        key: 'PREPARATION_DEVICE.TYPE_SANREMO_YOU.PROFILE_P2_CONTROLLING',
      },
      stopAtWeight: 36,
    });
  });

  it('names the place a shot ran from', () => {
    expect(
      sanremoMachineValues({
        selectedMode: M.SLOT_CONTROLLING,
        slot: 12,
        stopAtWeight: 0,
      }),
    ).toEqual({
      mode: { key: 'SANREMO_BREW.PLACE', params: { place: 12 } },
      stopAtWeight: undefined,
    });
  });

  it('has no weight to stop at while only listening', () => {
    expect(
      sanremoMachineValues({ selectedMode: M.LISTENING, stopAtWeight: 36 }),
    ).toEqual({
      mode: { key: 'PREPARATION_DEVICE.TYPE_SANREMO_YOU.MODE_LISTENING' },
      stopAtWeight: undefined,
    });
  });

  it('names no mode a brew of an older version did not store', () => {
    expect(sanremoMachineValues(undefined)).toEqual({
      mode: undefined,
      stopAtWeight: undefined,
    });
    expect(
      sanremoMachineValues({
        selectedMode: M.LISTENING_AND_CONTROLLING,
        stopAtWeight: null,
      }),
    ).toEqual({ mode: undefined, stopAtWeight: undefined });
  });
});
