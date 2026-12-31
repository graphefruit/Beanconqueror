import { grindScaleOf, parseGrind } from '../grind-scale';
import { MILL_MODELS, modelMatches, modelPreset } from '../mill-models';

describe('MILL_MODELS', () => {
  it('has unique ids, a maker and a web source each', () => {
    expect(MILL_MODELS.length).toBeGreaterThanOrEqual(35);
    const ids = MILL_MODELS.map((model) => model.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const model of MILL_MODELS) {
      expect(model.source)
        .withContext(model.id)
        .toMatch(/^https:\/\/\S+$/);
      expect(model.maker).withContext(model.id).toMatch(/\S/);
      expect(model.name.startsWith(model.maker + ' '))
        .withContext(model.id)
        .toBeTrue();
    }
  });

  it('marks as checked only scales found in what the maker publishes', () => {
    const checked = MILL_MODELS.filter((model) => model.checked)
      .map((model) => model.id)
      .sort();
    expect(checked).toEqual([
      '1zpresso-j-max',
      '1zpresso-k-max',
      '1zpresso-k-ultra',
      '1zpresso-q2',
      '1zpresso-zp6',
      'baratza-encore-esp',
      'mahlkoenig-x54',
      'sage-smart-grinder-pro',
      'timemore-c2',
    ]);
  });

  it('leaves out models whose dial the scales cannot show or no source confirms', () => {
    const ids = MILL_MODELS.map((model) => model.id);
    for (const gone of [
      'fellow-ode-2',
      'fellow-opus',
      'hario-skerton-pro',
      'porlex-mini',
    ]) {
      expect(ids).withContext(gone).not.toContain(gone);
    }
  });

  it('covers the whole range the makers give', () => {
    // J-Max: four and a half turns of 90 clicks.
    expect(parseGrind('4.4.9', modelPreset('1zpresso-j-max').grind_scale)).toBe(
      409,
    );
    // X54: stepless from 1 to 35.
    expect(parseGrind('9.5', modelPreset('mahlkoenig-x54').grind_scale)).toBe(
      9.5,
    );
    // C3 ESP: 10 numbers of 3 clicks per turn.
    expect(
      parseGrind('1.1.2', modelPreset('timemore-c3-esp').grind_scale),
    ).toBe(35);
    // Kinu M47: 50 marks per turn, espresso up to past five turns.
    expect(parseGrind('5.8.0', modelPreset('kinu-m47').grind_scale)).toBe(290);
  });

  it('gives every model a scale with settings, never free text', () => {
    for (const model of MILL_MODELS) {
      const scale = grindScaleOf({ grind_scale: model.scale });
      expect(scale).withContext(model.id).toEqual(model.scale);
      expect(scale.kind).withContext(model.id).not.toBe('text');
    }
  });
});

describe('modelMatches', () => {
  const names = (query: string) =>
    modelMatches(query).map((model) => model.name);

  it('finds models by the start of a word of their name, in any case', () => {
    expect(names('Com')).toEqual([
      'Comandante C40 MK4',
      'Comandante C40 MK4 Red Clix',
    ]);
    expect(names('ek')).toEqual(['Mahlkönig EK43']);
    expect(names('c40')).toEqual(names('Com'));
    expect(names('max')).toContain('1Zpresso J-Max');
    expect(names(' j-max ')).toEqual(['1Zpresso J-Max']);
  });

  it('ignores accents and reads ä, ö and ü written as ae, oe and ue', () => {
    expect(names('mahlkonig').length).toBe(3);
    expect(names('MAHLKÖNIG')).toEqual(names('mahlkonig'));
    expect(names('mahlkoenig')).toEqual(names('mahlkonig'));
    expect(names('Specialita')).toEqual(['Eureka Mignon Specialità']);
  });

  it('finds models by their maker', () => {
    expect(names('1zpresso').length).toBe(6);
    expect(names('turin')).toContain('Turin DF64 Gen 2');
  });

  it('lists every model by maker and name for an empty query', () => {
    const all = modelMatches('  ');
    expect(all.length).toBe(MILL_MODELS.length);
    const keys = all.map((model) => model.maker + '\u0000' + model.name);
    expect(keys).toEqual([...keys].sort((a, b) => a.localeCompare(b, 'en')));
  });

  it('finds nothing for an unknown grinder', () => {
    expect(modelMatches('Grandma’s grinder')).toEqual([]);
  });
});

describe('modelPreset', () => {
  it('fills in name, kind, scale, speed and timer of a model', () => {
    expect(modelPreset('comandante-c40')).toEqual({
      name: 'Comandante C40 MK4',
      model: 'comandante-c40',
      kind: 'hand',
      grind_scale: { kind: 'clicks', step: 1, min: 0, max: 40, rc: false },
      has_adjustable_speed: false,
      has_timer: false,
    });
    expect(modelPreset('timemore-sculptor-078')).toEqual(
      jasmine.objectContaining({
        kind: 'electric',
        has_adjustable_speed: true,
        speed_range: { min: 500, max: 1500, step: 50 },
      }),
    );
    expect(modelPreset('eureka-mignon-specialita')?.has_timer).toBeTrue();
  });

  it('offers the Motto 80 the speeds it takes and an adjustable bean feed', () => {
    const motto = modelPreset('bookoo-motto-80');
    expect(motto.speed_range).toEqual({ min: 500, max: 1500, step: 50 });
    expect(motto.has_adjustable_feed).toBeTrue();
    const others = MILL_MODELS.filter((model) => model.id !== motto.model);
    expect(
      others.filter((model) => 'has_adjustable_feed' in modelPreset(model.id)),
    ).toEqual([]);
  });

  it('reads the settings of a model in its scale', () => {
    const preset = modelPreset('1zpresso-j-max');
    expect(parseGrind('2.4.7', preset.grind_scale)).toBe(227);
  });

  it('hands out a copy, so a form cannot change the list', () => {
    const preset = modelPreset('niche-zero');
    preset.grind_scale.max = 1;
    expect(modelPreset('niche-zero').grind_scale.max).toBe(50);
  });

  it('has no preset for "Other grinder" or an unknown model: free text', () => {
    expect(modelPreset(undefined)).toBeUndefined();
    expect(modelPreset('other')).toBeUndefined();
    expect(
      grindScaleOf({ grind_scale: modelPreset('x')?.grind_scale }),
    ).toEqual({ kind: 'text' });
  });
});
