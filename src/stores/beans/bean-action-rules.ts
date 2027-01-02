import { SHARE_ICON } from '../../components/ui/share-icon';
import { BEAN_ACTION } from '../../enums/beans/beanAction';
import { IBean } from '../../interfaces/bean/iBean';
import { DeepReadonly } from '../core/read-only';
import { sheetGroups, SheetOrder } from '../core/sheet-order';
import { isFrozen, isScannedBean } from './bean-rules';

/** Brewing with a bean, the choice "Share …", the page of the bags, their brews and what joins or parts them have no role of the old menu. */
export type BeanRole =
  | BEAN_ACTION
  | 'BREW'
  | 'SHARE_CHOICE'
  | 'JOIN'
  | 'TAKE_OUT'
  | 'SEPARATE'
  | 'PACKS'
  | 'PACK_BREWS';

/** An action of a bean card or of its sheet "More actions". */
export interface BeanActionEntry {
  readonly role: BeanRole;
  readonly translationKey: string;
  readonly icon: string;
  /** Shown at the end of the row: the brews. */
  readonly count?: number;
  /** Drawn as a destructive action. */
  readonly danger?: true;
}

type MenuBean = Pick<
  DeepReadonly<IBean>,
  | 'finished'
  | 'favourite'
  | 'frozenId'
  | 'qr_code'
  | 'attachments'
  | 'frozenDate'
  | 'unfrozenDate'
>;

/** What the sheet of a bean depends on besides the bean. */
export interface BeanMenuContext {
  readonly freezeEnabled: boolean;
  /** Whether the bean has a brew that can be repeated. */
  readonly hasActiveBrews: boolean;
  readonly brews: number;
  /** Opened for a portion of a bag, whose row has no heart: it sets that of its bag. */
  readonly portion?: boolean;
  /** One of several bags of a coffee that share a card. */
  readonly packed?: boolean;
  /** There are bags it can be joined with. */
  readonly joinable?: boolean;
  /** Opened in the details, whose head edits. */
  readonly inDetail?: boolean;
}

const A = BEAN_ACTION;

function entry(
  role: BeanRole,
  translationKey: string,
  icon: string,
): BeanActionEntry {
  return { role, translationKey, icon };
}

const EDIT = entry(A.EDIT, 'EDIT', 'create-outline');
/**
 * Brings the bean `uuid` into view in the list, with its card open when it
 * was just bought; returns how to show it where the list hides it.
 */
export type ShowBean = (
  uuid: string,
  isBought?: boolean,
) => (() => void) | undefined;

const REBUY = entry(
  A.REPEAT,
  'BEAN_ACTION_REBUY',
  'beanconqueror-nodo-shopping-bag-plus',
);
const BREW = entry('BREW', 'BEAN_ACTION_BREW', 'beanconqueror-nodo-coffee');
const FREEZE = entry(
  A.FREEZE,
  'BEAN_ACTION_FREEZE',
  'beanconqueror-nodo-snowflake',
);
const UNFREEZE = entry(
  A.UNFREEZE,
  'BEAN_ACTION_THAW',
  'beanconqueror-iconoven-thaw',
);
const JOIN = entry(
  'JOIN',
  'BEAN_PACK_JOIN_ANOTHER',
  'beanconqueror-nodo-layers',
);
const UNARCHIVE = entry(A.UNARCHIVE, 'BEANS_UNARCHIVE', 'arrow-undo-outline');

/** Whether a bean is brewed with: any not archived, a frozen one too. */
export function brewable(bean: Pick<MenuBean, 'finished'>): boolean {
  // Straight from the freezer as well, which the bean age allows for.
  return bean.finished !== true;
}

/**
 * The main action of a bean: taking an archived one back, thawing a frozen
 * one where freezing is on, else brewing with it.
 */
export function mainAction(
  bean: MenuBean,
  freezeEnabled: boolean,
): BeanActionEntry {
  if (bean.finished === true) {
    return UNARCHIVE;
  }
  return freezeEnabled && isFrozen(bean) ? UNFREEZE : BREW;
}

/**
 * The keys at the foot of the details: the main action, and beside it buying the bean again,
 * or for a frozen one brewing with it straight away. An archived bean is only taken back,
 * and a frozen one only brewed with where nothing is thawed.
 */
export function detailKeys(
  bean: MenuBean,
  freezeEnabled: boolean,
): { readonly main: BeanActionEntry; readonly beside?: BeanActionEntry } {
  const main = mainAction(bean, freezeEnabled);
  if (main === UNFREEZE) {
    return { main, beside: BREW };
  }
  return main === BREW && !isFrozen(bean) ? { main, beside: REBUY } : { main };
}

/** The keys at the foot of the page of several bags: with one to brew with, that is red. */
export function packPageKeys(canBrew: boolean): {
  readonly main: BeanActionEntry;
  readonly beside?: BeanActionEntry;
} {
  return canBrew ? { main: BREW, beside: REBUY } : { main: REBUY };
}

/** A key of an opened card, as `app-card-actions` takes it. */
export interface BeanKey {
  readonly id: BeanRole;
  readonly label: string;
  readonly icon?: string;
  readonly iconOnly?: true;
  readonly primary?: true;
}

/** To the page of the bags, or of the portions of one. */
const ALL_BAGS: BeanKey = { id: 'PACKS', label: 'DETAIL_ALL' };

/**
 * The keys of an opened card before its "…": buying the bean again, in red the main action
 * of its state, and editing as a symbol. The card of a bag of `portions` only buys it again
 * and leads to all of them, as each portion has its own. Deleting never has a place of its own.
 */
export function beanKeys(
  bean: MenuBean,
  freezeEnabled: boolean,
  portions = false,
): BeanKey[] {
  const main = mainAction(bean, freezeEnabled);
  const rebuy: BeanKey = {
    id: REBUY.role,
    label: REBUY.translationKey,
    icon: REBUY.icon,
  };
  return portions
    ? [rebuy, ALL_BAGS]
    : [
        rebuy,
        { id: main.role, label: main.translationKey, primary: true },
        {
          id: EDIT.role,
          label: EDIT.translationKey,
          icon: 'pencil-outline',
          iconOnly: true,
        },
      ];
}

/**
 * The keys of the opened card of several bags of one coffee: each bag has its main action in
 * its row, so buying one again is red only once all of them are `used` up or archived.
 */
export function packKeys(used: boolean): BeanKey[] {
  return [
    {
      id: REBUY.role,
      label: REBUY.translationKey,
      icon: REBUY.icon,
      ...(used ? { primary: true } : {}),
    },
    ALL_BAGS,
  ];
}

/**
 * The sheet of "…" on that card, and on the page of the bags (`inDetail`), where a bag in
 * no group is not separated.
 */
export function packsMenu({
  inDetail = false,
  grouped = true,
  joinable = false,
} = {}): BeanActionEntry[][] {
  return [
    [
      ...(inDetail ? [] : [entry('PACKS', 'DETAIL_ALL', 'list-outline')]),
      REBUY,
      ...(joinable ? [JOIN] : []),
    ],
    ...(grouped
      ? [
          [
            {
              ...entry('SEPARATE', 'BEAN_PACK_SEPARATE', 'unlink-outline'),
              danger: true as const,
            },
          ],
        ]
      : []),
  ];
}

/** The main action of each state first, the rest by use. */
const BEAN_SHEET: SheetOrder<BeanRole> = {
  head: [A.DETAIL, A.EDIT],
  byUse: [
    A.UNARCHIVE,
    A.UNFREEZE,
    'BREW',
    A.REPEAT_LAST_OR_BEST_BREW,
    A.FREEZE,
    A.REPEAT,
    A.SHOW_BREWS,
    A.PHOTO_GALLERY,
    A.CUPPING,
    A.REFRESH_DATA_FROM_QR_CODE,
    A.TOGGLE_FAVOURITE,
    'TAKE_OUT',
    'JOIN',
    'SHARE_CHOICE',
  ],
  end: [A.BEANS_CONSUMED, A.DELETE],
};

/**
 * The sheet "More actions" of "…" and of a long press on a bean card, in the
 * order every sheet of an object follows (`sheetGroups`). The favourite is
 * the heart of the card, except on a portion of a bag; sharing is one entry
 * that opens `beanShareMenu`. Nothing else of the former menu falls away;
 * "Repeat" is "Buy again" now. In the details (`inDetail`) their head edits,
 * so details and editing fall away.
 */
export function beanMenu(
  bean: MenuBean,
  context: BeanMenuContext,
): BeanActionEntry[][] {
  const frozen = isFrozen(bean);
  const freezing = context.freezeEnabled;
  const rows: [BeanActionEntry, boolean][] = [
    [entry(A.DETAIL, 'DETAIL_ALL', 'list-outline'), context.inDetail !== true],
    [EDIT, context.inDetail !== true],
    [BREW, brewable(bean)],
    [REBUY, true],
    [
      entry(A.REPEAT_LAST_OR_BEST_BREW, 'REPEAT_LAST_BREW', 'repeat-outline'),
      context.hasActiveBrews,
    ],
    [
      {
        // Named as in the details of the bean.
        ...entry(A.SHOW_BREWS, 'BEAN_DETAIL_BREWS', 'reorder-three-outline'),
        count: context.brews,
      },
      context.brews > 0,
    ],
    [
      entry(
        A.CUPPING,
        'POPOVER_BREWS_OPTION_CUPPING',
        'beanconqueror-nodo-chart-radar',
      ),
      true,
    ],
    [FREEZE, freezing && !frozen],
    [UNFREEZE, freezing && frozen],
    [
      entry(
        A.REFRESH_DATA_FROM_QR_CODE,
        'POPOVER_QR_CODE_REFRESH',
        'refresh-outline',
      ),
      isScannedBean(bean),
    ],
    [
      entry(
        A.TOGGLE_FAVOURITE,
        'POPOVER_BREWS_OPTION_TOGGLE_FAVOURITE',
        bean.favourite ? 'heart' : 'heart-outline',
      ),
      context.portion === true,
    ],
    [
      entry(
        A.PHOTO_GALLERY,
        'POPOVER_BREWS_OPTION_PHOTO_GALLERY',
        'images-outline',
      ),
      bean.attachments.length > 0,
    ],
    [
      entry('TAKE_OUT', 'BEAN_PACK_TAKE_OUT', 'unlink-outline'),
      context.packed === true,
    ],
    // A portion goes with its whole bag, which has a way of its own.
    [JOIN, context.joinable === true && !context.packed && !context.portion],
    [entry('SHARE_CHOICE', 'BEAN_ACTION_SHARE', SHARE_ICON), true],
    [UNARCHIVE, bean.finished === true],
    [
      entry(A.BEANS_CONSUMED, 'BEANS_CONSUMED', 'archive-outline'),
      bean.finished === false,
    ],
    [{ ...entry(A.DELETE, 'DELETE', 'trash-outline'), danger: true }, true],
  ];
  return sheetGroups(
    rows.filter(([, shown]) => shown).map(([action]) => action),
    BEAN_SHEET,
  );
}

/**
 * The choice of "Share …" on a bean: as a link, as a picture, as a code
 * for a QR code or an NFC tag, and its frozen id where it has one.
 */
export function beanShareMenu(
  bean: Pick<MenuBean, 'frozenId'>,
): BeanActionEntry[] {
  return [
    entry(A.SHARE, 'SHARE_BEAN_URL', SHARE_ICON),
    entry(A.SHARE_IMAGE, 'SHARE_CARD.MENU', 'image-outline'),
    entry(
      A.GENERATE_INTERNAL_SHARE_CODE,
      'POPOVER_BEAN_OPTION_GENERATE_INTERNAL_SHARE_CODE',
      'qr-code-outline',
    ),
    ...(bean.frozenId
      ? [entry(A.COPY_FROZEN_ID, 'POPOVER_COPY_FROZEN_ID', 'copy-outline')]
      : []),
  ];
}

interface RepeatableBrew {
  best_brew: boolean;
  config: { unix_timestamp: number };
}

/**
 * Which brew "repeat a brew" takes from the brews of a bean that can be
 * repeated: the latest one and, when best brews are switched on and there is
 * one, the latest best one. Undefined without brews.
 */
export function pickRepeatBrew<T extends RepeatableBrew>(
  activeBrews: readonly T[],
  bestBrewEnabled: boolean,
): { latest: T; best: T | undefined } | undefined {
  if (activeBrews.length === 0) {
    return undefined;
  }
  // The comparison of UIBrewHelper.sortBrews, so that brews without a
  // timestamp end up where they do in the lists of brews.
  const sorted = [...activeBrews].sort((obj1, obj2) => {
    if (obj1.config.unix_timestamp < obj2.config.unix_timestamp) {
      return 1;
    }
    if (obj1.config.unix_timestamp > obj2.config.unix_timestamp) {
      return -1;
    }

    return 0;
  });
  return {
    latest: sorted[0],
    best: bestBrewEnabled
      ? sorted.find((brew) => brew.best_brew === true)
      : undefined,
  };
}

/** Six random hex digits, upper case. */
export function randomShareCode(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) =>
    (byte % 16).toString(16),
  )
    .join('')
    .toUpperCase();
}

/**
 * The code a bean gets for its QR code and NFC tag: one that none of the
 * `beans` has yet.
 */
export function newShareCode(
  beans: readonly Pick<DeepReadonly<IBean>, 'internal_share_code'>[],
  random: () => string = randomShareCode,
): string {
  const taken = new Set(beans.map((bean) => bean.internal_share_code));
  let code: string;
  do {
    code = random();
  } while (taken.has(code));
  return code;
}
