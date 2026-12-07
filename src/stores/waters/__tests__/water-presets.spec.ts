import { Water } from '../../../classes/water/water';
import { WATER_TYPES } from '../../../enums/water/waterTypes';
import { presetFields, WATER_PRESETS } from '../water-presets';

function presetOf(type: WATER_TYPES) {
  return WATER_PRESETS.find((preset) => preset.type === type)!;
}

/** A new water from a preset, as the form saves it. */
function filled(type: WATER_TYPES): Water {
  return Object.assign(new Water(), presetFields(presetOf(type)));
}

describe('WATER_PRESETS', () => {
  it('has a profile for every type but custom water, Third Wave Water first', () => {
    expect(WATER_PRESETS.map((preset) => preset.type)).toEqual(
      Object.values(WATER_TYPES).filter(
        (type) => type !== WATER_TYPES.CUSTOM_WATER,
      ),
    );
    expect(WATER_PRESETS.map((preset) => preset.group)).toEqual([
      'tww',
      'tww',
      'tww',
      'tww',
      'tww',
      'tww',
      'more',
      'more',
      'more',
    ]);
  });
});

describe('presetFields', () => {
  it('fills in a Third Wave Water profile as the add dialog did, chloride and sulfate unknown', () => {
    const water = filled(
      WATER_TYPES.THIRD_WAVE_WATER_CLASSIC_LIGHT_ROAST_PROFILE,
    );

    expect({ ...water, config: undefined }).toEqual({
      ...new Water(),
      config: undefined,
      type: WATER_TYPES.THIRD_WAVE_WATER_CLASSIC_LIGHT_ROAST_PROFILE,
      general_hardness: 220,
      total_alkalinity: 35,
      calcium: 45,
      magnesium: 95,
      sodium: 10,
      potassium: 0,
      tds: 150,
      note: 'https://thirdwavewater.com/',
      general_hardness_type: 'MG_L',
      total_alkalinity_type: 'MG_L',
      calcium_type: 'MG_L',
      magnesium_type: 'MG_L',
      sodium_type: 'MG_L',
      potassium_type: 'MG_L',
      chloride_type: 'UNKNOWN',
      sulfate_type: 'UNKNOWN',
      tds_type: 'PPM',
    } as unknown as Water);
  });

  it('fills in every mineral of an empirical water', () => {
    const water = filled(WATER_TYPES.EMPIRICAL_WATER_GLACIAL);

    expect([
      water.general_hardness,
      water.total_alkalinity,
      water.calcium,
      water.magnesium,
      water.sodium,
      water.potassium,
      water.chloride,
      water.sulfate,
      water.tds,
    ]).toEqual([34.6, 29.4, 9.3, 2.8, 5.7, 1, 6.9, 8.8, 70.2]);
    expect(water.chloride_type as string).toBe('MG_L');
    expect(water.note).toBe('https://empiricalwater.com/');
  });

  it('keeps the profiles of cold brew and low acid apart', () => {
    expect(
      filled(WATER_TYPES.THIRD_WAVE_WATER_COLD_BREW_PROFILE).general_hardness,
    ).toBe(180);
    expect(
      filled(WATER_TYPES.THIRD_WAVE_WATER_LOW_ACID_PROFILE).general_hardness,
    ).toBe(160);
    expect(filled(WATER_TYPES.PURE_COFFEE_WATER).magnesium).toBe(16);
  });
});
