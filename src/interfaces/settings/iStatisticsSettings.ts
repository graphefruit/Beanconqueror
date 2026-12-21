import { STATISTIC_BEAN_DATE_FIELD_ENUM } from '../../enums/settings/statisticBeanDateField';

/** Which beans the bean page of the statistics counts. */
export type StatisticBeanScope = 'range' | 'active';

export interface IStatisticsSettings {
  /**
   * Which bean date the statistics page ranges beans on, because beans carry
   * several real-world dates and users track them differently.
   */
  bean_date_field: STATISTIC_BEAN_DATE_FIELD_ENUM;

  /**
   * Whether to show statistics for archived preparation methods.
   */
  show_archived_preparations: boolean;

  /**
   * Whether to show statistics for archived grinders.
   */
  show_archived_mills: boolean;

  /**
   * Which beans the bean page of the statistics counts: those of the period
   * (by `bean_date_field`) or the available ones. Missing means 'range'.
   */
  bean_scope?: StatisticBeanScope;

  /**
   * The place of each card on its statistics page and whether it shows, by
   * the fixed id of the card. An object, not a list: older versions keep the
   * ids they do not know. Missing means every card in the order of the app.
   */
  cards?: Record<string, { pos: number; on: boolean }>;

  /**
   * The year whose recap was opened or hidden on Home: it stays away until
   * the next December. Kept here, as the statistics settings sync.
   */
  recap_hidden?: number;
}
