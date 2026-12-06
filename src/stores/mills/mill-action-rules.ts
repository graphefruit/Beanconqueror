import { MILL_ACTION } from '../../enums/mills/millActions';
import { IMill } from '../../interfaces/mill/iMill';
import { DeepReadonly } from '../core/read-only';

/** An action of a grinder card or of the grinder detail. */
export interface MillActionEntry {
  role: MILL_ACTION;
  translationKey: string;
  icon: string;
  /** Shown after the label: the brews of "Brews · 12". */
  count?: number;
}

const EDIT: MillActionEntry = {
  role: MILL_ACTION.EDIT,
  translationKey: 'EDIT',
  icon: 'beanconqueror-edit',
};

/**
 * The bar of an opened grinder card, before its "…": edit and details, the
 * same places for every card. Deleting never has a fixed place.
 */
export const MILL_CARD_BAR: readonly MillActionEntry[] = [
  EDIT,
  {
    role: MILL_ACTION.DETAIL,
    translationKey: 'DETAIL',
    icon: 'beanconqueror-detail',
  },
];

/** What the menu of a grinder depends on besides the grinder. */
export interface MillMenuContext {
  readonly brews: number;
  /** Merging is offered: the grinder is current, and another one is. */
  readonly merge?: boolean;
  /** Burrs can be split off, or the archived grinder was merged. */
  readonly split?: boolean;
  /** The archived grinder was merged; it comes back by splitting only. */
  readonly merged?: boolean;
}

/**
 * The "…" menu of a grinder card or of the grinder detail, in the order
 * shown.
 */
export function millActions(
  mill: Pick<DeepReadonly<IMill>, 'finished'>,
  context: MillMenuContext,
): MillActionEntry[] {
  const A = MILL_ACTION;
  const entries: [MillActionEntry, boolean][] = [
    [
      {
        role: A.SHOW_BREWS,
        translationKey: 'POPOVER_SHOW_BREWS',
        icon: 'beanconqueror-brew',
        count: context.brews,
      },
      context.brews > 0,
    ],
    [
      {
        role: A.ARCHIVE,
        translationKey: 'ARCHIVE',
        icon: 'beanconqueror-finished',
      },
      mill.finished === false,
    ],
    [
      {
        role: A.UNARCHIVE,
        translationKey: 'MILL_UNARCHIVE',
        icon: 'beanconqueror-unfinish',
      },
      mill.finished === true && context.merged !== true,
    ],
    [
      {
        role: A.SPLIT,
        translationKey: 'MILL_SPLIT',
        icon: 'git-branch-outline',
      },
      context.split === true,
    ],
    [
      {
        role: A.MERGE,
        translationKey: 'MILL_MERGE',
        icon: 'git-merge-outline',
      },
      mill.finished === false && context.merge === true,
    ],
    [
      {
        role: A.DELETE,
        translationKey: 'DELETE',
        icon: 'beanconqueror-delete',
      },
      true,
    ],
  ];
  return entries.filter(([, shown]) => shown).map(([entry]) => entry);
}
