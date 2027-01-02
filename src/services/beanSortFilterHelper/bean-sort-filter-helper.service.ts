import { inject, Service } from '@angular/core';

import { ModalController } from '@ionic/angular';

import moment from 'moment/moment';

import { BeanFilterComponent } from '../../app/beans/bean-filter/bean-filter.component';
import { BeanSortComponent } from '../../app/beans/bean-sort/bean-sort.component';
import { storedNumber } from '../../classes/storedFields';
import { BEAN_SORT_AFTER } from '../../enums/beans/beanSortAfter';
import { BEAN_SORT_ORDER } from '../../enums/beans/beanSortOrder';
import type { IBean } from '../../interfaces/bean/iBean';
import { IBeanPageFilter } from '../../interfaces/bean/iBeanPageFilter';
import { IBeanPageSort } from '../../interfaces/bean/iBeanPageSort';
import { beanSearchTexts } from '../../stores/beans/bean-list-rules';
import {
  beanAgeInDays,
  isFrozen,
  isSelfRoasted,
  roastingTypeOf,
  storedTime,
} from '../../stores/beans/bean-rules';
import { isSameRange, noBeanFilter } from '../../stores/beans/bean-sheet-rules';
import { BeanUsageStore } from '../../stores/beans/bean-usage.store';
import { AppClock } from '../../stores/core/app-clock';
import type { DeepReadonly } from '../../stores/core/read-only';
import { asText } from '../../stores/core/stored-entry-fields';
import { UIBeanHelper } from '../uiBeanHelper';
import { UIHelper } from '../uiHelper';
import { foldSearchText } from './fold-search-text';

/** A bean as it is stored, or built from that for older code. */
type StoredBean = DeepReadonly<IBean>;

/** Both ends included; older entries hold some numbers as text, also with a comma. */
function isWithin(stored: unknown, range: IBeanPageFilter['rating']): boolean {
  const value = storedNumber(stored);
  return value >= range.lower && value <= range.upper;
}

@Service()
export class BeanSortFilterHelperService {
  private readonly modalCtrl = inject(ModalController);
  private readonly uiHelper = inject(UIHelper);
  private readonly uiBeanHelper = inject(UIBeanHelper);
  private readonly beanUsageStore = inject(BeanUsageStore);
  private readonly clock = inject(AppClock);

  public async showSort(_sort: IBeanPageSort) {
    const beanSort: IBeanPageSort = this.uiHelper.cloneData(_sort);

    const modal = await this.modalCtrl.create({
      component: BeanSortComponent,
      componentProps: { bean_sort: beanSort },
      id: BeanSortComponent.COMPONENT_ID,
      cssClass: 'popover-actions',
      breakpoints: [0, 0.75, 1],
      initialBreakpoint: 1,
    });
    await modal.present();
    const modalData = await modal.onWillDismiss();
    if (modalData?.data?.bean_sort !== undefined) {
      return modalData.data.bean_sort;
    } else {
      return undefined;
    }
  }

  public async showFilter(_beanFilter: IBeanPageFilter, _segment: string) {
    const beanFilter: IBeanPageFilter = this.uiHelper.cloneData(_beanFilter);

    const modal = await this.modalCtrl.create({
      component: BeanFilterComponent,
      cssClass: 'popover-actions',
      id: BeanFilterComponent.COMPONENT_ID,
      componentProps: { bean_filter: beanFilter, segment: _segment },
      breakpoints: [0, 0.75, 1],
      initialBreakpoint: 1,
    });
    await modal.present();
    const modalData = await modal.onWillDismiss();
    if (
      modalData !== undefined &&
      modalData.data &&
      modalData.data.bean_filter !== undefined
    ) {
      return modalData.data.bean_filter;
    } else {
      return undefined;
    }
  }

  /**
   * The beans given that pass, sorted, as a new list of the same beans: the
   * filters and sorts only read them, so the stored beans need no copy.
   */
  public initializeBeansView<T extends StoredBean>(
    _type: string,
    _beans: readonly T[],
    _searchText: string,
    _sort: IBeanPageSort,
    _filter: IBeanPageFilter,
    maxRating?: number,
  ): T[] {
    let filterBeans = this.manageFilterBeans(_type, [..._beans]);

    filterBeans = this.manageFavourites(_filter, filterBeans);

    filterBeans = this.manageSelfRoasted(_filter, filterBeans);

    filterBeans = this.manageRating(filterBeans, _filter, maxRating);

    filterBeans = this.manageRoastingType(_filter, filterBeans);

    filterBeans = this.manageRoastRange(filterBeans, _filter);

    filterBeans = this.manageRoaster(_filter, filterBeans);

    filterBeans = this.manageRoastingDateStart(_filter, filterBeans);

    filterBeans = this.manageRoastingDateEnd(_filter, filterBeans);

    // Skip if something is unkown, because no filter is active then
    filterBeans = this.manageSort(_sort, filterBeans);

    filterBeans = this.manageSearchText(_searchText, filterBeans);

    return filterBeans;
  }
  private manageFilterBeans<T extends StoredBean>(
    _type: string,
    beansCopy: T[],
  ): T[] {
    if (_type === 'open') {
      return beansCopy.filter((bean) => !bean.finished && !isFrozen(bean));
    } else if (_type === 'archive') {
      return beansCopy.filter((bean) => bean.finished);
    } else if (_type === 'frozen') {
      return beansCopy.filter((bean) => !bean.finished && isFrozen(bean));
    }
    return beansCopy;
  }
  private manageSearchText<T extends StoredBean>(
    searchText: string,
    filterBeans: T[],
  ): T[] {
    if (searchText) {
      const splittingSearch = foldSearchText(searchText).split(',');
      filterBeans = filterBeans.filter((e) => {
        return splittingSearch.find((sc) => {
          const searchStr = sc.trim();
          return beanSearchTexts(e).some((text) =>
            foldSearchText(text).includes(searchStr),
          );
        });
      });
    }
    return filterBeans;
  }

  private manageSort<T extends StoredBean>(
    sort: IBeanPageSort,
    filterBeans: T[],
  ): T[] {
    if (
      sort.sort_order !== BEAN_SORT_ORDER.UNKOWN &&
      sort.sort_after !== BEAN_SORT_AFTER.UNKOWN
    ) {
      switch (sort.sort_after) {
        case BEAN_SORT_AFTER.NAME:
          filterBeans = this.sortByText(filterBeans, (bean) => bean.name);
          break;
        case BEAN_SORT_AFTER.ROASTER:
          filterBeans = this.sortByText(filterBeans, (bean) => bean.roaster);
          break;
        case BEAN_SORT_AFTER.ROASTING_DATE:
          filterBeans = this.sortByDate(
            filterBeans,
            (bean) => bean.roastingDate,
          );
          break;
        case BEAN_SORT_AFTER.BUY_DATE:
          filterBeans = this.sortByDate(filterBeans, (bean) => bean.buyDate);
          break;
        case BEAN_SORT_AFTER.OPEN_DATE:
          filterBeans = this.sortByDate(filterBeans, (bean) => bean.openDate);
          break;
        case BEAN_SORT_AFTER.BEST_DATE:
          filterBeans = this.sortByDate(filterBeans, (bean) => bean.bestDate);
          break;
        case BEAN_SORT_AFTER.RATING:
          filterBeans = filterBeans.sort((a, b) => {
            if (a.rating < b.rating) {
              return -1;
            }
            if (a.rating > b.rating) {
              return 1;
            }
            return 0;
          });
          break;
        case BEAN_SORT_AFTER.BEAN_AGE: {
          const usage = this.beanUsageStore.usage();
          const today = this.clock.today();
          filterBeans = this.sortByNumber(filterBeans, (bean) =>
            beanAgeInDays(bean, today, usage.get(bean.config.uuid)?.lastBrewAt),
          );
          break;
        }
        case BEAN_SORT_AFTER.RECENTLY_USED: {
          const usage = this.beanUsageStore.usage();
          // A bean never used counts as used before all others.
          filterBeans = this.sortByNumber(
            filterBeans,
            (bean) => usage.get(bean.config.uuid)?.lastBrewAt ?? -1,
          );
          break;
        }
        case BEAN_SORT_AFTER.BEAN_ROASTING_TYPE:
          filterBeans = this.sortByText(
            filterBeans,
            (bean) => bean.bean_roasting_type,
          );
          break;
        case BEAN_SORT_AFTER.WEIGHT:
          filterBeans = filterBeans.sort((a, b) => {
            if (a.weight < b.weight) {
              return -1;
            }
            if (a.weight > b.weight) {
              return 1;
            }
            return 0;
          });
          break;
        case BEAN_SORT_AFTER.WEIGHT_REMAINING: {
          const usedWeightPerBean = this.uiBeanHelper.getUsedWeightPerBean();
          filterBeans = filterBeans.sort((a, b) => {
            const remainingWeightA =
              a?.weight - (usedWeightPerBean.get(a.config.uuid) ?? 0);
            const remainingWeightB =
              b?.weight - (usedWeightPerBean.get(b.config.uuid) ?? 0);
            if (remainingWeightA < remainingWeightB) {
              return -1;
            }
            if (remainingWeightA > remainingWeightB) {
              return 1;
            }
            return 0;
          });
          break;
        }
        case BEAN_SORT_AFTER.AROMATICS:
          filterBeans = this.sortByText(filterBeans, (bean) => bean.aromatics);
          break;
        case BEAN_SORT_AFTER.INFORMATION_COUNTRY:
          filterBeans = this.sortByText(
            filterBeans,
            (bean) => bean.bean_information?.[0]?.country,
          );
          break;
        case BEAN_SORT_AFTER.INFORMATION_REGION:
          filterBeans = this.sortByText(
            filterBeans,
            (bean) => bean.bean_information?.[0]?.region,
          );
          break;
        case BEAN_SORT_AFTER.INFORMATION_VARIETY:
          filterBeans = this.sortByText(
            filterBeans,
            (bean) => bean.bean_information?.[0]?.variety,
          );
          break;
        case BEAN_SORT_AFTER.INFORMATION_PROCESSING:
          filterBeans = this.sortByText(
            filterBeans,
            (bean) => bean.bean_information?.[0]?.processing,
          );
          break;
      }

      if (sort.sort_order === BEAN_SORT_ORDER.DESCENDING) {
        filterBeans.reverse();
      }
    }
    return filterBeans;
  }

  /**
   * Sorts ascending by the upper-case text, compared by character code. Old
   * backups hold some texts as null or a number, which counts as its text.
   */
  private sortByText<T extends StoredBean>(
    beans: T[],
    textOf: (bean: T) => unknown,
  ): T[] {
    const texts = new Map(
      beans.map((bean) => [bean, asText(textOf(bean)).toUpperCase()]),
    );
    return beans.sort((a, b) => {
      const textA = texts.get(a);
      const textB = texts.get(b);
      return textA < textB ? -1 : textA > textB ? 1 : 0;
    });
  }

  /**
   * Sorts ascending by a number worked out once per bean instead of in every
   * comparison; beans with the same number keep their order.
   */
  private sortByNumber<T extends StoredBean>(
    beans: T[],
    numberOf: (bean: T) => number,
  ): T[] {
    const numbers = new Map(beans.map((bean) => [bean, numberOf(bean)]));
    return beans.sort((a, b) => numbers.get(a) - numbers.get(b));
  }

  /** Beans without a readable date come first, as the oldest. */
  private sortByDate<T extends StoredBean>(
    beans: T[],
    dateOf: (bean: T) => string | undefined,
  ): T[] {
    return this.sortByNumber(
      beans,
      (bean) => storedTime(dateOf(bean)) ?? Number.MIN_SAFE_INTEGER,
    );
  }

  private manageRoastingDateEnd<T extends StoredBean>(
    filter: IBeanPageFilter,
    filterBeans: T[],
  ): T[] {
    if (filter.roastingDateEnd) {
      const roastingDateEnd = moment(filter.roastingDateEnd)
        .startOf('day')
        .toDate();
      filterBeans = filterBeans.filter((e) => {
        if (e.roastingDate === undefined || e.roastingDate === '') {
          return false;
        }

        const beanRoastingDate = moment(e.roastingDate).startOf('day').toDate();
        return beanRoastingDate <= roastingDateEnd;
      });
    }
    return filterBeans;
  }

  private manageRoastingDateStart<T extends StoredBean>(
    filter: IBeanPageFilter,
    filterBeans: T[],
  ): T[] {
    if (filter.roastingDateStart) {
      const roastingStart = moment(filter.roastingDateStart)
        .startOf('day')
        .toDate();
      filterBeans = filterBeans.filter((e) => {
        if (e.roastingDate === undefined || e.roastingDate === '') {
          return false;
        }

        const beanRoastingDate = moment(e.roastingDate).startOf('day').toDate();
        return beanRoastingDate >= roastingStart;
      });
    }
    return filterBeans;
  }

  private manageRoaster<T extends StoredBean>(
    filter: IBeanPageFilter,
    filterBeans: T[],
  ): T[] {
    if (filter.bean_roaster) {
      filterBeans = filterBeans.filter(
        (e) => filter.bean_roaster.includes(e.roaster) === true,
      );
    }
    return filterBeans;
  }

  private manageRoastRange<T extends StoredBean>(
    filterBeans: T[],
    filter: IBeanPageFilter,
  ): T[] {
    return filterBeans.filter((bean) =>
      isWithin(bean.roast_range, filter.roast_range),
    );
  }

  private manageRoastingType<T extends StoredBean>(
    filter: IBeanPageFilter,
    filterBeans: T[],
  ): T[] {
    if (filter.bean_roasting_type.length > 0) {
      return filterBeans.filter(
        (e) => filter.bean_roasting_type.includes(roastingTypeOf(e)) === true,
      );
    }
    return filterBeans;
  }

  private manageRating<T extends StoredBean>(
    filterBeans: T[],
    filter: IBeanPageFilter,
    maxRating?: number,
  ): T[] {
    if (!filter.rating) {
      return filterBeans;
    }
    // Nothing chosen leaves beans rated above the scale visible.
    if (
      maxRating !== undefined &&
      isSameRange(filter.rating, noBeanFilter(maxRating).rating)
    ) {
      return filterBeans;
    }
    return filterBeans.filter((bean) => isWithin(bean.rating, filter.rating));
  }

  private manageFavourites<T extends StoredBean>(
    filter: IBeanPageFilter,
    filterBeans: T[],
  ): T[] {
    if (filter.favourite) {
      return filterBeans.filter((e) => e.favourite === true);
    }
    return filterBeans;
  }

  private manageSelfRoasted<T extends StoredBean>(
    filter: IBeanPageFilter,
    filterBeans: T[],
  ): T[] {
    return filter.self_roasted
      ? filterBeans.filter((bean) => isSelfRoasted(bean))
      : filterBeans;
  }
}
