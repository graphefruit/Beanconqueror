import { BREW_ACTION } from '../../enums/brews/brewAction';
import { IBrew } from '../../interfaces/brew/iBrew';
import { ISettings } from '../../interfaces/settings/iSettings';
import { DeepReadonly } from '../core/read-only';
import { sheetGroups, SheetOrder } from '../core/sheet-order';

const A = BREW_ACTION;

/** An entry of the menu of a brew card or a shot card. */
export interface BrewActionEntry {
  role: BREW_ACTION;
  translationKey: string;
  icon: string;
}

export type MenuBrew = Pick<
  DeepReadonly<IBrew>,
  | 'favourite'
  | 'best_brew'
  | 'flow_profile'
  | 'attachments'
  | 'coordinates'
  | 'customInformation'
>;

export type BrewActionSettings = Pick<
  ISettings,
  | 'fast_brew_repeat'
  | 'best_brew'
  | 'track_brew_coordinates'
  | 'visualizer_active'
  | 'visualizer_upload_automatic'
  | 'visualizer_username'
  | 'visualizer_password'
>;

type Entry = [BREW_ACTION, string, string, boolean?];

function shown(entries: Entry[]): BrewActionEntry[] {
  return entries
    .filter(([, , , visible]) => visible !== false)
    .map(([role, translationKey, icon]) => ({ role, translationKey, icon }));
}

/** The graph, the two Visualizer entries and deleting, which both cards offer. */
function sharedEntries(
  brew: Pick<MenuBrew, 'flow_profile' | 'customInformation'>,
  settings: BrewActionSettings,
): Record<'graph' | 'upload' | 'showUploaded' | 'delete', Entry> {
  const hasFlowProfile = !!brew.flow_profile && brew.flow_profile.length > 0;
  const hasVisualizerId = !!brew.customInformation?.visualizer_id;
  return {
    graph: [
      A.SHOW_GRAPH,
      'SHOW_GRAPH',
      'analytics-outline',
      !!brew.flow_profile,
    ],
    upload: [
      A.VISUALIZER,
      'MANUAL_EXPORT_TO_VISUALIZER',
      'beanconqueror-visualizer',
      hasFlowProfile &&
        settings.visualizer_active &&
        settings.visualizer_upload_automatic === false &&
        !!settings.visualizer_username &&
        !!settings.visualizer_password &&
        !hasVisualizerId,
    ],
    showUploaded: [
      A.SHOW_VISUALIZER,
      'SHOW_VISUALIZER',
      'beanconqueror-visualizer-logo',
      hasVisualizerId,
    ],
    delete: [A.DELETE, 'POPOVER_BREWS_OPTION_DELETE', 'beanconqueror-delete'],
  };
}

/**
 * The menu of a brew card: the entries it offers for `brew`, in the order
 * they are shown. `ratingVisible` says whether the rating field is switched
 * on for the preparation of the brew.
 */
export function brewActions(
  brew: MenuBrew,
  context: {
    settings: BrewActionSettings;
    ratingVisible: boolean;
    archived: boolean;
  },
): BrewActionEntry[] {
  const { settings } = context;
  const shared = sharedEntries(brew, settings);
  const latitude = brew.coordinates.latitude;
  return shown([
    [A.REPEAT, 'POPOVER_BREWS_OPTION_REPEAT', 'beanconqueror-repeat'],
    [
      A.FAST_REPEAT,
      'POPOVER_BREWS_OPTION_FAST_REPEAT',
      'beanconqueror-fast-repeat',
      settings.fast_brew_repeat && !context.archived,
    ],
    [
      A.TOGGLE_FAVOURITE,
      'POPOVER_BREWS_OPTION_TOGGLE_FAVOURITE',
      brew.favourite ? 'heart' : 'heart-outline',
    ],
    [
      A.TOGGLE_BEST_BREW,
      'POPOVER_BEST_BREW',
      brew.best_brew ? 'trophy' : 'trophy-outline',
      settings.best_brew,
    ],
    [A.DETAIL, 'POPOVER_BREWS_OPTION_DETAIL', 'beanconqueror-detail'],
    [A.EDIT, 'POPOVER_BREWS_OPTION_EDIT', 'beanconqueror-edit'],
    [
      A.RATING,
      'BREW_DATA_RATING',
      'beanconqueror-brew-rating-empty',
      context.ratingVisible,
    ],
    [A.CUPPING, 'POPOVER_BREWS_OPTION_CUPPING', 'beanconqueror-cupping'],
    [A.SHARE, 'SHARE_CARD.MENU', 'share-social-outline'],
    [
      A.SHOW_MAP_COORDINATES,
      'POPOVER_BREWS_OPTION_MAP_COORDINATES',
      'beanconqueror-map',
      settings.track_brew_coordinates &&
        latitude !== undefined &&
        latitude !== null &&
        latitude !== 0,
    ],
    [
      A.PHOTO_GALLERY,
      'POPOVER_BREWS_OPTION_PHOTO_GALLERY',
      'beanconqueror-photo-gallery',
      brew.attachments.length > 0,
    ],
    shared.upload,
    shared.showUploaded,
    shared.graph,
    shared.delete,
  ]);
}

/** The menu of a shot card of the barista mode, in the order it is shown. */
export function shotActions(
  shot: Pick<MenuBrew, 'flow_profile' | 'customInformation'>,
  settings: BrewActionSettings,
): BrewActionEntry[] {
  const shared = sharedEntries(shot, settings);
  return shown([
    shared.graph,
    [
      BREW_ACTION.DOWNLOAD_XLSX,
      'DOWNLOAD_XLSX',
      'download',
      !!shot.flow_profile,
    ],
    shared.upload,
    shared.showUploaded,
    shared.delete,
  ]);
}

/** An entry of the sheet "More actions" of a brew. */
export interface BrewMenuEntry extends BrewActionEntry {
  readonly danger?: true;
}

/** The bar of an opened brew card before its "…" (V5 T1). */
export function brewBar(): BrewActionEntry[] {
  return [
    {
      role: BREW_ACTION.EDIT,
      translationKey: 'EDIT',
      icon: 'pencil-outline',
    },
    {
      role: BREW_ACTION.REPEAT,
      translationKey: 'POPOVER_BREWS_OPTION_REPEAT',
      icon: 'beanconqueror-repeat',
    },
  ];
}

/** Opening and editing head the sheet, under the words of the other sheets. */
const HEAD: readonly BrewActionEntry[] = [
  { role: BREW_ACTION.DETAIL, translationKey: 'DETAIL', icon: 'list-outline' },
  { role: BREW_ACTION.EDIT, translationKey: 'EDIT', icon: 'pencil-outline' },
];

/** Placed by the sheet itself, or the heart of the card. */
const NOT_OWN: readonly BREW_ACTION[] = [
  ...HEAD.map((entry) => entry.role),
  BREW_ACTION.TOGGLE_FAVOURITE,
  BREW_ACTION.DELETE,
];

/** What the details offer for their graph, where the card offers to show it. */
const GRAPH_IN_DETAIL: readonly BrewActionEntry[] = [
  {
    role: BREW_ACTION.CUT_GRAPH,
    translationKey: 'BREW_DETAIL_CUT_GRAPH',
    icon: 'cut-outline',
  },
  {
    role: BREW_ACTION.SHARE_GRAPH,
    translationKey: 'BREW_DETAIL_SHARE_GRAPH',
    icon: 'share-social-outline',
  },
  {
    role: BREW_ACTION.EXPORT_GRAPH,
    translationKey: 'BREW_DETAIL_EXPORT_GRAPH',
    icon: 'download-outline',
  },
];

/** Repeating is the main action of the card; the rest follows by use. */
const BREW_SHEET: SheetOrder<BREW_ACTION> = {
  head: [A.DETAIL, A.EDIT],
  byUse: [
    A.REPEAT,
    A.FAST_REPEAT,
    A.RATING,
    A.TOGGLE_BEST_BREW,
    A.CUPPING,
    A.SHOW_GRAPH,
    A.CUT_GRAPH,
    A.SHARE_GRAPH,
    A.EXPORT_GRAPH,
    A.PHOTO_GALLERY,
    A.SHOW_MAP_COORDINATES,
    A.SHARE,
    A.VISUALIZER,
    A.SHOW_VISUALIZER,
  ],
  end: [A.DELETE],
};

/**
 * The sheet "More actions" of "…" and of a long press on a brew card, in the
 * order every sheet of an object follows (`sheetGroups`). The favourite is
 * the heart of the card, so it is no entry; nothing else falls away. In the
 * details (`inDetail`), whose head edits and which show the graph, details
 * and editing fall away and the graph is cut, shared and exported from here.
 */
export function brewMenu(
  brew: MenuBrew,
  context: Parameters<typeof brewActions>[1] & { readonly inDetail?: boolean },
): BrewMenuEntry[][] {
  const own = brewActions(brew, context)
    .filter((entry) => !NOT_OWN.includes(entry.role))
    .flatMap((entry) =>
      context.inDetail && entry.role === BREW_ACTION.SHOW_GRAPH
        ? GRAPH_IN_DETAIL
        : [entry],
    );
  return sheetGroups<BREW_ACTION, BrewMenuEntry>(
    [
      ...(context.inDetail ? [] : HEAD),
      ...own,
      {
        role: A.DELETE,
        translationKey: 'DELETE',
        icon: 'trash-outline',
        danger: true,
      },
    ],
    BREW_SHEET,
  );
}
