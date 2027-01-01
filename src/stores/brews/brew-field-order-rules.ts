/**
 * The order of the brew fields as one list, as pure functions of the stored
 * `brew_order` of the settings or of a preparation. One source for the brew
 * form, the brew details, the field tabs and a preview.
 *
 * The order is stored twice: as the flat list `fields` and in the three parts
 * `before`, `while` and `after` with a number per field, which versions up to
 * 8.x and older backups read and write. Reading prefers the flat list as long
 * as it matches the parts; writing always writes both.
 */

/** The parts of the stored order. */
export type BrewPhase = 'before' | 'while' | 'after';

/**
 * The fields of each part, in the order of the brew form with sections
 * (`BREW_FORM_FIELDS`): it decided between equal numbers, which a move in 8.x
 * (numbers from 0) and a field missing in an old method give.
 */
const PARTS = {
  before: [
    'grind_size',
    'grind_weight',
    'brew_temperature',
    'method_of_preparation',
    'bean_type',
    'mill',
    'mill_speed',
    'mill_feed',
    'mill_timer',
    'pressure_profile',
    'method_of_preparation_tool',
    'water',
    'bean_weight_in',
    'vessel',
  ],
  while: [
    'brew_temperature_time',
    'brew_time',
    'coffee_blooming_time',
    'coffee_first_drip_time',
  ],
  after: [
    'brew_quantity',
    'target_weight',
    'coffee_type',
    'coffee_concentration',
    'rating',
    'note',
    'brew_beverage_quantity',
    'tds',
    'set_custom_brew_time',
    'attachments',
  ],
} as const;

const PHASES: readonly BrewPhase[] = ['before', 'while', 'after'];

/** A field with a place in the order. */
export type BrewOrderField = (typeof PARTS)[BrewPhase][number];

/** Every field, in the order of the parts. */
export const BREW_ORDER_FIELDS: readonly BrewOrderField[] = PHASES.flatMap(
  (phase) => PARTS[phase],
);

const PHASE_OF = new Map<string, BrewPhase>(
  PHASES.flatMap((phase) => PARTS[phase].map((key) => [key, phase] as const)),
);

export function isBrewOrderField(value: unknown): value is BrewOrderField {
  return typeof value === 'string' && PHASE_OF.has(value);
}

/**
 * What a field is about. Only orders the default of a new installation and
 * places the blocks of the brew form before the first measured field; never
 * stored, never shown.
 */
export type BrewFieldTopic =
  'bean' | 'grind' | 'recipe' | 'measured' | 'rating';

export const BREW_FIELD_TOPIC: Readonly<
  Record<BrewOrderField, BrewFieldTopic>
> = {
  bean_type: 'bean',
  bean_weight_in: 'bean',
  method_of_preparation: 'bean',
  mill: 'grind',
  grind_size: 'grind',
  mill_timer: 'grind',
  mill_speed: 'grind',
  mill_feed: 'grind',
  method_of_preparation_tool: 'recipe',
  pressure_profile: 'recipe',
  grind_weight: 'recipe',
  brew_quantity: 'recipe',
  target_weight: 'recipe',
  brew_temperature: 'recipe',
  water: 'recipe',
  vessel: 'recipe',
  coffee_type: 'recipe',
  coffee_concentration: 'recipe',
  brew_time: 'measured',
  coffee_blooming_time: 'measured',
  coffee_first_drip_time: 'measured',
  brew_temperature_time: 'measured',
  brew_beverage_quantity: 'measured',
  tds: 'measured',
  rating: 'rating',
  note: 'rating',
  set_custom_brew_time: 'rating',
  attachments: 'rating',
};

/**
 * The order of a new installation: by topic, in this order within each. The
 * method of preparation stands before the grinder: changing it changes the
 * fields shown, and only those below it move.
 */
export const DEFAULT_BREW_FIELD_ORDER: readonly BrewOrderField[] = [
  'bean_type',
  'bean_weight_in',
  'method_of_preparation',
  'mill',
  'grind_size',
  'mill_timer',
  'mill_speed',
  'mill_feed',
  'method_of_preparation_tool',
  'pressure_profile',
  'grind_weight',
  'brew_quantity',
  'target_weight',
  'brew_temperature',
  'water',
  'vessel',
  'coffee_type',
  'coffee_concentration',
  'brew_time',
  'coffee_blooming_time',
  'coffee_first_drip_time',
  'brew_temperature_time',
  'brew_beverage_quantity',
  'tds',
  'rating',
  'note',
  'set_custom_brew_time',
  'attachments',
];

/** The order as it is stored; anything can be in it after an import. */
export interface StoredBrewOrder {
  readonly before?: unknown;
  readonly while?: unknown;
  readonly after?: unknown;
  readonly fields?: unknown;
}

/** The order as it is written: the flat list and the three parts. */
export interface WrittenBrewOrder {
  fields: BrewOrderField[];
  before: Record<string, number>;
  while: Record<string, number>;
  after: Record<string, number>;
}

/**
 * The fields that are younger than the stored orders, each with the one that it follows where an
 * order does not know it.
 */
const NEWER: Readonly<Partial<Record<BrewOrderField, BrewOrderField>>> = {
  mill_feed: 'mill_speed',
  target_weight: 'brew_quantity',
};
const NEWER_FIELDS = Object.keys(NEWER) as readonly BrewOrderField[];

/** `fields` with each of `newer` right behind the one that it follows, where that is in it. */
function withNewer(
  fields: readonly BrewOrderField[],
  newer: readonly BrewOrderField[],
): BrewOrderField[] {
  return fields
    .filter((key) => !newer.includes(key))
    .flatMap((key) => [key, ...newer.filter((other) => NEWER[other] === key)]);
}

/**
 * A number that is missing or no whole number counts as 0. A newer field without one goes by that
 * of the field it follows.
 */
function numberOf(part: unknown, key: BrewOrderField): number {
  const value =
    part !== null && typeof part === 'object'
      ? (part as Record<string, unknown>)[key]
      : undefined;
  if (Number.isInteger(value)) {
    return value as number;
  }
  const follows = NEWER[key];
  return follows ? numberOf(part, follows) : 0;
}

/** The fields of a part by their numbers; equal numbers keep the part's order. */
function partOrder(order: StoredBrewOrder, phase: BrewPhase): BrewOrderField[] {
  const part = order[phase];
  return [...PARTS[phase]].sort(
    (one, other) => numberOf(part, one) - numberOf(part, other),
  );
}

/** The known entries of a list, each once. */
function knownFields(list: readonly unknown[]): BrewOrderField[] {
  return [...new Set(list.filter(isBrewOrderField))];
}

/**
 * Whether the flat list keeps the order of every part. When 8.x or an older
 * backup changed a part, the flat list no longer does, and the parts win.
 */
function matchesParts(
  fields: readonly BrewOrderField[],
  parts: Readonly<Record<BrewPhase, readonly BrewOrderField[]>>,
): boolean {
  const listed = new Set(fields);
  return PHASES.every((phase) => {
    const inList = fields.filter((key) => PHASE_OF.get(key) === phase);
    const inPart = parts[phase].filter((key) => listed.has(key));
    return inList.every((key, index) => key === inPart[index]);
  });
}

/**
 * All fields in the order to show them: the stored flat list while it is
 * valid, fields it does not know yet at the end, but a newer one behind the
 * field it follows; otherwise the parts one after the other, which is the order of the former sections.
 */
export function readBrewFieldOrder(order: StoredBrewOrder): BrewOrderField[] {
  const parts = {
    before: partOrder(order, 'before'),
    while: partOrder(order, 'while'),
    after: partOrder(order, 'after'),
  };
  const all = PHASES.flatMap((phase) => parts[phase]);
  if (!Array.isArray(order.fields)) {
    return all;
  }
  const stored = knownFields(order.fields);
  if (!matchesParts(stored, parts)) {
    return all;
  }
  const fields = withNewer(
    stored,
    NEWER_FIELDS.filter((key) => !stored.includes(key)),
  );
  const listed = new Set(fields);
  return [...fields, ...all.filter((key) => !listed.has(key))];
}

/**
 * What to store for `fields`: the list with every known field once (missing
 * ones at the end in the order of the parts) and the parts numbered from 1 in
 * the same relative order.
 */
export function writtenBrewOrder(fields: readonly unknown[]): WrittenBrewOrder {
  const known = knownFields(fields);
  const listed = new Set(known);
  const all = [
    ...known,
    ...BREW_ORDER_FIELDS.filter((key) => !listed.has(key)),
  ];
  const written: WrittenBrewOrder = {
    fields: all,
    before: {},
    while: {},
    after: {},
  };
  for (const key of all) {
    const part = written[PHASE_OF.get(key)];
    part[key] = Object.keys(part).length + 1;
  }
  return written;
}

/**
 * Whether one of the stored orders (the settings and every method) holds the
 * flat list already. Until the first is written, a backup is due.
 */
export function flatBrewOrderStored(
  orders: readonly StoredBrewOrder[],
): boolean {
  return orders.some((order) => Array.isArray(order?.fields));
}

/**
 * Whether somebody has sorted the fields. What the app stores by itself is numbered from 1
 * in each part, and so is what its updates have added there; a move in 8.x numbers its part
 * from 0. The flat list comes with a move here, but for that of a new installation.
 */
export function brewFieldsSorted(order: StoredBrewOrder): boolean {
  const isMoved = PHASES.some((phase) =>
    Object.values((order[phase] ?? {}) as object).includes(0),
  );
  const fields = Array.isArray(order.fields) ? knownFields(order.fields) : [];
  // Without the fields that have come since, it still is the one it began with.
  const untouched = DEFAULT_BREW_FIELD_ORDER.filter((key) =>
    fields.includes(key),
  );
  return isMoved || fields.some((key, at) => key !== untouched[at]);
}

/** `fields` with the field at `from` moved to `to`. */
export function movedBrewFields<T>(
  fields: readonly T[],
  from: number,
  to: number,
): T[] {
  const moved = [...fields];
  moved.splice(to, 0, ...moved.splice(from, 1));
  return moved;
}

/**
 * How many of the shown `fields` stand before the blocks of the brew form
 * (machine and devices): all before the first measured one, or all when none
 * is. With the old default that is where "While brewing" began.
 */
export function brewBlocksPlace(fields: readonly string[]): number {
  const measured = fields.findIndex(
    (key) => BREW_FIELD_TOPIC[key as BrewOrderField] === 'measured',
  );
  return measured < 0 ? fields.length : measured;
}

/** The order the settings of a new installation start with. */
export function newInstallBrewOrder(): WrittenBrewOrder {
  return writtenBrewOrder(DEFAULT_BREW_FIELD_ORDER);
}

/**
 * `order` with its listed fields in the order of `listed`: a field the list
 * does not show keeps its place, so moving the shown ones never moves it. Only
 * a newer one stays behind the field it follows: the place written here is
 * where it is found once the list shows it.
 */
export function withUnlistedInPlace(
  order: readonly BrewOrderField[],
  listed: readonly BrewOrderField[],
): BrewOrderField[] {
  const shown = new Set(listed);
  let next = 0;
  const placed = order.map((key) => (shown.has(key) ? listed[next++] : key));
  return withNewer(
    placed,
    NEWER_FIELDS.filter((key) => !shown.has(key)),
  );
}
