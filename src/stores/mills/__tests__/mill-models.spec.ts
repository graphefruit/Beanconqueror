import { grindScaleOf, parseGrind } from '../grind-scale';
import {
  MILL_MODELS,
  modelMatches,
  modelPreset,
  POPULAR_MODELS,
} from '../mill-models';

describe('MILL_MODELS', () => {
  it('has about 40 models with unique ids and a source each', () => {
    expect(MILL_MODELS.length).toBeGreaterThanOrEqual(40);
    const ids = MILL_MODELS.map((model) => model.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const model of MILL_MODELS) {
      expect(model.source).withContext(model.id).toMatch(/\S/);
    }
  });

  it('marks every value as unchecked until it was checked on a device', () => {
    expect(MILL_MODELS.every((model) => !model.checked)).toBeTrue();
  });

  it('gives every model a scale with settings, never free text', () => {
    for (const model of MILL_MODELS) {
      const scale = grindScaleOf({ grind_scale: model.scale });
      expect(scale).withContext(model.id).toEqual(model.scale);
      expect(scale.kind).withContext(model.id).not.toBe('text');
    }
  });

  it('offers six popular models it knows', () => {
    expect(POPULAR_MODELS.length).toBe(6);
    for (const id of POPULAR_MODELS) {
      expect(modelPreset(id)).withContext(id).toBeDefined();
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

  it('ignores accents', () => {
    expect(names('mahlkonig').length).toBe(3);
    expect(names('MAHLKÖNIG')).toEqual(names('mahlkonig'));
  });

  it('finds nothing for an empty query or an unknown grinder', () => {
    expect(modelMatches('')).toEqual([]);
    expect(modelMatches('   ')).toEqual([]);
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
