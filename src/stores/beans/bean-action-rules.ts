import moment from 'moment';

import { BEAN_ACTION } from '../../enums/beans/beanAction';
import { IBean } from '../../interfaces/bean/iBean';
import { DeepReadonly } from '../core/read-only';
import { sheetGroups, SheetOrder } from '../core/sheet-order';
import { isFrozen, isScannedBean } from './bean-rules';

/** Brewing with a bean and the choice "Share …" have no role of the old menu. */
export type BeanRole = BEAN_ACTION | 'BREW' | 'SHARE_CHOICE';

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
  /** Opened for a portion of a bag, whose row has no heart of its own. */
  readonly portion?: boolean;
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

const EDIT = entry(A.EDIT, 'EDIT', 'pencil-outline');
const BREW = entry('BREW', 'BEAN_ACTION_BREW', 'cafe-outline');
const FREEZE = entry(A.FREEZE, 'POPOVER_FREEZE_COFFEE_BEAN', 'snow-outline');
const UNFREEZE = entry(
  A.UNFREEZE,
  'POPOVER_UNFREEZE_COFFEE_BEAN',
  'thermometer-outline',
);
const UNARCHIVE = entry(A.UNARCHIVE, 'BEANS_UNARCHIVE', 'arrow-undo-outline');

/**
 * The main action of a bean: taking an archived one back, thawing a frozen
 * one where freezing is on, else brewing with it.
 */
function mainAction(bean: MenuBean, freezeEnabled: boolean): BeanActionEntry {
  if (bean.finished === true) {
    return UNARCHIVE;
  }
  return freezeEnabled && isFrozen(bean) ? UNFREEZE : BREW;
}

/**
 * The bar of an opened card before its "…": edit and the main action, the
 * same places on every card. Deleting never has a place of its own.
 */
export function beanBar(
  bean: MenuBean,
  freezeEnabled: boolean,
): BeanActionEntry[] {
  return [EDIT, mainAction(bean, freezeEnabled)];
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
    [entry(A.DETAIL, 'DETAIL', 'list-outline'), context.inDetail !== true],
    [EDIT, context.inDetail !== true],
    [BREW, bean.finished !== true && !(freezing && frozen)],
    [entry(A.REPEAT, 'BEAN_ACTION_REBUY', 'bag-add-outline'), true],
    [
      entry(
        A.REPEAT_LAST_OR_BEST_BREW,
        'POPOVER_BEANS_OPTION_REPEAT',
        'repeat-outline',
      ),
      context.hasActiveBrews,
    ],
    [
      {
        ...entry(A.SHOW_BREWS, 'POPOVER_SHOW_BREWS', 'reorder-three-outline'),
        count: context.brews,
      },
      context.brews > 0,
    ],
    [
      entry(A.CUPPING, 'POPOVER_BREWS_OPTION_CUPPING', 'beanconqueror-cupping'),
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
    [entry('SHARE_CHOICE', 'BEAN_ACTION_SHARE', 'share-social-outline'), true],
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
    entry(A.SHARE, 'SHARE_BEAN_URL', 'share-social-outline'),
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

/**
 * The roast day of a bean for the head of its sheet, in the date format of
 * the settings; undefined without a day that can be read.
 */
export function beanSheetDay(
  roastingDate: string | null | undefined,
  dateFormat: string,
): string | undefined {
  // Read as the card reads it, so both show a day stored by an older version.
  const day = roastingDate ? moment(roastingDate) : undefined;
  return day?.isValid() ? day.format(dateFormat) : undefined;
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
