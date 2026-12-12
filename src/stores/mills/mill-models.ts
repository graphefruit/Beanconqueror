import { IGrindScale, IMill } from '../../interfaces/mill/iMill';

/**
 * Grinder models the grinder form offers, offline. A model fills in name,
 * scale, speed and timer; the user can change all of it. `source` is where
 * the values come from; `checked` only when the scale was found in what the
 * maker publishes (manual, product or grind-setting page), not in reviews
 * or shops. For turns the count of turns is an upper bound, so no setting a
 * grinder reaches is refused. Names are proper names: never translated.
 */

export type MillKind = 'hand' | 'electric';

export interface MillModel {
  readonly id: string;
  /** For the groups of the model sheet; the name starts with it. */
  readonly maker: string;
  readonly name: string;
  readonly kind: MillKind;
  readonly scale: Readonly<IGrindScale>;
  /** Revolutions per minute, for grinders with an adjustable speed. */
  readonly speed?: Readonly<{ min: number; max: number; step: number }>;
  readonly timer: boolean;
  /** Where the values come from, a web address. */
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

interface Extra {
  readonly timer?: boolean;
  readonly speed?: { min: number; max: number; step: number };
  readonly checked?: boolean;
}

type Row = [
  id: string,
  maker: string,
  model: string,
  kind: MillKind,
  scale: IGrindScale,
  source: string,
  extra?: Extra,
];

const ONE_Z = 'https://1zpresso.coffee/grindsetting';
const TIMEMORE_C =
  'https://cdn.shopify.com/s/files/1/0406/3343/4269/files/Timemore_C2_C3_Bedienungsanleitung.pdf';

// One model per line reads as a table.
// prettier-ignore
const ROWS: Row[] = [
  ['comandante-c40', 'Comandante', 'C40 MK4', 'hand', clicks(0, 40), 'https://comandantegrinder.com'],
  ['comandante-c40-rc', 'Comandante', 'C40 MK4 Red Clix', 'hand', clicks(0, 80, true), 'https://kaffeemacher.de/en/products/comandante-red-clix'],
  ['1zpresso-j-max', '1Zpresso', 'J-Max', 'hand', turns(5, 9, 10), 'https://1zpresso.coffee/jp/manual-jmax-en', { checked: true }],
  ['1zpresso-jx-pro', '1Zpresso', 'JX-Pro', 'hand', turns(4, 10, 4), ONE_Z],
  ['1zpresso-k-ultra', '1Zpresso', 'K-Ultra', 'hand', turns(3, 10, 10), 'https://1zpresso.coffee/manual-kultra-en/', { checked: true }],
  ['1zpresso-k-max', '1Zpresso', 'K-Max', 'hand', turns(3, 9, 10), ONE_Z, { checked: true }],
  ['1zpresso-zp6', '1Zpresso', 'ZP6 Special', 'hand', turns(3, 9, 10), 'https://1zpresso.coffee/zp6', { checked: true }],
  ['1zpresso-q2', '1Zpresso', 'Q2', 'hand', turns(3, 10, 3), 'https://1zpresso.coffee/manual-q-en/', { checked: true }],
  ['timemore-c2', 'Timemore', 'Chestnut C2', 'hand', clicks(0, 36), TIMEMORE_C, { checked: true }],
  ['timemore-c3', 'Timemore', 'Chestnut C3', 'hand', clicks(0, 36), TIMEMORE_C],
  ['timemore-c3-esp', 'Timemore', 'Chestnut C3 ESP', 'hand', turns(3, 10, 3), 'https://www.brewcoffeehome.com/?p=14952'],
  ['kingrinder-k4', 'Kingrinder', 'K4', 'hand', clicks(0, 240), 'https://kingrinder.com'],
  ['kingrinder-k6', 'Kingrinder', 'K6', 'hand', clicks(0, 240), 'https://frontdeskreview.com/product/coffee-grinders/kingrinder-k6/'],
  ['kinu-m47', 'Kinu', 'M47 Classic', 'hand', turns(7, 10, 5), 'https://cdn.shopify.com/s/files/1/1656/1527/files/Kinu_M47_Classic_User_Guide.pdf'],
  ['niche-zero', 'Niche', 'Zero', 'electric', dial(0, 50, 0.5), 'https://www.nichecoffee.co.uk/blogs/exploring-coffee/the-ultimate-grind-size-guide-for-niche-grinders'],
  ['niche-duo', 'Niche', 'Duo', 'electric', dial(0, 50, 0.5), 'https://www.nichecoffee.co.uk/blogs/exploring-coffee/the-ultimate-grind-size-guide-for-niche-grinders'],
  ['df64', 'Turin', 'DF64 Gen 2', 'electric', dial(0, 90, 1), 'https://turinsgrinders.com'],
  ['df64v', 'Turin', 'DF64V', 'electric', dial(0, 90, 1), 'https://turinsgrinders.com', { speed: rpm(600, 1400) }],
  ['df83v', 'Turin', 'DF83V', 'electric', dial(0, 90, 1), 'https://turinsgrinders.com', { speed: rpm(600, 1500) }],
  ['df54', 'Turin', 'DF54', 'electric', dial(0, 90, 1), 'https://turinsgrinders.com'],
  ['lagom-p64', 'Option-O', 'Lagom P64', 'electric', dial(0, 100, 1), 'https://optionocoffee.com', { speed: rpm(300, 1200) }],
  ['lagom-mini', 'Option-O', 'Lagom Mini', 'electric', dial(0, 100, 1), 'https://optionocoffee.com'],
  ['mahlkoenig-ek43', 'Mahlkönig', 'EK43', 'electric', dial(0, 16, 0.1), 'https://mahlkoenig.com'],
  ['mahlkoenig-x54', 'Mahlkönig', 'X54', 'electric', dial(1, 35, 0.1), 'https://www.manualslib.com/manual/2575283/Mahlkonig-X54.html', { timer: true, checked: true }],
  ['mahlkoenig-e65s', 'Mahlkönig', 'E65S', 'electric', dial(0, 100, 1), 'https://mahlkoenig.com', { timer: true }],
  ['eureka-mignon-specialita', 'Eureka', 'Mignon Specialità', 'electric', dial(0, 100, 1), 'https://eureka.co.it', { timer: true }],
  ['eureka-mignon-zero', 'Eureka', 'Mignon Zero', 'electric', dial(0, 100, 1), 'https://eureka.co.it', { timer: true }],
  ['baratza-encore', 'Baratza', 'Encore', 'electric', clicks(1, 40), 'https://baratza.com'],
  ['baratza-encore-esp', 'Baratza', 'Encore ESP', 'electric', clicks(1, 40), 'https://cdn.shopify.com/s/files/1/1656/1527/files/manual-encore-esp-v1-0-en.pdf', { checked: true }],
  ['baratza-virtuoso-plus', 'Baratza', 'Virtuoso+', 'electric', clicks(1, 40), 'https://baratza.com', { timer: true }],
  ['wilfa-uniform', 'Wilfa', 'Uniform', 'electric', clicks(1, 41), 'https://www.coffeecircle.com/en/e/espresso-grinders-test'],
  ['graef-cm800', 'Graef', 'CM 800', 'electric', clicks(1, 40), 'https://graef.de'],
  ['sage-smart-grinder-pro', 'Sage', 'Smart Grinder Pro', 'electric', clicks(1, 60), 'https://sageappliances.com/eu/en/products/coffee/bcg820.html', { timer: true, checked: true }],
  ['timemore-sculptor-064s', 'Timemore', 'Sculptor 064S', 'electric', dial(0, 100, 1), 'https://timemore.com', { speed: rpm(600, 1500) }],
  ['timemore-sculptor-078', 'Timemore', 'Sculptor 078', 'electric', dial(0, 100, 1), 'https://timemore.com', { speed: rpm(500, 1500) }],
  ['zerno-z1', 'Zerno', 'Z1', 'electric', dial(0, 100, 1), 'https://zerno.co', { speed: rpm(300, 1800) }],
  ['weber-eg-1', 'Weber Workshops', 'EG-1', 'electric', dial(0, 100, 1), 'https://weberworkshops.com', { speed: rpm(200, 1500) }],
  ['bookoo-motto-80', 'Bookoo', 'Motto 80', 'electric', { kind: 'micron', step: 1, min: 0, max: 1000 }, 'https://sigmacoffee.co.uk/products/bookoo-motto80', { speed: rpm(300, 1500) }],
];

export const MILL_MODELS: readonly MillModel[] = ROWS.map(
  ([id, maker, model, kind, scale, source, extra = {}]) => ({
    id,
    maker,
    name: `${maker} ${model}`,
    kind,
    scale,
    ...(extra.speed ? { speed: extra.speed } : {}),
    timer: extra.timer ?? false,
    source,
    checked: extra.checked ?? false,
  }),
);

/** Without accents; "ä" also as "ae", so "mahlkoenig" finds Mahlkönig. */
function foldings(text: string): string[] {
  const lower = text.toLowerCase();
  const spelled = lower
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss');
  return [...new Set([lower, spelled])].map((variant) =>
    variant.normalize('NFD').replace(/\p{Diacritic}/gu, ''),
  );
}

function startsAWord(name: string, wanted: string): boolean {
  let at = name.indexOf(wanted);
  while (at >= 0) {
    if (at === 0 || /[\s\-(]/.test(name[at - 1])) {
      return true;
    }
    at = name.indexOf(wanted, at + 1);
  }
  return false;
}

const BY_MAKER = [...MILL_MODELS].sort((a, b) =>
  (a.maker + '\u0000' + a.name).localeCompare(
    b.maker + '\u0000' + b.name,
    'en',
  ),
);

/**
 * The models of the model sheet, by maker and name: all for an empty query,
 * else those whose name has a word starting with `query`, ignoring case and
 * accents ("Com", "ek", "mahlkonig", "mahlkoenig").
 */
export function modelMatches(query: string): MillModel[] {
  return BY_MAKER.filter((model) => nameMatches(model.name, query));
}

/**
 * Whether a word of `name` starts with `query`, ignoring case and accents
 * ("mahlkoenig" finds Mahlkönig); an empty query matches every name.
 */
export function nameMatches(name: string, query: string): boolean {
  const wanted = foldings(query.trim())[0];
  return (
    wanted === '' ||
    foldings(name).some((variant) => startsAWord(variant, wanted))
  );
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
