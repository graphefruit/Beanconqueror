import {
  FilterSheetModel,
  FilterState,
} from '../../components/ui/filter-sheet/filter-sheet.component';
import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import { AppText } from '../../interfaces/i18n/appText';
import {
  DEFAULT_LIST_STATE,
  ListSort,
  orderKey,
  PreparationListState,
  showKey,
  styleKey,
} from '../../stores/preparations/preparation-list-rules';

const SORTS: readonly ListSort[] = ['lastUsed', 'name', 'style', 'brews'];
const STYLES: readonly PREPARATION_STYLE_TYPE[] = [
  PREPARATION_STYLE_TYPE.POUR_OVER,
  PREPARATION_STYLE_TYPE.ESPRESSO,
  PREPARATION_STYLE_TYPE.FULL_IMMERSION,
  PREPARATION_STYLE_TYPE.PERCOLATION,
];

/**
 * What the sheet "Sort and filter" offers: the archive with its count where the settings
 * show it (`archived`), and the methods that would show, counted by `result`.
 */
export function filterModel(
  t: AppText,
  archived: number | undefined,
  result: (state: PreparationListState) => string,
): FilterSheetModel {
  return {
    sorts: SORTS.map((sort) => ({
      value: sort,
      label: t(`PREPARATION_LIST_SORT_${sort.toUpperCase()}`),
    })),
    orders: (sort) => [
      t(orderKey(sort as ListSort, false)),
      t(orderKey(sort as ListSort, true)),
    ],
    only:
      archived === undefined
        ? []
        : [
            {
              value: 'archive',
              label: t(showKey('archive')),
              count: archived,
            },
          ],
    groups: [
      {
        title: t('PREPARATION_LIST_STYLES'),
        options: STYLES.map((style) => ({
          value: style,
          label: t(styleKey(style)),
        })),
      },
    ],
    result: (chosen) => result(fromFilterState(chosen)),
  };
}

/** The state of the list as its sheet shows it. */
export function toFilterState(state: PreparationListState): FilterState {
  return {
    sort: state.sort,
    reversed: state.reversed,
    only: state.show === 'archive' ? ['archive'] : [],
    picked: state.styles,
  };
}

/** The sheet sets only the values the list offered it. */
export function fromFilterState(state: FilterState): PreparationListState {
  return {
    ...DEFAULT_LIST_STATE,
    sort: state.sort as ListSort,
    reversed: state.reversed,
    show: state.only.includes('archive') ? 'archive' : 'active',
    styles: state.picked as PREPARATION_STYLE_TYPE[],
  };
}
