import { IGrindScale, IMill } from '../../interfaces/mill/iMill';

/**
 * Grinder models the grinder form suggests, offline. A model fills in name,
 * scale, speed and timer; the user can change all of it. The values are what
 * the makers publish (`source`), not checked on a device: `checked` stays
 * false until someone has.
 */

export type MillKind = 'hand' | 'electric';

export interface MillModel {
  readonly id: string;
  readonly name: string;
  readonly kind: MillKind;
  readonly scale: Readonly<IGrindScale>;
  /** Revolutions per minute, for grinders with an adjustable speed. */
  readonly speed?: Readonly<{ min: number; max: number; step: number }>;
  readonly timer: boolean;
  /** Where the values come from. */
  readonly source: string;
  readonly checked: boolean;
}

const clicks = (min: number, max: number, rc = false): IGrindScale => ({
  kind: 'clicks',
  step: 1,
  min,
  max,
  rc,
});
const dial = (min: number, max: number, step: number): IGrindScale => ({
  kind: 'number',
  step,
  min,
  max,
});
const turns = (count: number, numbers: number, ticks: number): IGrindScale => ({
  kind: 'turns',
  turns: count,
  numbers,
  ticks,
});
const rpm = (min: number, max: number) => ({ min, max, step: 50 });

type Row = [
  id: string,
  name: string,
  kind: MillKind,
  scale: IGrindScale,
  source: string,
  timer?: boolean,
  speed?: { min: number; max: number; step: number },
];

// One model per line reads as a table.
// prettier-ignore
const ROWS: Row[] = [
  ['comandante-c40', 'Comandante C40 MK4', 'hand', clicks(0, 40), 'comandantegrinder.com'],
  ['comandante-c40-rc', 'Comandante C40 MK4 Red Clix', 'hand', clicks(0, 80, true), 'comandantegrinder.com'],
  ['1zpresso-j-max', '1Zpresso J-Max', 'hand', turns(4, 9, 10), '1zpresso.coffee'],
  ['1zpresso-jx-pro', '1Zpresso JX-Pro', 'hand', turns(4, 10, 4), '1zpresso.coffee'],
  ['1zpresso-k-ultra', '1Zpresso K-Ultra', 'hand', turns(3, 10, 10), '1zpresso.coffee'],
  ['1zpresso-k-max', '1Zpresso K-Max', 'hand', turns(3, 9, 10), '1zpresso.coffee'],
  ['1zpresso-zp6', '1Zpresso ZP6 Special', 'hand', turns(3, 9, 10), '1zpresso.coffee'],
  ['1zpresso-q2', '1Zpresso Q2', 'hand', turns(3, 10, 3), '1zpresso.coffee'],
  ['timemore-c2', 'Timemore Chestnut C2', 'hand', clicks(0, 36), 'timemore.com'],
  ['timemore-c3', 'Timemore Chestnut C3', 'hand', clicks(0, 36), 'timemore.com'],
  ['timemore-c3-esp', 'Timemore Chestnut C3 ESP', 'hand', clicks(0, 90), 'timemore.com'],
  ['kingrinder-k4', 'Kingrinder K4', 'hand', clicks(0, 240), 'kingrinder.com'],
  ['kingrinder-k6', 'Kingrinder K6', 'hand', clicks(0, 240), 'kingrinder.com'],
  ['hario-skerton-pro', 'Hario Skerton Pro', 'hand', clicks(0, 20), 'hario.com'],
  ['porlex-mini', 'Porlex Mini II', 'hand', clicks(0, 15), 'porlex.co.jp'],
  ['kinu-m47', 'Kinu M47 Classic', 'hand', turns(3, 10, 5), 'kinugrinder.com'],
  ['niche-zero', 'Niche Zero', 'electric', dial(0, 50, 0.5), 'nichecoffee.co.uk'],
  ['niche-duo', 'Niche Duo', 'electric', dial(0, 50, 0.5), 'nichecoffee.co.uk'],
  ['df64', 'DF64 Gen 2', 'electric', dial(0, 90, 1), 'turinsgrinders.com'],
  ['df64v', 'DF64V', 'electric', dial(0, 90, 1), 'turinsgrinders.com', false, rpm(600, 1400)],
  ['df83v', 'DF83V', 'electric', dial(0, 90, 1), 'turinsgrinders.com', false, rpm(600, 1500)],
  ['df54', 'DF54', 'electric', dial(0, 90, 1), 'turinsgrinders.com'],
  ['lagom-p64', 'Option-O Lagom P64', 'electric', dial(0, 100, 1), 'optionocoffee.com', false, rpm(300, 1200)],
  ['lagom-mini', 'Option-O Lagom Mini', 'electric', dial(0, 100, 1), 'optionocoffee.com'],
  ['mahlkoenig-ek43', 'Mahlkönig EK43', 'electric', dial(0, 16, 0.1), 'mahlkoenig.com'],
  ['mahlkoenig-x54', 'Mahlkönig X54', 'electric', dial(1, 35, 1), 'mahlkoenig.com', true],
  ['mahlkoenig-e65s', 'Mahlkönig E65S', 'electric', dial(0, 100, 1), 'mahlkoenig.com', true],
  ['eureka-mignon-specialita', 'Eureka Mignon Specialità', 'electric', dial(0, 100, 1), 'eureka.co.it', true],
  ['eureka-mignon-zero', 'Eureka Mignon Zero', 'electric', dial(0, 100, 1), 'eureka.co.it', true],
  ['baratza-encore', 'Baratza Encore', 'electric', clicks(1, 40), 'baratza.com'],
  ['baratza-encore-esp', 'Baratza Encore ESP', 'electric', clicks(1, 40), 'baratza.com'],
  ['baratza-virtuoso-plus', 'Baratza Virtuoso+', 'electric', clicks(1, 40), 'baratza.com', true],
  ['fellow-ode-2', 'Fellow Ode Gen 2', 'electric', clicks(1, 31), 'fellowproducts.com'],
  ['fellow-opus', 'Fellow Opus', 'electric', clicks(1, 41), 'fellowproducts.com'],
  ['wilfa-uniform', 'Wilfa Uniform', 'electric', clicks(1, 41), 'wilfa.com'],
  ['graef-cm800', 'Graef CM 800', 'electric', clicks(1, 40), 'graef.de'],
  ['sage-smart-grinder-pro', 'Sage Smart Grinder Pro', 'electric', clicks(1, 60), 'sageappliances.com', true],
  ['timemore-sculptor-064s', 'Timemore Sculptor 064S', 'electric', dial(0, 100, 1), 'timemore.com', false, rpm(600, 1500)],
  ['timemore-sculptor-078', 'Timemore Sculptor 078', 'electric', dial(0, 100, 1), 'timemore.com', false, rpm(500, 1500)],
  ['zerno-z1', 'Zerno Z1', 'electric', dial(0, 100, 1), 'zerno.co', false, rpm(300, 1800)],
  ['weber-eg-1', 'Weber Workshops EG-1', 'electric', dial(0, 100, 1), 'weberworkshops.com', false, rpm(200, 1500)],
  ['bookoo-motto-80', 'Bookoo Motto 80', 'electric', { kind: 'micron', step: 10, min: 0, max: 1000 }, 'bookoocoffee.com'],
];

export const MILL_MODELS: readonly MillModel[] = ROWS.map(
  ([id, name, kind, scale, source, timer = false, speed]) => ({
    id,
    name,
    kind,
    scale,
    ...(speed ? { speed } : {}),
    timer,
    source,
    checked: false,
  }),
);

/** The models offered as chips before anything is typed. */
export const POPULAR_MODELS: readonly string[] = [
  'comandante-c40',
  '1zpresso-j-max',
  'niche-zero',
  'df64',
  'mahlkoenig-ek43',
  'timemore-c2',
];

function folded(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();
}

/**
 * The models whose name has a word starting with `query`, ignoring case and
 * accents ("Com", "ek", "mahlkonig"). Nothing for an empty query.
 */
export function modelMatches(
  query: string,
  models: readonly MillModel[] = MILL_MODELS,
): MillModel[] {
  const wanted = folded(query.trim());
  if (wanted === '') {
    return [];
  }
  return models.filter((model) => {
    const name = folded(model.name);
    let at = name.indexOf(wanted);
    while (at >= 0) {
      if (at === 0 || /[\s\-(]/.test(name[at - 1])) {
        return true;
      }
      at = name.indexOf(wanted, at + 1);
    }
    return false;
  });
}

/** What choosing a model fills in on the grinder form. */
export type MillPreset = Required<
  Pick<
    IMill,
    'name' | 'model' | 'grind_scale' | 'has_adjustable_speed' | 'has_timer'
  >
> &
  Pick<IMill, 'speed_range'> & { readonly kind: MillKind };

/**
 * The preset of model `id`; undefined for "Other grinder" and any id the list
 * does not know, whose scale stays free text as before.
 */
export function modelPreset(id: string | undefined): MillPreset | undefined {
  const model = MILL_MODELS.find((candidate) => candidate.id === id);
  if (!model) {
    return undefined;
  }
  return {
    name: model.name,
    model: model.id,
    kind: model.kind,
    grind_scale: { ...model.scale },
    has_adjustable_speed: model.speed !== undefined,
    has_timer: model.timer,
    ...(model.speed ? { speed_range: { ...model.speed } } : {}),
  };
}
