import { SanremoYOUMode } from '../../../enums/preparationDevice/sanremo/sanremoYOUMode';
import {
  sanremoControls,
  sanremoModeFor,
  sanremoPlaceDetailKey,
  sanremoPlaceGroups,
  sanremoPlaceName,
  sanremoProgramKey,
  sanremoProgramOptions,
  sanremoProgramTarget,
  sanremoShotLabel,
} from '../sanremo-brew-rules';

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

describe('sanremoShotLabel', () => {
  it('names a program by its key', () => {
    expect(sanremoShotLabel({ kind: 'program', program: 2 })).toEqual({
      key: 'SANREMO_BREW.PROGRAM_P2',
    });
    expect(sanremoShotLabel({ kind: 'program', program: 4 })).toEqual({
      key: 'SANREMO_BREW.PROGRAM_MANUAL',
    });
  });

  it('names a place by its number', () => {
    expect(sanremoShotLabel({ kind: 'slot', slot: 12 })).toEqual({
      key: 'SANREMO_BREW.PLACE',
      params: { place: 12 },
    });
  });

  it('says when the program is not known', () => {
    expect(sanremoShotLabel({ kind: 'unknown' })).toEqual({
      key: 'SANREMO_BREW.PROGRAM_UNKNOWN',
    });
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
