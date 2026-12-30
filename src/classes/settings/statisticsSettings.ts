import { STATISTIC_BEAN_DATE_FIELD_ENUM } from '../../enums/settings/statisticBeanDateField';
import {
  IStatisticsSettings,
  StatisticBeanScope,
} from '../../interfaces/settings/iStatisticsSettings';

export class StatisticsSettings implements IStatisticsSettings {
  public bean_date_field: STATISTIC_BEAN_DATE_FIELD_ENUM;
  public show_archived_preparations: boolean;
  public show_archived_mills: boolean;
  // Left unset: a missing field means the default, so settings written by
  // this version stay as they were until the user changes the page.
  public bean_scope?: StatisticBeanScope;
  public cards?: Record<string, { pos: number; on: boolean }>;
  public recap_hidden?: number;

  constructor() {
    this.bean_date_field = STATISTIC_BEAN_DATE_FIELD_ENUM.ADDED;
    this.show_archived_preparations = true;
    this.show_archived_mills = true;
  }
}
