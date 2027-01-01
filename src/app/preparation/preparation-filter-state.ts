import { FilterState } from '../../components/ui/filter-sheet/filter-sheet.component';
import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import {
  DEFAULT_LIST_STATE,
  ListSort,
  PreparationListState,
} from '../../stores/preparations/preparation-list-rules';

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
