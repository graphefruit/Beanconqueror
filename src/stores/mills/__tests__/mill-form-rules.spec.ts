import { IGrindScale, IMill, IMillBurr } from '../../../interfaces/mill/iMill';
import { TEXT_SCALE } from '../grind-scale';
import {
  DEFAULT_SPEED,
  millDraft,
  savedMill,
  scaleExample,
  scaleForKind,
  scaleSummary,
  takenModel,
  unfitGrindText,
  withModel,
  withoutBurr,
} from '../mill-form-rules';

const CLICKS: IGrindScale = { kind: 'clicks', step: 1, min: 0, max: 40 };
const RED_CLIX: IGrindScale = {
  kind: 'clicks',
  step: 1,
  min: 0,
  max: 80,
  rc: true,
};
const CREATED = 1_700_000_000;

function stored(fields: Partial<IMill> = {}): IMill {
  return {
    name: 'C40',
    note: 'mine',
    finished: false,
    attachments: [],
    has_adjustable_speed: true,
    has_timer: true,
    config: { uuid: 'c40', unix_timestamp: CREATED },
    ...fields,
  };
}

function burr(uuid: string, fields: Partial<IMillBurr> = {}): IMillBurr {
  return {
    config: { uuid, unix_timestamp: CREATED + 10 },
    name: uuid,
    archived: false,
    ...fields,
  };
}

describe('mill form rules', () => {
  it('writes an old number with the decimal sign of the language, and leaves other texts', () => {
    expect(unfitGrindText('24.5', 'de')).toBe('24,5');
    expect(unfitGrindText('24,5', 'en')).toBe('24.5');
    for (const text of ['24', '24 fein', '2.4.7', '24.5 fein']) {
      expect(unfitGrindText(text, 'de')).toBe(text);
    }
  });

  describe('millDraft', () => {
    it('starts a new grinder with free text and neither speed nor timer', () => {
      expect(millDraft(undefined)).toEqual({
        name: '',
        model: '',
        note: '',
        grind_scale: TEXT_SCALE,
        has_adjustable_speed: false,
        speed_range: DEFAULT_SPEED,
        has_adjustable_feed: false,
        has_timer: false,
        burrs: [],
      });
    });

    it('reads an adjustable feed only from a stored yes', () => {
      expect(
        millDraft(stored({ has_adjustable_feed: true })).has_adjustable_feed,
      ).toBeTrue();
      for (const value of [undefined, null, false, 'x', 1]) {
        const mill = stored({ has_adjustable_feed: value as boolean });
        expect(millDraft(mill).has_adjustable_feed)
          .withContext(String(value))
          .toBeFalse();
      }
    });

    it('shows the stored switches, not what the brews would suggest', () => {
      const draft = millDraft(
        stored({ has_adjustable_speed: true, has_timer: false }),
      );
      expect(draft.has_adjustable_speed).toBeTrue();
      expect(draft.has_timer).toBeFalse();
    });

    it('copies scale, speed and burrs, so editing does not touch the store', () => {
      const mill = stored({
        model: 'comandante-c40',
        grind_scale: CLICKS,
        speed_range: { min: 600, max: 1400, step: 50 },
        burrs: [burr('c40')],
      });
      const draft = millDraft(mill);
      draft.burrs[0].name = 'changed';
      expect(mill.burrs?.[0].name).toBe('c40');
      expect(draft.model).toBe('comandante-c40');
      expect(draft.grind_scale).toEqual({ ...CLICKS, rc: false });
      expect(draft.speed_range).toEqual({ min: 600, max: 1400, step: 50 });
    });
  });

  describe('withModel', () => {
    it('fills in name, scale, speed and timer of the model', () => {
      const draft = withModel(millDraft(undefined), 'df64v');
      expect(draft.name).toBe('Turin DF64V');
      expect(draft.model).toBe('df64v');
      expect(draft.grind_scale).toEqual({
        kind: 'number',
        step: 1,
        min: 0,
        max: 90,
      });
      expect(draft.has_adjustable_speed).toBeTrue();
      expect(draft.speed_range).toEqual({ min: 600, max: 1400, step: 50 });
      expect(draft.has_timer).toBeFalse();
    });

    it('keeps a name the user typed, but replaces the name of the model before', () => {
      const typed = { ...millDraft(undefined), name: 'Kitchen' };
      expect(withModel(typed, 'niche-zero').name).toBe('Kitchen');
      const fromModel = withModel(millDraft(undefined), 'niche-zero');
      expect(withModel(fromModel, 'df64').name).toBe('Turin DF64 Gen 2');
    });

    it('keeps the speed range when the model has no speed', () => {
      const draft = withModel(
        { ...millDraft(undefined), speed_range: { min: 1, max: 2, step: 50 } },
        'niche-zero',
      );
      expect(draft.has_adjustable_speed).toBeFalse();
      expect(draft.speed_range).toEqual({ min: 1, max: 2, step: 50 });
    });

    it('"Other grinder" only forgets the model', () => {
      const chosen = withModel(millDraft(undefined), 'niche-zero');
      const other = withModel(chosen, undefined);
      expect(other).toEqual({ ...chosen, model: '' });
    });

    it('switches the bean feed on and off with the model', () => {
      const motto = withModel(millDraft(undefined), 'bookoo-motto-80');
      expect(motto.has_adjustable_feed).toBeTrue();
      expect(withModel(motto, undefined)).toEqual({ ...motto, model: '' });
      expect(withModel(motto, 'df64v').has_adjustable_feed).toBeFalse();
    });
  });

  describe('takenModel', () => {
    it('sets model, scale, speed and feed and leaves the rest of the grinder', () => {
      const mill = stored({ has_adjustable_speed: false, attachments: ['a'] });
      const before = structuredClone(mill);
      expect(takenModel(mill, 'bookoo-motto-80')).toEqual({
        ...before,
        model: 'bookoo-motto-80',
        grind_scale: { kind: 'micron', step: 1, min: 0, max: 1000 },
        has_adjustable_speed: true,
        speed_range: { min: 500, max: 1500, step: 50 },
        has_adjustable_feed: true,
      });
      expect(mill).toEqual(before);
    });

    it('gives a grinder no speed range or feed its model does not have', () => {
      const taken = takenModel(stored(), 'niche-zero');
      expect(taken.has_adjustable_speed).toBeFalse();
      expect('speed_range' in taken).toBeFalse();
      expect('has_adjustable_feed' in taken).toBeFalse();
    });

    it('changes nothing for a model it does not know', () => {
      expect(takenModel(stored(), 'other')).toEqual(stored());
    });
  });

  describe('scaleForKind', () => {
    it('keeps the scale when its kind is chosen again', () => {
      expect(scaleForKind('clicks', RED_CLIX)).toBe(RED_CLIX);
    });

    it('starts each kind with settings that fit common grinders', () => {
      expect(scaleForKind('number', CLICKS)).toEqual({
        kind: 'number',
        step: 1,
        min: 0,
        max: 50,
      });
      expect(scaleForKind('clicks', TEXT_SCALE)).toEqual({
        kind: 'clicks',
        step: 1,
        min: 0,
        max: 40,
        rc: false,
      });
      expect(scaleForKind('turns', CLICKS)).toEqual({
        kind: 'turns',
        turns: 3,
        numbers: 10,
        ticks: 10,
      });
      expect(scaleForKind('micron', CLICKS)).toEqual({
        kind: 'micron',
        step: 1,
        min: 0,
        max: 1000,
      });
      expect(scaleForKind('text', CLICKS)).toEqual(TEXT_SCALE);
    });

    it("brings back the model's scale when its kind is chosen again", () => {
      const jMax: IGrindScale = {
        kind: 'turns',
        turns: 5,
        numbers: 9,
        ticks: 10,
      };
      const micron = scaleForKind('micron', jMax, jMax);

      expect(scaleForKind('turns', micron, jMax)).toEqual(jMax);
      expect(scaleForKind('number', micron, jMax)).toEqual({
        kind: 'number',
        step: 1,
        min: 0,
        max: 50,
      });
    });
  });

  describe('scaleExample', () => {
    const J_MAX: IGrindScale = {
      kind: 'turns',
      turns: 5,
      numbers: 9,
      ticks: 10,
    };

    it('explains the middle setting, the one the preview starts at', () => {
      expect(scaleExample(CLICKS, undefined, 'en')).toEqual({
        key: 'MILL_SCALE_EXAMPLE',
        example: { key: 'MILL_SCALE_EXAMPLE_CLICKS', params: { value: '20' } },
      });
    });

    it("names the model only while the scale is the model's", () => {
      expect(scaleExample(J_MAX, J_MAX, 'en')).toEqual({
        key: 'MILL_SCALE_EXAMPLE_MODEL',
        example: {
          key: 'MILL_SCALE_EXAMPLE_TURNS_OTHER',
          params: { value: '2.4.4', turn: 2, number: 4, tick: 4 },
        },
      });
      expect(scaleExample(CLICKS, J_MAX, 'en')?.key).toBe('MILL_SCALE_EXAMPLE');
      expect(scaleExample({ ...J_MAX, turns: 4 }, J_MAX, 'en')?.key).toBe(
        'MILL_SCALE_EXAMPLE',
      );
    });

    it('has none for free text', () => {
      expect(scaleExample(TEXT_SCALE, undefined, 'en')).toBeUndefined();
    });
  });

  describe('scaleSummary', () => {
    it('says a single turn in the singular', () => {
      expect(
        scaleSummary({ kind: 'turns', turns: 1, numbers: 9, ticks: 10 }, 'en'),
      ).toEqual({ key: 'MILL_SCALE_SUMMARY_TURNS_ONE', params: { turns: 1 } });
      expect(
        scaleSummary({ kind: 'turns', turns: 3, numbers: 9, ticks: 10 }, 'pl')
          .key,
      ).toBe('MILL_SCALE_SUMMARY_TURNS_FEW');
    });

    it('writes the thousands as on the dial, or as other numbers on request', () => {
      const scale = { kind: 'micron', step: 1, min: 0, max: 1000 } as const;
      expect(scaleSummary(scale, 'de').params?.['max']).toBe('1000');
      expect(scaleSummary(scale, 'de', true).params?.['max']).toBe('1.000');
    });

    it('names kind and range, the step only when it is not 1', () => {
      expect(scaleSummary(CLICKS, 'en')).toEqual({
        key: 'MILL_SCALE_SUMMARY_CLICKS',
        params: { min: '0', max: '40' },
      });
      expect(scaleSummary(RED_CLIX, 'en').key).toBe(
        'MILL_SCALE_SUMMARY_RED_CLIX',
      );
      expect(
        scaleSummary({ kind: 'number', step: 0.5, min: 0, max: 50 }, 'de'),
      ).toEqual({
        key: 'MILL_SCALE_SUMMARY_NUMBER_STEP',
        params: { min: '0', max: '50', step: '0,5' },
      });
      expect(
        scaleSummary({ kind: 'micron', step: 1, min: 0, max: 1000 }, 'en'),
      ).toEqual({
        key: 'MILL_SCALE_SUMMARY_MICRON',
        params: { min: '0', max: '1000' },
      });
      expect(
        scaleSummary({ kind: 'turns', turns: 5, numbers: 9, ticks: 10 }, 'en'),
      ).toEqual({
        key: 'MILL_SCALE_SUMMARY_TURNS_OTHER',
        params: { turns: 5 },
      });
      expect(scaleSummary(TEXT_SCALE, 'en')).toEqual({
        key: 'MILL_SCALE_SUMMARY_TEXT',
        params: {},
      });
    });
  });

  describe('withoutBurr', () => {
    const storedIds = new Set(['c40']);

    it('drops new burrs and the new base burrs with the last of them', () => {
      const burrs = [burr('c40'), burr('rc')];
      expect(withoutBurr(burrs, 'rc', new Set())).toEqual([]);
      expect(withoutBurr(burrs, 'rc', storedIds)).toEqual([burr('c40')]);
    });

    it('keeps the new base burrs while other new burrs remain', () => {
      const burrs = [burr('c40'), burr('rc'), burr('ssp')];
      expect(withoutBurr(burrs, 'rc', new Set())).toEqual([
        burr('c40'),
        burr('ssp'),
      ]);
    });

    it('never drops stored burrs', () => {
      const burrs = [burr('c40'), burr('rc')];
      expect(withoutBurr(burrs, 'c40', new Set(['c40', 'rc']))).toEqual(burrs);
    });
  });

  describe('savedMill', () => {
    it('stores a new grinder without a scale, speed or burrs it never got', () => {
      const fields = savedMill(
        { ...millDraft(undefined), name: ' Kinu ' },
        undefined,
      );
      expect(fields).toEqual({
        name: 'Kinu',
        note: '',
        has_adjustable_speed: false,
        has_timer: false,
      });
    });

    it('stores model, scale and speed range once speed is on', () => {
      const draft = withModel(millDraft(undefined), 'df64v');
      expect(savedMill(draft, undefined)).toEqual({
        name: 'Turin DF64V',
        note: '',
        model: 'df64v',
        grind_scale: { kind: 'number', step: 1, min: 0, max: 90 },
        has_adjustable_speed: true,
        speed_range: { min: 600, max: 1400, step: 50 },
        has_timer: false,
      });
    });

    it('keeps a stored speed range when speed is switched off', () => {
      const mill = stored({ speed_range: { min: 1, max: 9, step: 50 } });
      const draft = { ...millDraft(mill), has_adjustable_speed: false };
      expect(savedMill(draft, mill).speed_range).toEqual({
        min: 1,
        max: 9,
        step: 50,
      });
    });

    it('does not add the start range to an old grinder whose speed was on', () => {
      const mill = stored({ has_adjustable_speed: true });
      expect(savedMill(millDraft(mill), mill).speed_range).toBeUndefined();
      const changed = {
        ...millDraft(mill),
        speed_range: { ...DEFAULT_SPEED, max: 1600 },
      };
      expect(savedMill(changed, mill).speed_range?.max).toBe(1600);
      const off = stored({ has_adjustable_speed: false });
      const switchedOn = { ...millDraft(off), has_adjustable_speed: true };
      expect(savedMill(switchedOn, off).speed_range).toEqual(DEFAULT_SPEED);
    });

    it('stores the bean feed only when it was changed', () => {
      for (const value of [undefined, null, false, true, 'x']) {
        const mill = stored({ has_adjustable_feed: value as boolean });
        expect('has_adjustable_feed' in savedMill(millDraft(mill), mill))
          .withContext(String(value))
          .toBeFalse();
      }
      const old = stored();
      const motto = withModel(millDraft(old), 'bookoo-motto-80');
      expect(savedMill(motto, old).has_adjustable_feed).toBeTrue();
      expect(savedMill(motto, undefined).has_adjustable_feed).toBeTrue();
      const on = stored({ has_adjustable_feed: true });
      const off = withModel(millDraft(on), 'df64v');
      expect(savedMill(off, on).has_adjustable_feed).toBeFalse();
    });

    it('takes the scale back for all brews when it was wrong', () => {
      const mill = stored({ grind_scale: CLICKS });
      const draft = { ...millDraft(mill), grind_scale: RED_CLIX };
      const fields = savedMill(draft, mill);
      expect(fields.grind_scale).toEqual(RED_CLIX);
      expect(fields.burrs).toBeUndefined();
    });

    it('a grinder with burrs changes only its own scale', () => {
      const mill = stored({ burrs: [burr('c40'), burr('ssp')] });
      const draft = { ...millDraft(mill), grind_scale: RED_CLIX };
      const fields = savedMill(draft, mill);
      expect(fields.grind_scale).toEqual(RED_CLIX);
      expect(fields.burrs).toEqual([burr('c40'), burr('ssp')]);
    });

    it('"Rebuilt" stores the new scale for the grinder and installs burrs with a name only', () => {
      const mill = stored({ grind_scale: CLICKS, has_adjustable_speed: false });
      const draft = { ...millDraft(mill), grind_scale: RED_CLIX };
      const fields = savedMill(draft, mill, {
        uuid: 'rc',
        name: 'Red Clix',
        baseName: 'Original',
        now: CREATED + 50,
      });
      expect(fields.grind_scale).toEqual(RED_CLIX);
      expect(fields.burrs).toEqual([
        {
          config: { uuid: 'c40', unix_timestamp: CREATED },
          name: 'Original',
          archived: false,
        },
        {
          config: { uuid: 'rc', unix_timestamp: CREATED + 50 },
          name: 'Red Clix',
          archived: false,
          installed_at: CREATED + 50,
        },
      ]);
    });

    it('"Rebuilt" on a grinder with burrs adds burrs after them', () => {
      const speed = { min: 600, max: 1400, step: 50 };
      const mill = stored({
        speed_range: speed,
        burrs: [burr('c40'), burr('ssp')],
      });
      const draft = { ...millDraft(mill), grind_scale: RED_CLIX };
      draft.burrs[1].name = 'SSP MP';
      const fields = savedMill(draft, mill, {
        uuid: 'new',
        name: 'SSP HU',
        baseName: 'unused',
        now: CREATED + 50,
      });
      expect(fields.burrs?.map((each) => each.name)).toEqual([
        'c40',
        'SSP MP',
        'SSP HU',
      ]);
      expect(fields.burrs?.[2]).toEqual({
        config: { uuid: 'new', unix_timestamp: CREATED + 50 },
        name: 'SSP HU',
        archived: false,
        installed_at: CREATED + 50,
      });
      expect(fields.grind_scale).toEqual(RED_CLIX);
      expect(fields.speed_range).toEqual(speed);
    });

    it('trims the names of burrs', () => {
      const mill = stored({ burrs: [burr('c40', { name: ' Original ' })] });
      expect(savedMill(millDraft(mill), mill).burrs?.[0].name).toBe('Original');
    });
  });
});
