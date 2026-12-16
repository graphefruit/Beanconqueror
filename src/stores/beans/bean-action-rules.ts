import { BEAN_ACTION } from '../../enums/beans/beanAction';
import { IBean } from '../../interfaces/bean/iBean';
import { DeepReadonly } from '../core/read-only';
import { isFrozen, isScannedBean } from './bean-rules';

/** Brewing with a bean has no role of the old menu. */
export type BeanRole = BEAN_ACTION | 'BREW';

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

/**
 * The sheet "More actions" of "…" and of a long press on a bean card, in
 * groups (V5 T2): details and editing, then what is done with the bean in
 * the order of the former menu, then archiving or taking back and deleting.
 * Nothing of the former menu falls away; "Repeat" is "Buy again" now. In
 * the details (`inDetail`) their head edits, so the first group falls away.
 */
export function beanMenu(
  bean: MenuBean,
  context: BeanMenuContext,
): BeanActionEntry[][] {
  const frozen = isFrozen(bean);
  const freezing = context.freezeEnabled;
  const rows: [BeanActionEntry, boolean][] = [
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
      entry(A.COPY_FROZEN_ID, 'POPOVER_COPY_FROZEN_ID', 'copy-outline'),
      !!bean.frozenId,
    ],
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
      true,
    ],
    [entry(A.SHARE, 'SHARE_BEAN_URL', 'share-social-outline'), true],
    [entry(A.SHARE_IMAGE, 'SHARE_CARD.MENU', 'image-outline'), true],
    [
      entry(
        A.PHOTO_GALLERY,
        'POPOVER_BREWS_OPTION_PHOTO_GALLERY',
        'images-outline',
      ),
      bean.attachments.length > 0,
    ],
    [
      entry(
        A.GENERATE_INTERNAL_SHARE_CODE,
        'POPOVER_BEAN_OPTION_GENERATE_INTERNAL_SHARE_CODE',
        'qr-code-outline',
      ),
      true,
    ],
  ];
  const end: BeanActionEntry[] = [
    ...(bean.finished === true ? [UNARCHIVE] : []),
    ...(bean.finished === false
      ? [entry(A.BEANS_CONSUMED, 'BEANS_CONSUMED', 'archive-outline')]
      : []),
    { ...entry(A.DELETE, 'DELETE', 'trash-outline'), danger: true },
  ];
  return [
    ...(context.inDetail
      ? []
      : [[entry(A.DETAIL, 'DETAIL', 'list-outline'), EDIT]]),
    rows.filter(([, shown]) => shown).map(([action]) => action),
    end,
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
